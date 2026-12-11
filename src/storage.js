const STORAGE_KEY = 'milecounter.journeys.v1';

export function loadJourneys() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const data = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function saveJourneys(journeys) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(journeys));
  } catch {
    // storage unavailable (private mode) - app still works in memory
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
  const todays = journeys.filter((j) => j.date.startsWith(key));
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
