import './style.css';
import { calculateFare, formatFare, formatMiles } from './fare.js';
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
import { makeDistanceTracker, isAccurateEnough } from './geo.js';
import {
  loadJourneys,
  saveJourneys,
  loadActiveTrip,
  saveActiveTrip,
  clearActiveTrip,
  dailySummary,
  formatDateTime,
} from './storage.js';
import {
  applyPaymentResult,
  buildPaymentUrl,
  loadAffiliateKey,
  mergeJourneys,
  readPaymentResult,
  saveAffiliateKey,
  startPayment,
  withoutPaymentResult,
} from './payment.js';

const app = document.querySelector('#app');

const state = {
  journeys: loadJourneys(),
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
  paymentNotice: '',
};

// Journeys known to have reached storage; see mergeJourneys.
const savedIds = new Set(state.journeys.map((j) => j.id));

function render() {
  const typedStart = document.getElementById('manual-start')?.value ?? '';
  const typedEnd = document.getElementById('manual-end')?.value ?? '';
  const daily = dailySummary(state.journeys);
  const running = state.status === 'running';
  const paused = state.status === 'paused';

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
    </nav>

    <main>
      <section id="panel-track" class="panel active" role="tabpanel">
        <div class="card fare-card">
          <span class="card-label">Estimated fare</span>
          <span class="fare-value" id="live-fare">${formatFare(currentLiveFare())}</span>
          <span class="live-miles" id="live-miles">${formatMiles(currentLiveMiles())}</span>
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
        <p class="error payment-notice" id="payment-notice" role="alert" ${state.paymentNotice ? '' : 'hidden'}>${state.paymentNotice}</p>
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
                  <span>${j.source === 'gps' ? 'GPS tracked' : 'Manual entry'}</span>
                  <button class="btn-delete" data-delete="${state.journeys.indexOf(j)}" aria-label="Delete journey ${formatDateTime(j.date)}, ${formatFare(j.fare)}">Delete</button>
                </div>
                ${paymentContent(j)}
              </li>`
                )
                .join('')}</ul>`
        }
        <details class="card sumup-setup" id="sumup-setup">
          <summary>Card payments (SumUp)</summary>
          <p class="hint">Paste your SumUp affiliate key. It is stored only on this phone.</p>
          <label class="field">
            <span>Affiliate key ${loadAffiliateKey() ? '(saved)' : ''}</span>
            <input id="sumup-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${loadAffiliateKey() ? 'Paste a new key to replace it' : 'Affiliate key'}" />
          </label>
          <button id="btn-save-key" class="btn btn-primary">Save key</button>
        </details>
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
      </section>
    </main>
  `;

  bindEvents();

  // Keep a half-typed manual entry when Start, Pause etc. redraw the page.
  if (typedStart || typedEnd) {
    const manualStart = document.getElementById('manual-start');
    manualStart.value = typedStart;
    document.getElementById('manual-end').value = typedEnd;
    manualStart.dispatchEvent(new Event('input'));
  }
}

function paymentContent(j) {
  const status = j.payment?.status;
  if (status === 'paid') {
    return `<p class="payment-status paid">Paid by card${j.payment.txCode ? ` · ${j.payment.txCode}` : ''}</p>`;
  }
  const message = {
    pending: 'Payment started — check the SumUp app for the result.',
    failed: 'Card payment did not go through.',
    invalidstate: 'SumUp was not ready. Open the SumUp app, check you are logged in, then try again.',
  }[status];
  return `
    ${message ? `<p class="payment-status ${status}">${message}</p>` : ''}
    <button class="btn btn-pay" data-pay="${state.journeys.indexOf(j)}">${message ? 'Try card payment again' : `Take card payment ${formatFare(j.fare)}`}</button>`;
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
  return state.status === 'idle' ? 0 : calculateFare(currentLiveMiles());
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
  app.querySelectorAll('[data-pay]').forEach((button) => {
    button.addEventListener('click', () => takeCardPayment(Number(button.dataset.pay)));
  });
  app.querySelectorAll('[data-delete]').forEach((button) => {
    button.addEventListener('click', () => deleteJourney(Number(button.dataset.delete)));
  });
  document.getElementById('btn-save-key').addEventListener('click', saveSumUpKey);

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
      el.textContent = `${formatMiles(e - s)} — estimated ${formatFare(calculateFare(e - s))}`;
    };
    manualStart.addEventListener('input', preview);
    manualEnd.addEventListener('input', preview);
    document
      .getElementById('btn-save-manual')
      .addEventListener('click', saveManualJourney);
  }
}

function showPaymentNotice(message) {
  state.paymentNotice = message;
  const el = document.getElementById('payment-notice');
  el.textContent = message;
  el.hidden = !message;
  if (message) el.scrollIntoView({ block: 'center' });
}

function takeCardPayment(index) {
  const { id } = state.journeys[index];
  syncJourneys(); // the payment may have been completed in another tab
  const journey = state.journeys.find((j) => j.id === id);
  if (!journey || journey.payment?.status === 'paid') {
    renderKeepingTab();
    return;
  }

  // SumUp returns to Safari, often in a new tab. A frame or Home Screen app
  // has separate storage, and an active trip would end up running in two tabs.
  if (inRestrictedFrame() || navigator.standalone) {
    showPaymentNotice('Card payments only work when MileCounter is open in its own Safari tab.');
    return;
  }
  if (state.status !== 'idle') {
    showPaymentNotice('Stop the current journey before taking a card payment.');
    return;
  }
  const affiliateKey = loadAffiliateKey();
  if (!affiliateKey) {
    showPaymentNotice('Add your SumUp affiliate key below first.');
    document.getElementById('sumup-setup').open = true;
    document.getElementById('sumup-key').focus();
    return;
  }
  if (
    journey.payment?.status === 'pending' &&
    !window.confirm(
      'A card payment was already started for this journey. Check in the SumUp app that it did not go through, or the customer could be charged twice.\n\nStart a new payment?'
    )
  ) {
    return;
  }

  const ref = `mc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  state.journeys = state.journeys.map((j) => (j === journey ? startPayment(j, ref) : j));
  persistJourneys();
  state.paymentNotice = '';
  renderKeepingTab();
  window.location.href = buildPaymentUrl({
    fare: journey.fare,
    affiliateKey,
    ref,
    returnUrl: window.location.origin + window.location.pathname,
  });
}

function saveSumUpKey() {
  const key = document.getElementById('sumup-key').value.trim();
  if (!key) {
    showPaymentNotice('Paste your SumUp affiliate key first.');
    return;
  }
  const saved = saveAffiliateKey(key);
  state.paymentNotice = saved ? '' : 'The key could not be saved. Turn off Private Browsing and try again.';
  renderKeepingTab();
}

// Handles the return from the SumUp app. True when there was a result to show.
function handlePaymentReturn() {
  const result = readPaymentResult(window.location.href);
  if (!result) return false;
  window.history.replaceState(null, '', withoutPaymentResult(window.location.href));
  const updated = applyPaymentResult(state.journeys, result);
  if (updated) {
    state.journeys = updated;
    persistJourneys();
  } else {
    state.paymentNotice =
      'SumUp sent a payment result that does not match a journey here. Check the SumUp app.';
  }
  return true;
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
  syncJourneys(); // a payment may have finished in another tab
  const journey = state.journeys.find((j) => j.id === id);
  if (!journey) {
    renderKeepingTab();
    return;
  }
  const warning = {
    paid: '\n\nIt was paid by card. Deleting it here does not refund the customer.',
    pending: '\n\nA card payment was started for it. Check the result in the SumUp app first.',
  }[journey.payment?.status];
  if (
    window.confirm(
      `Delete the ${formatFare(journey.fare)} journey from ${formatDateTime(journey.date)}? This cannot be undone.${warning ?? ''}`
    )
  ) {
    state.journeys = state.journeys.filter((j) => j !== journey);
    persistJourneys();
  }
  renderKeepingTab();
}

function refreshJourneys() {
  const before = JSON.stringify(state.journeys);
  syncJourneys();
  if (JSON.stringify(state.journeys) !== before) renderKeepingTab();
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

function startJourney() {
  state.status = 'running';
  state.gpsMiles = 0;
  state.gpsError = null;
  state.gpsDetail = '';
  state.weakSignal = false;
  state.positionCount = 0;
  state.tracker = makeDistanceTracker();
  state.startedAt = new Date().toISOString();
  requestGps();
  keepScreenAwake();
  persistTrip();
  render();
}

function pauseJourney() {
  if (state.status !== 'running') return;
  state.status = 'paused';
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

  const miles = currentLiveMiles();
  const fare = calculateFare(miles);
  if (
    miles <= 0 &&
    !window.confirm(
      `No distance was recorded. Save this journey at the ${formatFare(fare)} minimum fare?\n\nCancel discards it.`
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
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    date: state.startedAt ?? new Date().toISOString(),
    start: 0,
    end: round2(miles),
    miles: round2(miles),
    fare,
    source: state.positionCount > 0 ? 'gps' : 'manual',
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
  syncJourneys();
  state.journeys.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    date: new Date().toISOString(),
    start: round2(start),
    end: round2(end),
    miles,
    fare: calculateFare(miles),
    source: 'manual',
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
  if (document.visibilityState === 'visible') refreshJourneys();
  // The browser drops the wake lock whenever the page is hidden.
  if (document.visibilityState === 'visible' && state.status === 'running') keepScreenAwake();
});

window.addEventListener('storage', refreshJourneys);

restoreTrip();
const returnedFromPayment = handlePaymentReturn();
render();
if (returnedFromPayment) switchToTab('history');
