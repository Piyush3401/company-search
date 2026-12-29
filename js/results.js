// Draws what a search returned: first a message saying how the search was read,
// then the companies, with those that share an exact name kept together.

import { el } from './dom.js';
import { countOf, explainNumber, formatDate, formatRupees, shorten, titleCase } from './format.js';

const NAMES_PER_PAGE = 12;
const EXAMPLES = [
  ['vasundara kemicals', 'A name spelt the way it sounds'],
  ['manthan logistics', 'A name several companies share'],
  ['everline foods', 'A name the company no longer uses'],
  ['U26441RJ1988PLC100137', 'A company number'],
];
const quoted = (text) => `“${shorten(text)}”`;

/**
 * @param tools sameName and tellApart from tell-apart.js
 * @param actions what the buttons do: searchFor(text), clearFilters(), setState(state)
 */
export function createResultsView(root, tools, actions) {
  const exampleButton = (text) => el('button', { type: 'button', class: 'example', onclick: () => actions.searchFor(text) }, text);

  function render(result, { text, state, status }) {
    const filtered = Boolean(state || status);
    if (result.kind === 'all' && !filtered) return show('', startScreen());
    if (result.kind === 'too-vague') return show(...tooVague(result, text));
    if (result.kind === 'none') return show(...nothingFound(result, text));
    if (!result.matches.length) return show(...hiddenByFilters(result, { text, state, status }));
    const [message, notice] = describe(result, { text, state, status });
    return show(message, notice, companyList(result, text));
  }

  /** Puts the screen on the page and returns the sentence for screen readers. */
  function show(message, ...content) {
    root.replaceChildren(...content.filter(Boolean));
    return message;
  }

  // Messages

  function startScreen() {
    return el('section', { class: 'start' },
      el('h2', {}, 'Try one of these'),
      el('ul', {}, EXAMPLES.map(([text, why]) => el('li', {}, exampleButton(text), el('span', {}, why)))));
  }

  function describe(result, { text, state, status }) {
    const count = countOf(result.matches.length, 'company', 'companies');
    const where = [status && `with status ${status}`, state && `in ${state}`].filter(Boolean).join(' ');
    const summary = [count, where].filter(Boolean).join(' ');

    if (result.kind === 'near-number') {
      const message = `No company has the number ${result.typedNumber}.`;
      const next = `${result.matches.length === 1 ? 'This one is' : 'These are'} ${countOf(result.slips, 'character')} different. Check the number before you rely on it.`;
      return [`${message} ${next}`, notice(message, next)];
    }
    if (result.kind === 'partial') {
      const missing = result.unmatched.length
        ? `everything except ${result.unmatched.slice(0, 3).map(quoted).join(', ')}`
        : 'most of it';
      const message = `No company matches all of ${quoted(text)}.`;
      const next = `${result.matches.length === 1 ? 'This one matches' : `These ${result.matches.length} match`} ${missing}.`;
      return [`${message} ${next}`, notice(message, next)];
    }
    const line = el('p', { class: 'summary' }, el('strong', {}, summary));
    let readAs = '';
    if (result.reading?.length) {
      readAs = ` for ${titleCase(result.reading)}.`;
      line.append(' for ', el('strong', {}, titleCase(result.reading)), '. ',
        result.isLong ? 'The other words you pasted were ignored.' : `You typed ${quoted(text)}.`);
    }
    return [`${summary}${readAs}`, line];
  }

  const notice = (title, detail) => el('div', { class: 'notice' }, el('p', {}, el('strong', {}, title)), el('p', {}, detail));

  function tooVague(result, text) {
    const [title, detail] = {
      'legal-words': [`${quoted(text)} is part of nearly every name.`, 'Add the word that makes yours different, for example Manthan.'],
      'no-letters': ['Use English letters or numbers.', 'Company names in this list are written in English letters, for example Manthan.'],
      short: ['Keep typing.', 'Use at least two letters of a name, or four digits of a company number.'],
    }[result.reason];
    return [`${title} ${detail}`, el('section', { class: 'empty' }, el('h2', {}, title), el('p', {}, detail))];
  }

  function nothingFound(result, text) {
    const title = result.typedNumber ? `No company has the number ${result.typedNumber}` : `No company matches ${quoted(text)}`;
    const suggestions = result.suggestions ?? [];
    const steps = result.typedNumber
      ? ['Compare the number with the one on the document, digit by digit.', 'Search by the company’s name instead.']
      : ['Try just the first word of the name.', 'Try the name it used before, or its company number.', 'This list has 600 companies, so yours may not be in it.'];
    return [title, el('section', { class: 'empty' },
      el('h2', {}, title),
      suggestions.length > 0 && el('div', { class: 'suggestions' },
        el('p', {}, 'Part of what you typed does match:'),
        suggestions.map(({ word, count }) => el('button', { type: 'button', class: 'chip', onclick: () => actions.searchFor(titleCase([word])) },
          `${titleCase([word])} `, el('span', {}, countOf(count, 'company', 'companies'))))),
      el('h3', {}, 'What to try next'),
      el('ul', { class: 'steps' }, steps.map((step) => el('li', {}, step))))];
  }

  function hiddenByFilters(result, { text, state, status }) {
    const place = [status && `with status ${status}`, state && `in ${state}`].filter(Boolean).join(' ');
    const title = text.trim() ? `Nothing for ${quoted(text)} ${place}` : `No companies ${place}`;
    const elsewhere = `${countOf(result.total, 'company matches', 'companies match')} without the filters.`;
    const states = Object.entries(result.stateCounts).sort((a, b) => b[1] - a[1]);
    return [`${title}. ${elsewhere}`, el('section', { class: 'empty' },
      el('h2', {}, title),
      el('p', {}, elsewhere),
      el('div', { class: 'suggestions' },
        el('button', { type: 'button', class: 'button', onclick: actions.clearFilters }, 'Clear filters'),
        state && states.map(([name, count]) => el('button', { type: 'button', class: 'chip', onclick: () => actions.setState(name) }, `${name} `, el('span', {}, String(count))))))];
  }

  // Companies

  function companyList(result, text) {
    const current = groupByName(result.matches.filter((match) => !match.viaOldName));
    const former = groupByName(result.matches.filter((match) => match.viaOldName));
    const sections = [];
    if (current.length) sections.push([former.length ? 'Has this name now' : '', current]);
    if (former.length) sections.push(['Had this name before', former]);

    // A search for one company number is about that company, so open it straight away.
    const openFirst = result.byNumber && result.matches.length === 1;
    return el('div', { class: 'sections' }, sections.map(([title, groups]) => {
      const differing = result.kind === 'all' ? new Set() : namesDifferingInSmallWords(groups);
      const list = el('div', { class: 'groups' });
      const more = el('button', { type: 'button', class: 'button more' });
      const addPage = () => {
        const from = list.childElementCount;
        list.append(...groups.slice(from, from + NAMES_PER_PAGE).map((group) => companyGroup(group, { differing, openFirst, result })));
        const left = groups.slice(list.childElementCount).reduce((sum, group) => sum + group.length, 0);
        more.textContent = `Show more (${left} left)`;
        more.hidden = left === 0;
        if (from > 0) list.children[from].querySelector('.open')?.focus();
      };
      more.addEventListener('click', addPage);
      addPage();
      return el('section', {},
        el('h2', { class: title ? 'section-title' : 'visually-hidden' }, title || 'Companies'),
        differing.size > 0 && el('p', { class: 'hint' }, 'Some of these names differ only in the ', el('mark', {}, 'underlined'), ' words.'),
        list, more);
    }));
  }

  function groupByName(matches) {
    const groups = new Map();
    for (const match of matches) groups.set(match.company.name, [...(groups.get(match.company.name) ?? []), match]);
    return [...groups.values()];
  }

  function companyGroup(group, { differing, openFirst, result }) {
    const { company } = group[0];
    const total = tools.sameName(company).length;
    const name = displayName(company, differing.has(company.name));
    if (total === 1) return el('article', { class: 'group' }, companyRow(company, name, { isName: true, open: openFirst, result }));

    const count = group.length === total
      ? `${total} companies have this exact name`
      : `Showing ${group.length} of ${total} companies with this exact name`;
    return el('article', { class: 'group shared' },
      el('header', {}, el('h3', {}, name), el('p', {}, count)),
      group.map((match) => companyRow(match.company, tools.tellApart(match.company), { open: openFirst, result })));
  }

  function companyRow(company, title, { isName = false, open = false, result }) {
    const detailsId = `details-${company.number}`;
    const details = el('div', { id: detailsId, class: 'details', hidden: !open }, numberDetails(company));
    const button = el('button', { type: 'button', class: 'open', 'aria-expanded': String(open), 'aria-controls': detailsId,
      onclick: () => {
        details.hidden = !details.hidden;
        button.setAttribute('aria-expanded', String(!details.hidden));
      } }, title);
    return el('div', { class: 'company' },
      el('div', { class: 'facts' },
        el('div', { class: 'lead' },
          el(isName ? 'h3' : 'p', { class: 'lead-title' }, button),
          company.oldName && el('p', { class: 'old-name' }, 'Old name: ', el('span', {}, company.oldName)),
          el('p', { class: 'number' }, numberText(company, result), copyButton('Copy', company.number, `Copy number ${company.number}`))),
        fact('State', company.state),
        fact('Incorporated', formatDate(company.incorporated)),
        fact('Paid-up capital', formatRupees(company.capital)),
        el('p', { class: 'status', 'data-status': company.status }, company.status)),
      details);
  }

  const fact = (label, value) => el('p', { class: 'fact' }, el('span', { class: 'value' }, value), ' ', el('span', { class: 'label' }, label));

  /** After a mistyped number, marks the characters that differ from what was typed. */
  function numberText(company, result) {
    if (result.kind !== 'near-number') return el('span', {}, company.number);
    const { typedNumber } = result;
    const offset = company.number.length - typedNumber.length;
    if (offset !== 0 && typedNumber.length > 6) return el('span', {}, company.number);
    return el('span', {}, [...company.number].map((char, index) =>
      (index >= offset && char !== typedNumber[index - offset] ? el('mark', {}, char) : char)));
  }

  function numberDetails(company) {
    const link = new URL(`?q=${company.number}`, location.href).href;
    return [
      el('p', { class: 'details-title' }, 'What the company number says'),
      el('ul', { class: 'number-parts' }, explainNumber(company).map(([part, meaning]) =>
        el('li', {}, el('span', { class: 'part' }, part), ' ', el('span', { class: 'label' }, meaning)))),
      copyButton('Copy link to this company', link),
    ];
  }

  function copyButton(label, value, spokenLabel) {
    const button = el('button', { type: 'button', class: 'text-button copy', 'aria-label': spokenLabel,
      onclick: async () => {
        let done = 'Copied';
        try { await navigator.clipboard.writeText(value); } catch { done = 'Couldn’t copy'; }
        button.textContent = done;
        actions.announce(done);
        setTimeout(() => { button.textContent = label; }, 1600);
      } }, label);
    return button;
  }

  return { render };
}

const SMALL_WORDS = /^(\(?india\)?|private)$/i;
const coreOf = (name) => name.split(' ').filter((word) => !SMALL_WORDS.test(word)).join(' ').toLowerCase();

/** Names on screen that are the same apart from "India" or "Private". */
function namesDifferingInSmallWords(groups) {
  const byCore = new Map();
  for (const [{ company }] of groups) byCore.set(coreOf(company.name), [...(byCore.get(coreOf(company.name)) ?? []), company.name]);
  return new Set([...byCore.values()].filter((names) => names.length > 1).flat());
}

function displayName(company, markSmallWords) {
  if (!markSmallWords) return company.name;
  return el('span', {}, company.name.split(' ').flatMap((word, index) => {
    const marked = SMALL_WORDS.test(word) || (company.isPublic && word === 'Limited');
    return [index ? ' ' : '', marked ? el('mark', {}, word) : word];
  }));
}
