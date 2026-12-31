process.env.TZ = 'Europe/London';
import test from 'node:test';
import assert from 'node:assert/strict';
import { addMissing, buildBackup, buildCsv, parseBackup } from '../src/backup.js';
import { DEFAULT_SETTINGS } from '../src/settings.js';

const j = (id, date, extra) => ({ id, date, start: 0, end: 1, miles: 1, fare: 3.9, source: 'gps', ...extra });
const data = {
  journeys: [j('b', '2026-06-16T12:00:00.000Z', { paidBy: 'cash' }), j('a', '2026-06-15T23:30:00.000Z', { night: true, waitingMinutes: 3, waitingFare: 0.6 })],
  expenses: [{ id: 'e', date: '2026-06-15T12:00:00.000Z', amount: 20, category: 'Fuel' }],
  settings: DEFAULT_SETTINGS,
};

test('a backup restores exactly', () => {
  assert.deepEqual(parseBackup(buildBackup(data)), data);
});

test('other files are refused', () => {
  for (const text of ['', '{', '[]', 'null', '{"app":"other","journeys":[]}', '{"app":"milecounter"}']) {
    assert.equal(parseBackup(text), null, text);
  }
});

test('restoring adds only missing records, newest first', () => {
  const mine = [j('a', '2026-06-15T23:30:00.000Z', { fare: 99 })];
  const { all, added } = addMissing(mine, data.journeys);
  assert.equal(added, 1);
  assert.deepEqual(all.map((x) => [x.id, x.fare]), [['b', 3.9], ['a', 99]]);
  assert.equal(addMissing(all, data.journeys).added, 0);
});

test('records without an id are not added twice', () => {
  const { id, ...noId } = data.journeys[0];
  const text = buildBackup({ ...data, journeys: [noId] });
  const once = addMissing([], parseBackup(text).journeys).all;
  assert.equal(addMissing(once, parseBackup(text).journeys).added, 0);
});

test('spreadsheet export', () => {
  const lines = buildCsv(data).slice(1).trim().split('\r\n');
  assert.equal(lines.length, 4);
  assert.equal(lines[1], '"Expense","15/06/2026","","","","20.00","","Fuel"');
  assert.equal(lines[2], '"Journey","16/06/2026","00:30","1.00","3.90","","","GPS tracked; Night rate; Waiting 3 min"');
  assert.ok(lines[3].includes('"Cash"'));
});
