// Card payments through the SumUp app, which drives the SumUp Air reader.
// Contract: https://github.com/sumup/sumup-ios-url-scheme
const LAUNCH_URL = 'sumupmerchant://pay/1.0';
const AFFILIATE_KEY = 'milecounter.sumup.affiliateKey';
const RESULT_PARAMS = [
  'smp-status',
  'smp-message',
  'smp-failure-cause',
  'smp-receipt-sent',
  'smp-tx-code',
  'foreign-tx-id',
];

// The key stays on this device: the source code is public.
export function loadAffiliateKey() {
  try {
    return localStorage.getItem(AFFILIATE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveAffiliateKey(key) {
  try {
    if (key) localStorage.setItem(AFFILIATE_KEY, key);
    else localStorage.removeItem(AFFILIATE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function buildPaymentUrl({ fare, affiliateKey, ref, returnUrl }) {
  const params = {
    amount: fare.toFixed(2),
    currency: 'GBP',
    'affiliate-key': affiliateKey,
    title: 'Taxi fare',
    'foreign-tx-id': ref,
    callbacksuccess: returnUrl,
    callbackfail: returnUrl,
  };
  const query = Object.entries(params)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join('&');
  return `${LAUNCH_URL}?${query}`;
}

// Every attempt gets its own reference. Earlier ones are kept so a late
// success is still matched to the journey.
export function startPayment(journey, ref) {
  return {
    ...journey,
    payment: { status: 'pending', refs: [...(journey.payment?.refs ?? []), ref] },
  };
}

export function readPaymentResult(href) {
  const params = new URL(href).searchParams;
  const status = params.get('smp-status');
  if (!status) return null;
  const txCode = params.get('smp-tx-code') ?? '';
  return {
    status,
    ref: params.get('foreign-tx-id'),
    // Shown on the page, so only accept plain codes.
    txCode: /^[\w-]{1,64}$/.test(txCode) ? txCode : '',
  };
}

export function withoutPaymentResult(href) {
  const url = new URL(href);
  RESULT_PARAMS.forEach((name) => url.searchParams.delete(name));
  return url.href;
}

// Returns the updated journeys, or null when the result matches none of them.
export function applyPaymentResult(journeys, result) {
  const pending = journeys.filter((j) => j.payment?.status === 'pending');
  // Older SumUp versions leave the reference out; only guess when it is certain.
  const match = result.ref
    ? journeys.find((j) => j.payment?.refs?.includes(result.ref))
    : pending.length === 1
      ? pending[0]
      : undefined;
  if (!match) return null;

  const { payment } = match;
  let next = payment;
  if (result.status === 'success') {
    next = { ...payment, status: 'paid', txCode: result.txCode };
  } else if (
    ['failed', 'invalidstate'].includes(result.status) &&
    payment.status === 'pending' &&
    (!result.ref || result.ref === payment.refs.at(-1)) // not an abandoned attempt
  ) {
    next = { ...payment, status: result.status };
  }
  return journeys.map((j) => (j === match ? { ...j, payment: next } : j));
}

// SumUp may return to a new tab, so another tab can hold newer records.
// Stored records win. Ones missing from storage were deleted in another tab if
// they had been saved before (savedIds); otherwise they never got there: keep.
export function mergeJourneys(inMemory, stored, savedIds = new Set()) {
  const ids = new Set(stored.map((j) => j.id));
  return [...inMemory.filter((j) => !ids.has(j.id) && !savedIds.has(j.id)), ...stored];
}
