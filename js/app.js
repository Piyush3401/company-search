// Connects the page to the search: reads the box and filters, runs the search, shows
// the result, and keeps the address bar in step so any search can be shared.

import { readCompanies } from './companies.js';
import { el } from './dom.js';
import { createResultsView } from './results.js';
import { createSearch } from './search.js';
import { createTellApart } from './tell-apart.js';

const $ = (id) => document.getElementById(id);
const form = $('search-form');
const input = $('query');
const stateSelect = $('state');
const statusSelect = $('status');
const clearButton = $('clear');
const resetFilters = $('reset-filters');
const results = $('results');
const announcer = $('announcer');

const FILTERS = [
  { select: stateSelect, all: 'All states', field: 'state', counts: 'stateCounts' },
  { select: statusSelect, all: 'Any status', field: 'status', counts: 'statusCounts' },
];

let search;
let view;
let announceTimer;

function announce(message) {
  // Wait for a pause in typing, so a screen reader is not interrupted at every letter.
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => { announcer.textContent = message; }, 500);
}

function update({ address = 'replace' } = {}) {
  const query = { text: input.value, state: stateSelect.value, status: statusSelect.value };
  const hasFilters = Boolean(query.state || query.status);
  clearButton.hidden = !query.text;
  resetFilters.hidden = !hasFilters;
  document.body.classList.toggle('searching', Boolean(query.text.trim()) || hasFilters);
  if (!search) return;

  const result = search(query.text, query);
  announce(view.render(result, query));
  // Each option says how many companies choosing it would leave.
  for (const { select, all, counts } of FILTERS) {
    for (const option of select.options) {
      if (!option.value) { option.textContent = all; continue; }
      option.textContent = `${option.value} (${result[counts][option.value] ?? 0})`;
    }
  }
  if (address !== 'keep') writeAddress(query, address);
}

function writeAddress({ text, state, status }, how) {
  const params = new URLSearchParams();
  if (text.trim()) params.set('q', text.trim().slice(0, 500));
  if (state) params.set('state', state);
  if (status) params.set('status', status);
  const url = params.size ? `?${params}` : location.pathname;
  if (how === 'push') history.pushState(null, '', url);
  else history.replaceState(null, '', url);
}

function readAddress() {
  const params = new URLSearchParams(location.search);
  input.value = params.get('q') ?? '';
  for (const { select, field } of FILTERS) {
    const wanted = params.get(field) ?? '';
    select.value = [...select.options].some((option) => option.value === wanted) ? wanted : '';
  }
}

function clearFilters() {
  stateSelect.value = '';
  statusSelect.value = '';
  update({ address: 'push' });
  input.focus();
}

const actions = {
  announce,
  clearFilters,
  searchFor(text) {
    input.value = text;
    update({ address: 'push' });
    scrollTo({ top: 0 });
  },
  setState(state) {
    stateSelect.value = state;
    update({ address: 'push' });
  },
};

async function load() {
  results.replaceChildren(el('p', { class: 'loading' }, 'Loading the company list…'));
  try {
    const response = await fetch('companies.csv');
    if (!response.ok) throw new Error(`The company list answered ${response.status}`);
    const { companies, skipped } = readCompanies(await response.text());
    if (skipped.length) console.warn(`Skipped ${skipped.length} broken rows in companies.csv:`, skipped);
    for (const { select, all, field } of FILTERS) {
      const values = [...new Set(companies.map((company) => company[field]))].sort();
      select.replaceChildren(new Option(all, ''), ...values.map((value) => new Option(value, value)));
    }
    search = createSearch(companies);
    view = createResultsView(results, createTellApart(companies), actions);
    // Keep anything typed while the list was loading.
    const typedEarly = input.value;
    readAddress();
    if (typedEarly) input.value = typedEarly;
    update({ address: 'keep' });
  } catch (error) {
    console.error(error);
    announce('The company list didn’t load.');
    results.replaceChildren(el('section', { class: 'empty' },
      el('h2', {}, 'The company list didn’t load'),
      el('p', {}, 'Check your connection, then try again.'),
      el('button', { type: 'button', class: 'button', onclick: load }, 'Try again')));
  }
}

input.addEventListener('input', () => update());
for (const { select } of FILTERS) select.addEventListener('change', () => update({ address: 'push' }));
form.addEventListener('submit', (event) => {
  event.preventDefault();
  update({ address: 'push' });
  input.blur(); // Closes the phone keyboard so the results are visible.
});
clearButton.addEventListener('click', () => {
  input.value = '';
  update({ address: 'push' });
  input.focus();
});
resetFilters.addEventListener('click', clearFilters);
addEventListener('popstate', () => { readAddress(); update({ address: 'keep' }); });
document.addEventListener('keydown', (event) => {
  const typing = event.target.closest?.('input, select, textarea');
  if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    input.focus();
    input.select();
  }
});

load();
