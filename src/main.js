import './style.css';
import { calculateFare, formatFare, formatMiles, waitingCharge } from './fare.js';
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
import { makeDistanceTracker, isAccurateEnough } from './geo.js';
import {
  loadJourneys,
  mergeJourneys,
  removeSumUpData,
  saveJourneys,
  loadActiveTrip,
  saveActiveTrip,
  clearActiveTrip,
  dailySummary,
  formatDateTime,
  loadExpenses,
  saveExpenses,
  loadLastBackup,
  saveLastBackup,
  periodStarts,
  periodSummary,
  todayKey,
} from './storage.js';
import { DEFAULT_SETTINGS, loadSettings, ratesFor, saveSettings, validSettings } from './settings.js';
import { addMissing, buildBackup, buildCsv, parseBackup } from './backup.js';
import {
  expensesCard,
  journeyNotes,
  paidByButtons,
  periodCard,
  settingsPanel,
} from './panels.js';

// Waiting ends by itself once the car has clearly driven off.
const WAITING_END_MILES = 0.1;

const app = document.querySelector('#app');

const state = {
  journeys: removeSumUpData(loadJourneys()),
  status: 'idle', // idle | running | paused
  startedAt: null,
  gpsMiles: 0,
  tracker: makeDistanceTracker(),
  watchId: null,
  gpsError: null,
  gpsDetail: '',
  gpsStatus: '',
  positionCount: 0,
  weakSignal: false,
  wakeLock: null,
  expenses: loadExpenses(),
  settings: loadSettings(),
  rates: null, // fixed when a journey starts
  waitingMs: 0,
  waitingSince: null,
  waitingFrom: 0, // miles when waiting began
  waitingTimer: null,
  shownDay: '',
};

// Records known to have reached storage; see mergeJourneys.
const savedIds = new Set([...state.journeys, ...state.expenses].map((item) => item.id));

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function render() {
  const typed = unsavedInputs();
  const daily = dailySummary(state.journeys);
  const running = state.status === 'running';
  const paused = state.status === 'paused';
  const starts = periodStarts();
  state.shownDay = todayKey();

  app.innerHTML = `
    <header class="app-header">
      <div class="brand">
        <span class="brand-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>
        </span>
        <h1>MileCounter</h1>
      </div>
      <p class="tagline">Taxi mileage &amp; fare tracker</p>
    </header>

    <nav class="tabs" role="tablist">
      <button class="tab active" data-tab="track" role="tab" aria-selected="true">Track</button>
      <button class="tab" data-tab="history" role="tab" aria-selected="false">History</button>
      <button class="tab" data-tab="today" role="tab" aria-selected="false">Today</button>
      <button class="tab" data-tab="settings" role="tab" aria-selected="false">Settings</button>
    </nav>

    <main>
      <section id="panel-track" class="panel active" role="tabpanel">
        <div class="card fare-card">
          <span class="card-label">Estimated fare</span>
          <span class="fare-value" id="live-fare">${formatFare(currentLiveFare())}</span>
          <span class="live-miles" id="live-miles">${formatMiles(currentLiveMiles())}</span>
          <span class="live-extra" id="live-extra" ${liveExtra() ? '' : 'hidden'}>${liveExtra()}</span>
        </div>

        <div class="card status-card">
          <span class="status-badge ${state.status}" id="status-badge">${statusLabel()}</span>
          ${
            running || paused
              ? `<div class="live-box">${liveBoxContent()}</div>`
              : ''
          }
        </div>

        <div class="card journey-controls">
          <div class="btn-grid">
            <button id="btn-start" class="btn btn-start" ${state.status !== 'idle' ? 'disabled' : ''}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><polygon points="6,4 20,12 6,20"/></svg>
              Start
            </button>
            <button id="btn-pause" class="btn btn-pause" ${running ? '' : 'disabled'}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>
              Pause
            </button>
            <button id="btn-resume" class="btn btn-resume" ${paused ? '' : 'disabled'}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><polygon points="6,4 20,12 6,20"/></svg>
              Resume
            </button>
            <button id="btn-stop" class="btn btn-stop" ${running || paused ? '' : 'disabled'}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
              Stop
            </button>
          </div>
          ${
            (running || paused) && state.rates.waitingPerMinute > 0
              ? `<button id="btn-waiting" class="btn btn-waiting" aria-pressed="${state.waitingSince !== null}" ${running ? '' : 'disabled'}>${state.waitingSince === null ? 'Start waiting time' : 'End waiting time'}</button>`
              : ''
          }
        </div>

        <div class="card">
          <h2>Manual entry</h2>
          <p class="hint">Prefer to type your meter readings? Enter start and end mileage in miles.</p>
          <div class="field-row">
            <label class="field">
              <span>Start mileage</span>
              <input id="manual-start" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00" />
            </label>
            <label class="field">
              <span>End mileage</span>
              <input id="manual-end" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00" />
            </label>
          </div>
          <p class="hint" id="manual-preview"></p>
          <button id="btn-save-manual" class="btn btn-primary">Save journey</button>
          <p class="error" id="manual-error" hidden></p>
        </div>
      </section>

      <section id="panel-history" class="panel" role="tabpanel">
        ${
          state.journeys.length === 0
            ? `<div class="card empty"><h2>No journeys yet</h2><p>Completed journeys appear here.</p></div>`
            : `<ul class="journey-list">${state.journeys
                .map(
                  (j) => `
              <li class="card journey-item">
                <div class="journey-top">
                  <span class="journey-date">${formatDateTime(j.date)}</span>
                  <span class="journey-fare">${formatFare(j.fare)}</span>
                </div>
                <div class="journey-details">
                  <span>${j.start.toFixed(2)} mi</span>
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
                  <span>${j.end.toFixed(2)} mi</span>
                  <span class="journey-miles">${formatMiles(j.miles)}</span>
                </div>
                <div class="journey-meta">
                  <span>${journeyNotes(j)}</span>
                  <button class="btn-delete" data-delete="${state.journeys.indexOf(j)}" aria-label="Delete journey ${formatDateTime(j.date)}, ${formatFare(j.fare)}">Delete</button>
                </div>
                ${paidByButtons(j, state.journeys.indexOf(j))}
              </li>`
                )
                .join('')}</ul>`
        }
      </section>

      <section id="panel-today" class="panel" role="tabpanel">
        <div class="summary-grid">
          <div class="card stat">
            <span class="card-label">Journeys</span>
            <span class="stat-value">${daily.count}</span>
          </div>
          <div class="card stat">
            <span class="card-label">Miles today</span>
            <span class="stat-value">${formatMiles(daily.totalMiles)}</span>
          </div>
          <div class="card stat">
            <span class="card-label">Earned today</span>
            <span class="stat-value">${formatFare(daily.totalFare)}</span>
          </div>
        </div>
        ${periodCard('This week', periodSummary(state.journeys, state.expenses, starts.week))}
        ${periodCard('This month', periodSummary(state.journeys, state.expenses, starts.month))}
        ${
          daily.journeys.length === 0
            ? `<div class="card empty"><h2>Nothing yet today</h2><p>Your daily summary builds up as you complete journeys.</p></div>`
            : `<ul class="journey-list">${daily.journeys
                .map(
                  (j) => `
              <li class="card journey-item">
                <div class="journey-top">
                  <span class="journey-date">${formatDateTime(j.date)}</span>
                  <span class="journey-fare">${formatFare(j.fare)}</span>
                </div>
                <div class="journey-details">
                  <span>${j.start.toFixed(2)} mi</span>
                  <span class="journey-miles">${formatMiles(j.miles)}</span>
                </div>
              </li>`
                )
                .join('')}</ul>`
        }
        ${expensesCard(state.expenses, starts.lastMonth)}
      </section>

      <section id="panel-settings" class="panel" role="tabpanel">
        ${settingsPanel(state.settings, loadLastBackup())}
      </section>
    </main>
  `;

  bindEvents();

  // Keep half-typed values when Start, Pause etc. redraw the page.
  typed.forEach(({ id, value, checked }) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = value;
    el.checked = checked;
    if (id.startsWith('manual-')) el.dispatchEvent(new Event('input'));
  });
}

const isUnsaved = (el) =>
  el.type === 'checkbox'
    ? el.checked !== el.defaultChecked
    : el.tagName === 'SELECT'
      ? el.selectedIndex > 0
      : el.value !== el.defaultValue;

function unsavedInputs() {
  return [...app.querySelectorAll('input:not([type=file]), select')]
    .filter(isUnsaved)
    .map(({ id, value, checked }) => ({ id, value, checked }));
}

// Call before redrawing a form that has been saved or reset.
function clearInputs(selector) {
  app.querySelectorAll(selector).forEach((el) => {
    if (el.tagName === 'SELECT') el.selectedIndex = 0;
    else if (el.type === 'checkbox') el.checked = el.defaultChecked;
    else el.value = el.defaultValue;
  });
}

function liveBoxContent() {
  return `
    <p class="live-hint ${state.gpsError ? 'gps-error' : ''}">${gpsStatusMessage()}${state.gpsDetail ? `<br /><span class="gps-detail">${state.gpsDetail}</span>` : ''}</p>
    ${
      state.gpsError === 1 && inRestrictedFrame()
        ? '<button id="btn-open-full" class="btn btn-open-full">Open full page for GPS</button>'
        : ''
    }`;
}

function statusLabel() {
  switch (state.status) {
    case 'running':
      return 'Journey in progress';
    case 'paused':
      return 'Journey paused';
    default:
      return 'Ready to start';
  }
}

// The Bolt preview runs the app inside a cross-origin frame. iPhone Safari
// refuses geolocation for such frames entirely — the user's site permission
// is never consulted — so the fix is to open the app as a top-level tab.
function inRestrictedFrame() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function gpsStatusMessage() {
  if (state.gpsError === 'unsupported') {
    return 'GPS is not supported in this browser. Use manual entry below.';
  }
  if (state.gpsError === 'insecure') {
    return 'GPS needs a secure (https) connection. This page is not secure, so Safari blocks location. Use manual entry below.';
  }
  if (state.gpsError === 1) {
    if (inRestrictedFrame()) {
      return 'This preview screen blocks GPS — it runs inside a frame that Safari never grants location to, no matter what the site settings say. Tap “Open full page for GPS” below and start the journey there; that page runs directly in Safari and will ask for location normally.';
    }
    return 'Location permission was denied for this page. Allow location in Safari website settings, then resume the journey.';
  }
  if (state.gpsError === 2) {
    return 'Location temporarily unavailable — still trying. Make sure Location Services is on.';
  }
  if (state.gpsError === 3) {
    return 'GPS is taking a long time to get a fix — still trying. Moving to open sky helps.';
  }
  if (state.gpsError) {
    return 'GPS unavailable — distance is not being tracked. You can add the journey with manual entry below.';
  }
  if (state.positionCount === 0) return 'Requesting GPS permission…';
  if (state.weakSignal) return 'GPS signal is weak — waiting for a more accurate position…';
  if (state.gpsMiles === 0) return 'GPS connected — waiting for movement…';
  return 'Tracking distance by GPS.';
}

function currentLiveMiles() {
  if (state.status === 'idle') return 0;
  return round2(state.gpsMiles);
}

function currentLiveFare() {
  if (state.status === 'idle') return 0;
  return round2(calculateFare(currentLiveMiles(), state.rates) + currentWaiting().amount);
}

function waitingMs() {
  const current = state.waitingSince === null ? 0 : Math.max(0, Date.now() - state.waitingSince);
  return state.waitingMs + current;
}

function currentWaiting() {
  return waitingCharge(waitingMs(), state.rates.waitingPerMinute);
}

function liveExtra() {
  if (state.status === 'idle') return '';
  const seconds = Math.floor(waitingMs() / 1000);
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return [
    state.rates.night ? 'Night rate' : '',
    seconds > 0 || state.waitingSince !== null
      ? `Waiting ${clock} (${formatFare(currentWaiting().amount)})`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function bindEvents() {
  app.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      app.querySelectorAll('.tab').forEach((t) => {
        t.classList.toggle('active', t === tab);
        t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
      });
      app.querySelectorAll('.panel').forEach((p) => {
        p.classList.toggle('active', p.id === `panel-${tab.dataset.tab}`);
      });
      window.scrollTo({ top: 0 });
    });
  });

  document.getElementById('btn-start')?.addEventListener('click', startJourney);
  document.getElementById('btn-pause')?.addEventListener('click', pauseJourney);
  document.getElementById('btn-resume')?.addEventListener('click', resumeJourney);
  document.getElementById('btn-stop')?.addEventListener('click', stopJourney);
  bindOpenFull();
  app.querySelectorAll('[data-delete]').forEach((button) => {
    button.addEventListener('click', () => deleteJourney(Number(button.dataset.delete)));
  });

  app.querySelectorAll('[data-paid]').forEach((button) => {
    button.addEventListener('click', () =>
      setPaidBy(Number(button.dataset.index), button.dataset.paid)
    );
  });
  app.querySelectorAll('[data-delete-expense]').forEach((button) => {
    button.addEventListener('click', () => deleteExpense(Number(button.dataset.deleteExpense)));
  });
  const onClick = (id, handler) => document.getElementById(id)?.addEventListener('click', handler);
  onClick('btn-waiting', toggleWaiting);
  onClick('btn-save-expense', saveExpense);
  onClick('btn-save-settings', saveFareSettings);
  onClick('btn-reset-settings', resetFareSettings);
  onClick('btn-backup', saveBackupFile);
  onClick('btn-csv', exportCsv);
  onClick('btn-restore', () => document.getElementById('restore-file').click());
  document.getElementById('restore-file').addEventListener('change', restoreBackup);

  const manualStart = document.getElementById('manual-start');
  const manualEnd = document.getElementById('manual-end');
  if (manualStart && manualEnd) {
    const preview = () => {
      const s = parseFloat(manualStart.value);
      const e = parseFloat(manualEnd.value);
      const el = document.getElementById('manual-preview');
      if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) {
        el.textContent =
          Number.isFinite(s) && Number.isFinite(e)
            ? 'End mileage must be greater than start mileage.'
            : 'Fare preview appears when both fields are filled.';
        return;
      }
      el.textContent = `${formatMiles(e - s)} — estimated ${formatFare(calculateFare(e - s, ratesFor(state.settings)))}`;
    };
    manualStart.addEventListener('input', preview);
    manualEnd.addEventListener('input', preview);
    document
      .getElementById('btn-save-manual')
      .addEventListener('click', saveManualJourney);
  }
}

function persistJourneys() {
  if (saveJourneys(state.journeys)) state.journeys.forEach((j) => savedIds.add(j.id));
}

function syncJourneys() {
  const stored = loadJourneys();
  state.journeys = mergeJourneys(state.journeys, stored, savedIds);
  stored.forEach((j) => savedIds.add(j.id));
}

function deleteJourney(index) {
  const { id } = state.journeys[index];
  syncJourneys(); // it may already be deleted in another tab
  const journey = state.journeys.find((j) => j.id === id);
  if (!journey) {
    renderKeepingTab();
    return;
  }
  if (
    window.confirm(
      `Delete the ${formatFare(journey.fare)} journey from ${formatDateTime(journey.date)}? This cannot be undone.`
    )
  ) {
    state.journeys = state.journeys.filter((j) => j !== journey);
    persistJourneys();
  }
  renderKeepingTab();
}

function setPaidBy(index, way) {
  const { id } = state.journeys[index];
  syncJourneys();
  state.journeys = state.journeys.map((j) => {
    if (j.id !== id) return j;
    const { paidBy, ...rest } = j;
    return paidBy === way ? rest : { ...rest, paidBy: way }; // tap again to clear
  });
  persistJourneys();
  renderKeepingTab();
}

function persistExpenses() {
  if (saveExpenses(state.expenses)) state.expenses.forEach((e) => savedIds.add(e.id));
}

function syncExpenses() {
  const stored = loadExpenses();
  state.expenses = mergeJourneys(state.expenses, stored, savedIds);
  stored.forEach((e) => savedIds.add(e.id));
}

function showMessage(id, message) {
  const el = document.getElementById(id);
  el.textContent = message;
  el.hidden = false;
}

function saveExpense() {
  document.getElementById('expense-error').hidden = true;
  const amount = round2(parseFloat(document.getElementById('expense-amount').value));
  const category = document.getElementById('expense-category').value;
  const day = document.getElementById('expense-date').value;
  if (!(amount > 0)) {
    showMessage('expense-error', 'Enter an amount above £0.');
    return;
  }
  if (!day || day > todayKey()) {
    showMessage('expense-error', 'Choose a date that is not in the future.');
    return;
  }
  syncExpenses();
  // Midday keeps the expense on the chosen day whatever the clocks do.
  state.expenses.push({ id: newId(), date: new Date(`${day}T12:00:00`).toISOString(), amount, category });
  state.expenses.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  persistExpenses();
  clearInputs('#panel-today input, #panel-today select');
  renderKeepingTab();
}

function deleteExpense(index) {
  const { id, amount, category } = state.expenses[index];
  if (!window.confirm(`Delete the ${formatFare(amount)} ${category} expense? This cannot be undone.`)) return;
  syncExpenses();
  state.expenses = state.expenses.filter((e) => e.id !== id);
  persistExpenses();
  renderKeepingTab();
}

function applySettings(settings) {
  state.settings = settings;
  const saved = saveSettings(settings);
  clearInputs('#panel-settings input:not([type=file])');
  renderKeepingTab();
  if (saved) showMessage('settings-saved', 'Fares saved.');
  else showMessage('settings-error', 'These fares could not be saved and will be lost when the app closes.');
}

function saveFareSettings() {
  document.getElementById('settings-error').hidden = true;
  document.getElementById('settings-saved').hidden = true;
  const input = Object.fromEntries(
    Object.keys(DEFAULT_SETTINGS).map((name) => {
      const el = document.getElementById(`set-${name}`);
      const value =
        el.type === 'checkbox' ? el.checked : el.type === 'number' ? parseFloat(el.value) : el.value;
      return [name, value];
    })
  );
  const settings = validSettings(input);
  if (!settings) {
    showMessage(
      'settings-error',
      'Check the fares. Every box needs a number, "For every (miles)" must be at least 0.01, and the night times must be different.'
    );
    return;
  }
  applySettings(settings);
}

function resetFareSettings() {
  if (window.confirm('Go back to the standard fares, with no night rate or waiting charge?')) {
    applySettings({ ...DEFAULT_SETTINGS });
  }
}

// iPhones offer the share sheet (Save to Files, Mail...); others download.
// Resolves to false when the person cancels.
async function giveFile(name, type, content) {
  const file = new File([content], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (err) {
      if (err?.name === 'AbortError') return false;
      // sharing refused - download instead
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

async function saveBackupFile() {
  refreshRecords();
  const done = await giveFile(
    `milecounter-backup-${todayKey()}.json`,
    'application/json',
    buildBackup(state)
  );
  if (!done) return;
  saveLastBackup();
  renderKeepingTab();
  showMessage('backup-done', 'Backup file created. Check that it is saved somewhere safe.');
}

async function exportCsv() {
  refreshRecords();
  await giveFile(`milecounter-${todayKey()}.csv`, 'text/csv', buildCsv(state));
}

async function restoreBackup(event) {
  const [file] = event.target.files;
  if (!file) return;
  let text = '';
  try {
    text = await file.text();
  } catch {
    // unreadable - reported below
  }
  event.target.value = '';
  const backup = parseBackup(text);
  if (!backup) {
    showMessage('backup-error', 'That file is not a MileCounter backup. Nothing was changed.');
    return;
  }
  syncJourneys();
  syncExpenses();
  const journeys = addMissing(state.journeys, backup.journeys);
  const expenses = addMissing(state.expenses, backup.expenses);
  const count = `${journeys.added} journeys and ${expenses.added} expenses`;
  if (
    journeys.added + expenses.added > 0 &&
    window.confirm(`Add ${count} from this backup? Records already on this phone are kept.`)
  ) {
    state.journeys = journeys.all;
    state.expenses = expenses.all;
    persistJourneys();
    persistExpenses();
    renderKeepingTab();
    showMessage('backup-done', `Added ${count}.`);
  } else if (journeys.added + expenses.added === 0) {
    showMessage('backup-done', 'Everything in this backup is already on this phone.');
  }
  if (
    backup.settings &&
    JSON.stringify(backup.settings) !== JSON.stringify(state.settings) &&
    window.confirm('This backup has different fares. Use the fares from the backup?')
  ) {
    applySettings(backup.settings);
  }
}

// Picks up changes made in another tab.
function refreshRecords() {
  const snapshot = () => JSON.stringify([state.journeys, state.expenses, state.settings]);
  const before = snapshot();
  syncJourneys();
  syncExpenses();
  state.settings = loadSettings();
  // A new day also changes Today's totals when the app was left open.
  if (snapshot() !== before || state.shownDay !== todayKey()) renderKeepingTab();
}

function renderKeepingTab() {
  const tab = app.querySelector('.tab.active').dataset.tab;
  const { scrollY } = window;
  render();
  switchToTab(tab);
  window.scrollTo(0, scrollY);
}

function bindOpenFull() {
  document
    .getElementById('btn-open-full')
    ?.addEventListener('click', () => {
      window.open(window.location.href, '_blank');
    });
}

function persistTrip() {
  if (state.status === 'idle') return;
  saveActiveTrip({
    status: state.status,
    startedAt: state.startedAt,
    gpsMiles: state.gpsMiles,
    positionCount: state.positionCount,
    lastPoint: state.tracker.getLastPoint(),
    rates: state.rates,
    waitingMs: state.waitingMs,
    waitingSince: state.waitingSince,
    waitingFrom: state.waitingFrom,
  });
}

function restoreTrip() {
  const trip = loadActiveTrip();
  if (!trip) return;
  state.status = trip.status;
  state.startedAt = trip.startedAt;
  state.gpsMiles = trip.gpsMiles;
  state.positionCount = trip.positionCount;
  state.tracker = makeDistanceTracker(trip.gpsMiles, trip.lastPoint);
  state.rates = trip.rates ?? ratesFor(state.settings, new Date(trip.startedAt));
  state.waitingMs = trip.waitingMs;
  state.waitingSince = trip.waitingSince;
  state.waitingFrom = trip.waitingFrom;
  runWaitingTimer();
  if (state.status === 'running') {
    requestGps();
    keepScreenAwake();
  }
}

// Phones stop GPS for web pages once the screen locks, so hold it on while a
// journey runs. Browsers without wake lock support simply carry on without it.
async function keepScreenAwake() {
  if (state.wakeLock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (state.status !== 'running' || state.wakeLock) {
      lock.release().catch(() => {});
      return;
    }
    state.wakeLock = lock;
    lock.addEventListener('release', () => {
      if (state.wakeLock === lock) state.wakeLock = null;
    });
  } catch {
    // refused (e.g. low battery) - tracking still works while the screen is on
  }
}

function letScreenSleep() {
  state.wakeLock?.release().catch(() => {});
  state.wakeLock = null;
}

function runWaitingTimer() {
  clearInterval(state.waitingTimer);
  if (state.waitingSince === null) return;
  state.waitingTimer = setInterval(() => {
    updateLiveReadout();
    if (Math.floor(waitingMs() / 1000) % 10 === 0) persistTrip();
  }, 1000);
}

function endWaiting() {
  state.waitingMs = waitingMs();
  state.waitingSince = null;
  runWaitingTimer();
}

function toggleWaiting() {
  if (state.status !== 'running') return;
  if (state.waitingSince === null) {
    state.waitingSince = Date.now();
    state.waitingFrom = state.gpsMiles;
    runWaitingTimer();
  } else {
    endWaiting();
  }
  persistTrip();
  renderKeepingTab();
}

function startJourney() {
  state.status = 'running';
  state.gpsMiles = 0;
  state.gpsError = null;
  state.gpsDetail = '';
  state.weakSignal = false;
  state.positionCount = 0;
  state.tracker = makeDistanceTracker();
  state.startedAt = new Date().toISOString();
  state.rates = ratesFor(state.settings);
  state.waitingMs = 0;
  state.waitingSince = null;
  requestGps();
  keepScreenAwake();
  persistTrip();
  render();
}

function pauseJourney() {
  if (state.status !== 'running') return;
  state.status = 'paused';
  endWaiting();
  stopGpsWatch();
  letScreenSleep();
  state.tracker.breakSegment();
  persistTrip();
  render();
}

function resumeJourney() {
  if (state.status !== 'paused') return;
  state.status = 'running';
  state.gpsError = null;
  state.gpsDetail = '';
  requestGps();
  keepScreenAwake();
  persistTrip();
  render();
}

function stopJourney() {
  if (state.status === 'idle') return;
  stopGpsWatch();
  letScreenSleep();
  endWaiting();

  const miles = currentLiveMiles();
  const waiting = currentWaiting();
  const fare = currentLiveFare();
  if (
    miles <= 0 &&
    !window.confirm(
      `No distance was recorded. Save this journey at the ${formatFare(fare)} ${waiting.amount > 0 ? 'fare including waiting' : 'minimum fare'}?\n\nCancel discards it.`
    )
  ) {
    clearActiveTrip();
    state.status = 'idle';
    state.startedAt = null;
    render();
    return;
  }

  syncJourneys();
  state.journeys.unshift({
    id: newId(),
    date: state.startedAt ?? new Date().toISOString(),
    start: 0,
    end: round2(miles),
    miles: round2(miles),
    fare,
    source: state.positionCount > 0 ? 'gps' : 'manual',
    ...(state.rates.night && { night: true }),
    ...(waiting.amount > 0 && { waitingMinutes: waiting.minutes, waitingFare: waiting.amount }),
  });
  persistJourneys();
  clearActiveTrip();

  state.status = 'idle';
  state.startedAt = null;
  state.gpsMiles = 0;
  render();
  switchToTab('history');
}

function saveManualJourney() {
  const startInput = document.getElementById('manual-start');
  const endInput = document.getElementById('manual-end');
  const errorEl = document.getElementById('manual-error');
  const start = parseFloat(startInput.value);
  const end = parseFloat(endInput.value);

  const showError = (msg) => {
    errorEl.textContent = msg;
    errorEl.hidden = false;
  };

  errorEl.hidden = true;
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    showError('Please fill in both start and end mileage.');
    return;
  }
  if (start < 0 || end < 0) {
    showError('Mileage cannot be negative.');
    return;
  }
  if (end <= start) {
    showError('End mileage must be greater than start mileage.');
    return;
  }

  const miles = round2(end - start);
  const rates = ratesFor(state.settings);
  syncJourneys();
  state.journeys.unshift({
    id: newId(),
    date: new Date().toISOString(),
    start: round2(start),
    end: round2(end),
    miles,
    fare: calculateFare(miles, rates),
    source: 'manual',
    ...(rates.night && { night: true }),
  });
  persistJourneys();

  startInput.value = '';
  endInput.value = '';
  document.getElementById('manual-preview').textContent = '';
  render();
  switchToTab('history');
}

function requestGps() {
  if (!('geolocation' in navigator) || !navigator.geolocation) {
    state.gpsError = 'unsupported';
    return;
  }
  if (!window.isSecureContext) {
    state.gpsError = 'insecure';
    return;
  }
  if (state.watchId !== null) return; // never stack duplicate watchers

  // A long timeout lets iPhone Safari take its time with the first GPS fix.
  // Per-update it behaves like a stall detector for an established watch.
  const options = { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 };

  // Safari reports location errors while the tab is backgrounded; a short
  // recovery retry keeps the watch alive when the user returns to the app.
  state.watchId = navigator.geolocation.watchPosition(
    (pos) => {
      state.positionCount += 1;
      state.gpsError = null;
      state.gpsDetail = '';
      if (!Number.isFinite(pos?.coords?.latitude) || !Number.isFinite(pos?.coords?.longitude)) {
        return;
      }
      state.tracker.add({
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      });
      state.weakSignal = !isAccurateEnough(pos.coords.accuracy);
      state.gpsMiles = state.tracker.getTotal();
      if (
        state.waitingSince !== null &&
        state.gpsMiles - state.waitingFrom > WAITING_END_MILES
      ) {
        endWaiting();
        renderKeepingTab();
      }
      persistTrip();
      updateLiveReadout();
    },
    (err) => {
      const wasConnected = state.positionCount > 0;
      state.gpsError = err?.code ?? true;
      state.gpsDetail = err?.message ? `Detail: ${err.message}` : '';
      updateLiveReadout();
      if (wasConnected && err?.code === 3) {
        // Stall on an established watch: clear and re-watch instead of
        // leaving a silently dead watch running forever.
        stopGpsWatch();
        setTimeout(() => {
          if (state.status === 'running') requestGps();
        }, 1000);
      }
    },
    options
  );

  // Fallback probe: if the watch has produced nothing after 20 seconds,
  // getCurrentPosition gives a specific error code the watch may never report.
  setTimeout(() => {
    if (state.watchId === null || state.positionCount > 0 || state.status !== 'running') return;
    navigator.geolocation.getCurrentPosition(
      () => {},
      (err) => {
        if (state.positionCount === 0 && state.status === 'running') {
          state.gpsError = err?.code ?? true;
          state.gpsDetail = err?.message ? `Detail: ${err.message}` : '';
          updateLiveReadout();
        }
      },
      options
    );
  }, 20000);
}

function stopGpsWatch() {
  if (state.watchId !== null && 'geolocation' in navigator && navigator.geolocation) {
    navigator.geolocation.clearWatch(state.watchId);
  }
  state.watchId = null;
}

function updateLiveReadout() {
  const miles = currentLiveMiles();
  const fareEl = document.getElementById('live-fare');
  const milesEl = document.getElementById('live-miles');
  if (fareEl) fareEl.textContent = formatFare(currentLiveFare());
  if (milesEl) milesEl.textContent = formatMiles(miles);
  const extraEl = document.getElementById('live-extra');
  if (extraEl) {
    extraEl.textContent = liveExtra();
    extraEl.hidden = !extraEl.textContent;
  }

  // Redraw only the GPS message, and only when it changes, so typed mileage,
  // the open tab and the button being tapped are left alone.
  const box = app.querySelector('.live-box');
  const content = liveBoxContent();
  if (box && box.dataset.content !== content) {
    box.dataset.content = content;
    box.innerHTML = content;
    bindOpenFull();
  }
}

function switchToTab(name) {
  const tab = app.querySelector(`.tab[data-tab="${name}"]`);
  if (tab) tab.click();
}

window.addEventListener('pagehide', persistTrip);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshRecords();
  // The browser drops the wake lock whenever the page is hidden.
  if (document.visibilityState === 'visible' && state.status === 'running') keepScreenAwake();
});

window.addEventListener('storage', refreshRecords);

restoreTrip();
render();

// Lets the app open without a signal once it has been visited.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
}
