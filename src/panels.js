import { formatFare, formatMiles } from './fare.js';
import { EXPENSE_CATEGORIES, formatDateTime, todayKey } from './storage.js';

const formatDay = (iso) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export function journeyNotes(j) {
  return [
    j.source === 'gps' ? 'GPS tracked' : 'Manual entry',
    j.night ? 'Night rate' : '',
    j.waitingMinutes ? `Waiting ${j.waitingMinutes} min (${formatFare(j.waitingFare)})` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function paidByButtons(j, index) {
  return `
    <div class="paid-by" role="group" aria-label="How this journey was paid">
      ${['cash', 'card']
        .map(
          (way) =>
            `<button class="paid-option" data-paid="${way}" data-index="${index}" aria-pressed="${j.paidBy === way}">${way === 'cash' ? 'Cash' : 'Card'}</button>`
        )
        .join('')}
    </div>`;
}

export function periodCard(title, s) {
  const row = (label, value, strong) =>
    `<div class="total-row${strong ? ' strong' : ''}"><dt>${label}</dt><dd>${value}</dd></div>`;
  return `
    <div class="card totals">
      <h2>${title}</h2>
      <dl>
        ${row('Journeys', s.count)}
        ${row('Miles', formatMiles(s.miles))}
        ${row('Earned', formatFare(s.earned))}
        ${row('Cash', formatFare(s.cash))}
        ${row('Card', formatFare(s.card))}
        ${s.unmarked > 0 ? row('Not marked', formatFare(s.unmarked)) : ''}
        ${row('Expenses', formatFare(s.spent))}
        ${row('Profit', formatFare(s.profit), true)}
      </dl>
    </div>`;
}

// Lists this month's and last month's expenses; older ones stay in the exports.
export function expensesCard(expenses, from) {
  const recent = expenses.filter((e) => Date.parse(e.date) >= from.getTime());
  return `
    <div class="card">
      <h2>Expenses</h2>
      <p class="hint">Fuel, parking and other costs. They are taken off your profit.</p>
      <div class="field-row">
        <label class="field">
          <span>Amount (£)</span>
          <input id="expense-amount" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00" />
        </label>
        <label class="field">
          <span>Type</span>
          <select id="expense-category">${EXPENSE_CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select>
        </label>
      </div>
      <label class="field">
        <span>Date</span>
        <input id="expense-date" type="date" value="${todayKey()}" max="${todayKey()}" />
      </label>
      <button id="btn-save-expense" class="btn btn-primary form-button">Save expense</button>
      <p class="error" id="expense-error" hidden></p>
      ${
        recent.length === 0
          ? ''
          : `<ul class="expense-list">${recent
              .map(
                (e) => `
            <li>
              <span>${formatDay(e.date)} · ${e.category}</span>
              <span class="expense-amount">${formatFare(e.amount)}</span>
              <button class="btn-delete" data-delete-expense="${expenses.indexOf(e)}" aria-label="Delete ${e.category} expense, ${formatFare(e.amount)}">Delete</button>
            </li>`
              )
              .join('')}</ul>`
      }
    </div>`;
}

export function settingsPanel(settings, lastBackup) {
  const number = (id, label) => `
    <label class="field">
      <span>${label}</span>
      <input id="set-${id}" type="number" inputmode="decimal" min="0" step="0.01" value="${settings[id].toFixed(2)}" />
    </label>`;
  const time = (id, label) => `
    <label class="field">
      <span>${label}</span>
      <input id="set-${id}" type="time" value="${settings[id]}" />
    </label>`;
  return `
    <div class="card">
      <h2>Fares</h2>
      <p class="hint">Changes apply to new journeys only.</p>
      <div class="field-row">${number('baseFare', 'Minimum fare (£)')}${number('baseMiles', 'Miles included')}</div>
      <div class="field-row">${number('stepFare', 'Then add (£)')}${number('stepMiles', 'For every (miles)')}</div>

      <h2 class="section-title">Waiting time</h2>
      <p class="hint">Set a charge per minute to get a waiting button during journeys. Leave at 0 to turn it off.</p>
      ${number('waitingPerMinute', 'Per minute (£)')}

      <h2 class="section-title">Night rate</h2>
      <label class="check"><input id="set-nightEnabled" type="checkbox" ${settings.nightEnabled ? 'checked' : ''} /> Use a night rate</label>
      <p class="hint">Used for journeys that start between these times.</p>
      <div class="field-row">${time('nightStart', 'From')}${time('nightEnd', 'Until')}</div>
      <div class="field-row">${number('nightBaseFare', 'Minimum fare (£)')}${number('nightStepFare', 'Then add (£)')}</div>

      <button id="btn-save-settings" class="btn btn-primary form-button">Save fares</button>
      <button id="btn-reset-settings" class="btn btn-secondary form-button">Reset to standard fares</button>
      <p class="error" id="settings-error" role="alert" hidden></p>
      <p class="success" id="settings-saved" role="status" hidden>Fares saved.</p>
    </div>

    <div class="card">
      <h2>Backup</h2>
      <p class="hint">Your records are only on this phone. Save a backup often and keep it in Files or email it to yourself.</p>
      <p class="hint">Last backup: <strong>${lastBackup ? formatDateTime(lastBackup) : 'never'}</strong></p>
      <button id="btn-backup" class="btn btn-primary">Save backup</button>
      <button id="btn-restore" class="btn btn-secondary form-button">Restore from backup</button>
      <input id="restore-file" type="file" accept=".json,application/json" hidden />
      <button id="btn-csv" class="btn btn-secondary form-button">Export spreadsheet (CSV)</button>
      <p class="error" id="backup-error" role="alert" hidden></p>
      <p class="success" id="backup-done" role="status" hidden></p>
    </div>`;
}
