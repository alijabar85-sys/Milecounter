const STORAGE_KEY = 'milecounter.journeys.v1';
const EXPENSES_KEY = 'milecounter.expenses.v1';
const LAST_BACKUP_KEY = 'milecounter.lastBackup';
const ACTIVE_KEY = 'milecounter.active.v1';

export const EXPENSE_CATEGORIES = ['Fuel', 'Parking', 'Repairs', 'Insurance', 'Cleaning', 'Other'];

// After a longer gap than this, a restored journey comes back paused.
const MAX_RUNNING_GAP_MS = 2 * 60 * 1000;

function isValidDate(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function isValidJourney(j) {
  return (
    isValidDate(j?.date) &&
    [j.start, j.end, j.miles, j.fare].every((n) => Number.isFinite(n))
  );
}

function isValidExpense(e) {
  return isValidDate(e?.date) && Number.isFinite(e.amount) && EXPENSE_CATEGORIES.includes(e.category);
}

function recordId(item, value) {
  return typeof item.id === 'string' && item.id ? item.id : `${item.date}-${value}`;
}

// Keep only known fields: backup files come from outside the app.
export function cleanJourney(j) {
  if (!isValidJourney(j) || [j.start, j.end, j.miles, j.fare].some((n) => n < 0)) return null;
  const journey = {
    id: recordId(j, j.miles),
    date: j.date,
    start: j.start,
    end: j.end,
    miles: j.miles,
    fare: j.fare,
    source: j.source === 'gps' ? 'gps' : 'manual',
  };
  if (j.paidBy === 'cash' || j.paidBy === 'card') journey.paidBy = j.paidBy;
  if (j.night === true) journey.night = true;
  if (j.waitingMinutes > 0 && Number.isFinite(j.waitingFare)) {
    journey.waitingMinutes = Number(j.waitingMinutes);
    journey.waitingFare = j.waitingFare;
  }
  return journey;
}

export function cleanExpense(e) {
  if (!isValidExpense(e) || e.amount <= 0) return null;
  return { id: recordId(e, e.amount), date: e.date, amount: e.amount, category: e.category };
}

// Damaged records are skipped, with the original data kept under a ".damaged"
// key because the next save overwrites the main list.
function loadList(key, isValid) {
  let raw = null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    return [];
  }
  if (!raw) return [];

  let items = [];
  let damaged = true;
  try {
    const data = JSON.parse(raw);
    if (Array.isArray(data)) {
      items = data.filter(isValid);
      damaged = items.length !== data.length;
    }
  } catch {
    // unreadable - backed up below
  }
  if (damaged) {
    try {
      localStorage.setItem(`${key}.damaged`, raw);
    } catch {
      // no room for a backup - still show the readable records
    }
  }
  return items;
}

function saveList(key, items) {
  try {
    localStorage.setItem(key, JSON.stringify(items));
    return true;
  } catch {
    // storage unavailable (private mode) - app still works in memory
    return false;
  }
}

export const loadJourneys = () => loadList(STORAGE_KEY, isValidJourney);
export const saveJourneys = (journeys) => saveList(STORAGE_KEY, journeys);
export const loadExpenses = () => loadList(EXPENSES_KEY, isValidExpense);
export const saveExpenses = (expenses) => saveList(EXPENSES_KEY, expenses);

export function loadLastBackup() {
  try {
    const value = localStorage.getItem(LAST_BACKUP_KEY);
    return isValidDate(value) ? value : null;
  } catch {
    return null;
  }
}

export function saveLastBackup(date = new Date()) {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, date.toISOString());
  } catch {
    // storage unavailable - only the reminder is lost
  }
}

// Another tab may hold newer records. Stored records win. Ones missing from
// storage were deleted there if they had been saved before (savedIds);
// otherwise they never got there: keep.
export function mergeJourneys(inMemory, stored, savedIds = new Set()) {
  const ids = new Set(stored.map((j) => j.id));
  return [...inMemory.filter((j) => !ids.has(j.id) && !savedIds.has(j.id)), ...stored];
}

// Card payments were removed: clear what they left on the device, keeping the
// journeys themselves.
export function removeSumUpData(journeys) {
  try {
    localStorage.removeItem('milecounter.sumup.affiliateKey');
  } catch {
    // storage unavailable - nothing was saved
  }
  if (!journeys.some((j) => 'payment' in j)) return journeys;
  const cleaned = journeys.map(({ payment, ...journey }) => journey);
  saveJourneys(cleaned);
  return cleaned;
}

export function saveActiveTrip(trip, now = Date.now()) {
  try {
    localStorage.setItem(ACTIVE_KEY, JSON.stringify({ ...trip, savedAt: now }));
  } catch {
    // storage unavailable - the journey still works until the page closes
  }
}

export function clearActiveTrip() {
  try {
    localStorage.removeItem(ACTIVE_KEY);
  } catch {
    // storage unavailable - nothing was saved
  }
}

// Waiting carries on after a quick reload. After a long gap it stops at the
// last moment the journey is known to have been open.
function restoredWaiting(trip, keepRunning) {
  const waitingMs = trip.waitingMs > 0 ? Number(trip.waitingMs) : 0;
  if (!Number.isFinite(trip.waitingSince)) return { waitingMs, waitingSince: null, waitingFrom: 0 };
  if (keepRunning) {
    return { waitingMs, waitingSince: trip.waitingSince, waitingFrom: trip.waitingFrom || 0 };
  }
  const lastStretch = Math.max(0, trip.savedAt - trip.waitingSince) || 0;
  return { waitingMs: waitingMs + lastStretch, waitingSince: null, waitingFrom: 0 };
}

export function loadActiveTrip(now = Date.now()) {
  try {
    const trip = JSON.parse(localStorage.getItem(ACTIVE_KEY));
    if (
      !['running', 'paused'].includes(trip?.status) ||
      !isValidDate(trip.startedAt) ||
      !Number.isFinite(trip.gpsMiles) ||
      trip.gpsMiles < 0
    ) {
      return null;
    }
    const gap = now - trip.savedAt;
    const keepRunning =
      trip.status === 'running' && gap >= 0 && gap <= MAX_RUNNING_GAP_MS;
    return {
      status: keepRunning ? 'running' : 'paused',
      startedAt: trip.startedAt,
      gpsMiles: trip.gpsMiles,
      positionCount: Number.isFinite(trip.positionCount) ? trip.positionCount : 0,
      lastPoint: keepRunning ? (trip.lastPoint ?? null) : null,
      rates: trip.rates ?? null,
      ...restoredWaiting(trip, keepRunning),
    };
  } catch {
    return null;
  }
}

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function dailySummary(journeys) {
  const key = todayKey();
  const todays = journeys.filter((j) => todayKey(new Date(j.date)) === key);
  return {
    journeys: todays,
    count: todays.length,
    totalMiles: todays.reduce((sum, j) => sum + j.miles, 0),
    totalFare: todays.reduce((sum, j) => sum + j.fare, 0),
  };
}

// Weeks start on Monday, using the phone's local time.
export function periodStarts(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const day = now.getDate();
  return {
    today: new Date(y, m, day),
    week: new Date(y, m, day - ((now.getDay() + 6) % 7)),
    month: new Date(y, m, 1),
    lastMonth: new Date(y, m - 1, 1),
  };
}

export function periodSummary(journeys, expenses, from) {
  const since = (item) => Date.parse(item.date) >= from.getTime();
  const sum = (items, field) => items.reduce((total, item) => total + item[field], 0);
  const js = journeys.filter(since);
  const earned = sum(js, 'fare');
  const spent = sum(expenses.filter(since), 'amount');
  const cash = sum(js.filter((j) => j.paidBy === 'cash'), 'fare');
  const card = sum(js.filter((j) => j.paidBy === 'card'), 'fare');
  return {
    count: js.length,
    miles: sum(js, 'miles'),
    earned,
    cash,
    card,
    unmarked: sum(js.filter((j) => !j.paidBy), 'fare'),
    spent,
    profit: earned - spent,
  };
}

export function formatDateTime(iso) {
  const d = new Date(iso);
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
