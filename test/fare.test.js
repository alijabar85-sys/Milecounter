import test from 'node:test';
import assert from 'node:assert/strict';
import { waitingCharge, calculateFare, formatFare, formatMiles } from '../src/fare.js';

test('fare tariff', () => {
  const cases = [
    [0, 3.5], [0.8, 3.5], [0.81, 3.6], [0.85, 3.6], [0.86, 3.7], [1, 3.9], [2, 5.9], [10, 21.9],
  ];
  for (const [miles, fare] of cases) assert.equal(calculateFare(miles), fare, `${miles} mi`);
});

test('invalid mileage costs nothing', () => {
  for (const miles of [-1, NaN, Infinity, undefined]) assert.equal(calculateFare(miles), 0);
});

test('formatting', () => {
  assert.equal(formatFare(3.5), '£3.50');
  assert.equal(formatMiles(1), '1.00 mi');
});

test('custom rates', () => {
  const rates = { baseFare: 5, baseMiles: 1, stepFare: 0.2, stepMiles: 0.1 };
  assert.equal(calculateFare(1, rates), 5);
  assert.equal(calculateFare(1.01, rates), 5.2);
  assert.equal(calculateFare(2, rates), 7);
});

test('waiting is charged per completed minute', () => {
  assert.deepEqual(waitingCharge(59999, 0.2), { minutes: 0, amount: 0 });
  assert.deepEqual(waitingCharge(185000, 0.2), { minutes: 3, amount: 0.6 });
});
