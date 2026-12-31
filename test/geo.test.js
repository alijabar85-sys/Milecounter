import test from 'node:test';
import assert from 'node:assert/strict';
import { haversineMiles, makeDistanceTracker } from '../src/geo.js';

const at = (lat, accuracy = 5) => ({ lat, lon: 0, accuracy });
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 0.001, `${actual} is not close to ${expected}`);

test('adds up movement', () => {
  const t = makeDistanceTracker();
  t.add(at(51.5));
  t.add(at(51.51));
  t.add(at(51.52));
  near(t.getTotal(), haversineMiles(at(51.5), at(51.52)));
});

test('ignores inaccurate fixes without losing real distance', () => {
  const t = makeDistanceTracker();
  t.add(at(51.5));
  t.add(at(51.6, 3000));
  assert.equal(t.getTotal(), 0);
  t.add(at(51.51));
  near(t.getTotal(), haversineMiles(at(51.5), at(51.51)));
});

test('scatter within the error margin does not count while parked', () => {
  const t = makeDistanceTracker();
  for (let i = 0; i < 50; i += 1) t.add(at(51.5 + (i % 2) * 0.0001, 20)); // ~11 m apart
  assert.equal(t.getTotal(), 0);
});

test('slow movement still counts once it clears the error margin', () => {
  const t = makeDistanceTracker();
  for (let i = 0; i <= 100; i += 1) t.add(at(51.5 + i * 0.00005, 20));
  const actual = haversineMiles(at(51.5), at(51.505));
  assert.ok(t.getTotal() > actual * 0.95 && t.getTotal() <= actual + 1e-9);
});

test('distance across a pause is not counted', () => {
  const t = makeDistanceTracker();
  t.add(at(51.5));
  t.add(at(51.51));
  const before = t.getTotal();
  t.breakSegment();
  t.add(at(51.6));
  assert.equal(t.getTotal(), before);
});

test('ignores invalid positions', () => {
  const t = makeDistanceTracker();
  t.add(at(51.5));
  for (const p of [null, {}, at(NaN), at(91)]) t.add(p);
  assert.equal(t.getTotal(), 0);
});
