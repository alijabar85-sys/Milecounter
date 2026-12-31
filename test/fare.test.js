import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFare, formatFare, formatMiles } from '../src/fare.js';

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
