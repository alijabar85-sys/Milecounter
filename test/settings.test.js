import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, isNight, ratesFor, validSettings } from '../src/settings.js';

const at = (h, m = 0) => new Date(2026, 5, 15, h, m);

test('night hours can cross midnight', () => {
  for (const [h, m, night] of [[22, 59, false], [23, 0, true], [2, 0, true], [5, 59, true], [6, 0, false]]) {
    assert.equal(isNight(at(h, m), '23:00', '06:00'), night, `${h}:${m}`);
  }
  assert.equal(isNight(at(2), '01:00', '05:00'), true);
  assert.equal(isNight(at(5), '01:00', '05:00'), false);
});

test('night rate applies only when switched on', () => {
  const settings = { ...DEFAULT_SETTINGS, nightBaseFare: 5, nightStepFare: 0.2 };
  assert.equal(ratesFor(settings, at(2)).baseFare, 3.5);
  const on = { ...settings, nightEnabled: true };
  assert.equal(ratesFor(on, at(2)).baseFare, 5);
  assert.equal(ratesFor(on, at(2)).night, true);
  assert.equal(ratesFor(on, at(12)).baseFare, 3.5);
});

test('unusable settings are refused', () => {
  assert.deepEqual(validSettings(DEFAULT_SETTINGS), DEFAULT_SETTINGS);
  for (const bad of [{ stepMiles: 0 }, { stepMiles: 0.004 }, { baseFare: -1 }, { baseFare: NaN }, { baseFare: '3' }, { nightStart: '25:00' }, { nightStart: '06:00' }]) {
    assert.equal(validSettings({ ...DEFAULT_SETTINGS, ...bad }), null, JSON.stringify(bad));
  }
  assert.equal(validSettings(null), null);
});
