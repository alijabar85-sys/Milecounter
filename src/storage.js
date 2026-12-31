const STORAGE_KEY = 'milecounter.journeys.v1';
const DAMAGED_KEY = 'milecounter.journeys.v1.damaged';
const ACTIVE_KEY = 'milecounter.active.v1';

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

// Damaged records are skipped, with the original data kept under DAMAGED_KEY
// because the next save overwrites the main list.
export function loadJourneys() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];

  let journeys = [];
  let damaged = true;
  try {
    const data = JSON.parse(raw);
    if (Array.isArray(data)) {
      journeys = data.filter(isValidJourney);
      damaged = journeys.length !== data.length;
    }
  } catch {
    // unreadable - backed up below
  }
  if (damaged) {
    try {
      localStorage.setItem(DAMAGED_KEY, raw);
    } catch {
      // no room for a backup - still show the readable journeys
    }
  }
  return journeys;
}

export function saveJourneys(journeys) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(journeys));
    return true;
  } catch {
    // storage unavailable (private mode) - app still works in memory
    return false;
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

export function formatDateTime(iso) {
  const d = new Date(iso);
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
