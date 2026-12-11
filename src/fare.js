export const BASE_FARE = 3.5;
export const BASE_MILES = 0.8;
export const FARE_STEP = 0.1;
export const MILE_STEP = 0.05;

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// 0.00-0.80 mi = £3.50; every additional 0.05 mi (or part thereof) = +£0.10
export function calculateFare(miles) {
  if (!Number.isFinite(miles) || miles < 0) return 0;
  if (miles <= BASE_MILES) return round2(BASE_FARE);
  const extraMiles = miles - BASE_MILES;
  const steps = Math.ceil(Math.round(extraMiles * 100) / 5);
  return round2(BASE_FARE + steps * FARE_STEP);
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
