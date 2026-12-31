import { cleanExpense, cleanJourney } from './storage.js';
import { validSettings } from './settings.js';

export function buildBackup({ journeys, expenses, settings }, now = new Date()) {
  return JSON.stringify(
    { app: 'milecounter', version: 1, exportedAt: now.toISOString(), settings, journeys, expenses },
    null,
    2
  );
}

// Returns only checked, known fields, or null when it is not a backup file.
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (data?.app !== 'milecounter' || !Array.isArray(data.journeys)) return null;
  const expenses = Array.isArray(data.expenses) ? data.expenses : [];
  return {
    journeys: data.journeys.map(cleanJourney).filter(Boolean),
    expenses: expenses.map(cleanExpense).filter(Boolean),
    settings: validSettings(data.settings),
  };
}

// Adds what is missing and never changes or removes existing records.
export function addMissing(existing, incoming) {
  const ids = new Set(existing.map((item) => item.id));
  const added = incoming.filter((item) => !ids.has(item.id) && ids.add(item.id));
  const all = [...existing, ...added];
  if (added.length > 0) all.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return { all, added: added.length };
}

function csvRow(cells) {
  return cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',');
}

export function buildCsv({ journeys, expenses }) {
  const day = (iso) => new Date(iso).toLocaleDateString('en-GB');
  const time = (iso) =>
    new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const rows = [
    ...journeys.map((j) => ({
      date: j.date,
      cells: [
        'Journey', day(j.date), time(j.date), j.miles.toFixed(2), j.fare.toFixed(2), '',
        { cash: 'Cash', card: 'Card' }[j.paidBy] ?? '',
        [
          j.source === 'gps' ? 'GPS tracked' : 'Manual entry',
          j.night ? 'Night rate' : '',
          j.waitingMinutes ? `Waiting ${j.waitingMinutes} min` : '',
        ].filter(Boolean).join('; '),
      ],
    })),
    ...expenses.map((e) => ({
      date: e.date,
      cells: ['Expense', day(e.date), '', '', '', e.amount.toFixed(2), '', e.category],
    })),
  ].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const header = ['Type', 'Date', 'Time', 'Miles', 'Fare (GBP)', 'Expense (GBP)', 'Paid by', 'Details'];
  // The leading mark makes Excel read the file as UTF-8.
  return `\uFEFF${[header, ...rows.map((r) => r.cells)].map(csvRow).join('\r\n')}\r\n`;
}
