import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPaymentResult, buildPaymentUrl, mergeJourneys, readPaymentResult, startPayment,
  withoutPaymentResult,
} from '../src/payment.js';

const journey = (id) => ({ id, fare: 4 });
const success = (ref) => ({ status: 'success', ref, txCode: 'TX1' });

test('builds the SumUp launch URL', () => {
  const url = buildPaymentUrl({
    fare: 8.2, affiliateKey: 'k&y', ref: 'r1', returnUrl: 'https://example.com/app/',
  });
  assert.ok(url.startsWith('sumupmerchant://pay/1.0?'));
  assert.ok(url.includes('title=Taxi%20fare'));
  assert.deepEqual(Object.fromEntries(new URL(url).searchParams), {
    amount: '8.20', currency: 'GBP', 'affiliate-key': 'k&y', title: 'Taxi fare',
    'foreign-tx-id': 'r1', callbacksuccess: 'https://example.com/app/',
    callbackfail: 'https://example.com/app/',
  });
});

test('reads and strips the result', () => {
  const href = 'https://example.com/?a=1&smp-status=success&smp-tx-code=TX1&foreign-tx-id=r1';
  assert.deepEqual(readPaymentResult(href), success('r1'));
  assert.equal(withoutPaymentResult(href), 'https://example.com/?a=1');
  assert.equal(readPaymentResult('https://example.com/'), null);
  assert.equal(readPaymentResult('https://e.com/?smp-status=success&smp-tx-code=%3Cimg%3E').txCode, '');
});

test('marks only the matching journey', () => {
  const list = [startPayment(journey('a'), 'r1'), startPayment(journey('b'), 'r2')];
  const next = applyPaymentResult(list, success('r2'));
  assert.equal(next[0].payment.status, 'pending');
  assert.equal(next[1].payment.status, 'paid');
  assert.equal(applyPaymentResult(list, success('other')), null);
  assert.equal(applyPaymentResult(list, success(null)), null); // ambiguous
  assert.equal(applyPaymentResult([list[0]], success(null))[0].payment.status, 'paid');
});

test('late and repeated results', () => {
  const retried = startPayment(startPayment(journey('a'), 'r1'), 'r2');
  const fail = (ref) => ({ status: 'failed', ref, txCode: '' });
  assert.equal(applyPaymentResult([retried], fail('r1'))[0].payment.status, 'pending');
  assert.equal(applyPaymentResult([retried], fail('r2'))[0].payment.status, 'failed');
  const paid = applyPaymentResult([retried], success('r1'));
  assert.equal(paid[0].payment.status, 'paid');
  assert.equal(applyPaymentResult(paid, fail('r2'))[0].payment.status, 'paid');
});

test('merging tabs keeps stored updates and unsaved journeys', () => {
  const paid = { ...journey('a'), payment: { status: 'paid' } };
  assert.deepEqual(mergeJourneys([journey('b'), journey('a')], [paid]), [journey('b'), paid]);
});

test('merging tabs drops journeys deleted elsewhere', () => {
  const list = [journey('new'), journey('a'), journey('b')];
  assert.deepEqual(mergeJourneys(list, [journey('b')], new Set(['a', 'b'])), [journey('new'), journey('b')]);
});
