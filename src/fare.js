export const DEFAULT_RATES = {
  baseFare: 3.5,
  baseMiles: 0.8,
  stepFare: 0.1,
  stepMiles: 0.05,
};

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// By default 0.00-0.80 mi = £3.50; every additional 0.05 mi (or part thereof) = +£0.10
export function calculateFare(miles, rates = DEFAULT_RATES) {
  const { baseFare, baseMiles, stepFare, stepMiles } = rates;
  if (!Number.isFinite(miles) || miles < 0) return 0;
  if (miles <= baseMiles) return round2(baseFare);
  const extraMiles = miles - baseMiles;
  const steps = Math.ceil(Math.round(extraMiles * 100) / Math.round(stepMiles * 100));
  return round2(baseFare + steps * stepFare);
}

// Only completed minutes are charged.
export function waitingCharge(waitingMs, perMinute) {
  const minutes = Math.floor(Math.max(0, waitingMs) / 60000);
  return { minutes, amount: round2(minutes * perMinute) };
}

export function formatFare(amount) {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
  }).format(round2(amount));
}

export function formatMiles(miles) {
  return `${round2(miles).toFixed(2)} mi`;
}
