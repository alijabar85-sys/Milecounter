process.env.TZ = 'Europe/London';
import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearActiveTrip, dailySummary, loadActiveTrip, loadJourneys, mergeJourneys, removeSumUpData,
  saveActiveTrip, saveJourneys,
} from '../src/storage.js';

const KEY = 'milecounter.journeys.v1';
let store;
beforeEach(() => {
  store = new Map();
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
});

const journey = (date) => ({ id: 'a', date, start: 0, end: 1, miles: 1, fare: 3.9, source: 'gps' });

test('journeys survive a save and load', () => {
  const journeys = [journey('2026-06-15T12:00:00.000Z')];
  saveJourneys(journeys);
  assert.deepEqual(loadJourneys(), journeys);
  assert.equal(store.size, 1);
});

test('damaged records are skipped and backed up', () => {
  const good = journey('2026-06-15T12:00:00.000Z');
  const raw = JSON.stringify([good, {}, null, { ...good, date: 'nope' }]);
  store.set(KEY, raw);
  assert.deepEqual(loadJourneys(), [good]);
  assert.equal(store.get(`${KEY}.damaged`), raw);

  store.set(KEY, '{broken');
  assert.deepEqual(loadJourneys(), []);
  assert.equal(store.get(`${KEY}.damaged`), '{broken');
});

test('today uses the local date during British Summer Time', () => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-06-15T23:30:00Z') }); // 00:30 on the 16th
  try {
    const summary = dailySummary([
      journey('2026-06-15T23:10:00.000Z'), // 00:10 on the 16th
      journey('2026-06-15T22:50:00.000Z'), // 23:50 on the 15th
    ]);
    assert.equal(summary.count, 1);
    assert.equal(summary.totalFare, 3.9);
  } finally {
    mock.timers.reset();
  }
});

const trip = {
  status: 'running',
  startedAt: '2026-06-15T12:00:00.000Z',
  gpsMiles: 2,
  positionCount: 9,
  lastPoint: { lat: 51.5, lon: 0, accuracy: 5 },
};

test('a trip resumes after a quick reload', () => {
  saveActiveTrip(trip, 1000);
  assert.deepEqual(loadActiveTrip(5000), trip);
});

test('a trip comes back paused after a long gap', () => {
  saveActiveTrip(trip, 1000);
  assert.deepEqual(loadActiveTrip(1000 + 10 * 60 * 1000), { ...trip, status: 'paused', lastPoint: null });
});

test('cleared or damaged trips are not restored', () => {
  saveActiveTrip(trip);
  clearActiveTrip();
  assert.equal(loadActiveTrip(), null);
  store.set('milecounter.active.v1', '{"status":"running"}');
  assert.equal(loadActiveTrip(), null);
});

test('merging tabs keeps stored updates and unsaved journeys', () => {
  const stored = { id: 'a', fare: 5 };
  assert.deepEqual(mergeJourneys([{ id: 'b' }, { id: 'a', fare: 4 }], [stored]), [{ id: 'b' }, stored]);
});

test('merging tabs drops journeys deleted elsewhere', () => {
  const list = [{ id: 'new' }, { id: 'a' }, { id: 'b' }];
  assert.deepEqual(mergeJourneys(list, [{ id: 'b' }], new Set(['a', 'b'])), [{ id: 'new' }, { id: 'b' }]);
});

test('leftover SumUp data is removed but journeys are kept', () => {
  const plain = journey('2026-06-15T12:00:00.000Z');
  store.set('milecounter.sumup.affiliateKey', 'key');
  assert.deepEqual(removeSumUpData([{ ...plain, payment: { status: 'pending', refs: ['r'] } }]), [plain]);
  assert.equal(store.has('milecounter.sumup.affiliateKey'), false);
  assert.deepEqual(loadJourneys(), [plain]);
});
