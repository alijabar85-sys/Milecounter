import { DEFAULT_RATES } from './fare.js';

const SETTINGS_KEY = 'milecounter.settings.v1';

// Night rate and waiting time are off until the driver turns them on.
export const DEFAULT_SETTINGS = {
  ...DEFAULT_RATES,
  nightEnabled: false,
  nightStart: '23:00',
  nightEnd: '06:00',
  nightBaseFare: DEFAULT_RATES.baseFare,
  nightStepFare: DEFAULT_RATES.stepFare,
  waitingPerMinute: 0,
};

const LIMITS = {
  baseFare: [0, 1000],
  baseMiles: [0, 100],
  stepFare: [0, 1000],
  stepMiles: [0.01, 100],
  nightBaseFare: [0, 1000],
  nightStepFare: [0, 1000],
  waitingPerMinute: [0, 100],
};
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// Returns clean settings, or null when any value is unusable.
export function validSettings(input) {
  if (!input || typeof input !== 'object') return null;
  const settings = { ...DEFAULT_SETTINGS };
  for (const [name, [min, max]] of Object.entries(LIMITS)) {
    const value = input[name];
    if (typeof value !== 'number' || !(value >= min && value <= max)) return null;
    settings[name] = Math.round(value * 100) / 100;
  }
  if (!TIME.test(input.nightStart) || !TIME.test(input.nightEnd)) return null;
  if (input.nightStart === input.nightEnd) return null;
  settings.nightStart = input.nightStart;
  settings.nightEnd = input.nightEnd;
  settings.nightEnabled = input.nightEnabled === true;
  return settings;
}

export function loadSettings() {
  try {
    return validSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY))) ?? { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

export function isNight(date, start, end) {
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return start < end ? time >= start && time < end : time >= start || time < end;
}

// The rates for a journey starting at the given time.
export function ratesFor(settings, date = new Date()) {
  const night =
    settings.nightEnabled && isNight(date, settings.nightStart, settings.nightEnd);
  return {
    baseFare: night ? settings.nightBaseFare : settings.baseFare,
    baseMiles: settings.baseMiles,
    stepFare: night ? settings.nightStepFare : settings.stepFare,
    stepMiles: settings.stepMiles,
    waitingPerMinute: settings.waitingPerMinute,
    night,
  };
}
