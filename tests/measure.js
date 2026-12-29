// Misspells every company name in six ways and counts how often the search still puts
// that name first. Run with: npm run measure
import { companies, names, search } from './helpers.js';

// A fixed seed, so two runs give the same numbers.
let seed = 20261231;
const random = (max) => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return Math.floor((seed / 2147483648) * max);
};
const NEAR_KEYS = {
  a: 'sq', b: 'vn', c: 'xv', d: 'sf', e: 'wr', f: 'dg', g: 'fh', h: 'gj', i: 'uo', j: 'hk', k: 'jl', l: 'k', m: 'n',
  n: 'bm', o: 'ip', p: 'o', q: 'w', r: 'et', s: 'ad', t: 'ry', u: 'yi', v: 'cb', w: 'qe', x: 'zc', y: 'tu', z: 'x',
};
/** Applies a change to one letter of each word, never the first. */
const eachWord = (change) => (name) => name.split(' ').map((word) => change(word, 1 + random(word.length - 2))).join(' ');

const MISTAKES = {
  'missing letter': eachWord((word, i) => word.slice(0, i) + word.slice(i + 1)),
  'swapped letters': eachWord((word, i) => word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2)),
  'neighbouring key': eachWord((word, i) => word.slice(0, i) + NEAR_KEYS[word[i]][random(NEAR_KEYS[word[i]].length)] + word.slice(i + 1)),
  'doubled letter': eachWord((word, i) => word.slice(0, i) + word[i] + word.slice(i)),
  'spelt by sound': (name) => name.replace(/ph/g, 'f').replace(/dh/g, 'd').replace(/th/g, 't').replace(/ch/g, 'k')
    .replace(/aa/g, 'a').replace(/ee/g, 'i').replace(/v/g, 'w').replace(/y/g, 'i'),
  'no spaces': (name) => name.replaceAll(' ', ''),
};

const core = (name) => name.toLowerCase().replace(/\b(private|limited|pvt|ltd|india)\b|[()]/g, '').replace(/\s+/g, ' ').trim();
const targets = [...new Set(companies.map((company) => core(company.name)))];
const plainSearch = (typed) => companies.filter((company) => company.name.toLowerCase().includes(typed));

console.log(`${targets.length} different names, each misspelt in every word\n`);
console.log('mistake            this search   plain "contains"');
let slowest = 0;
for (const [label, misspell] of Object.entries(MISTAKES)) {
  let found = 0;
  let plain = 0;
  const missed = [];
  for (const target of targets) {
    const typed = misspell(target);
    const start = performance.now();
    const result = search(typed);
    slowest = Math.max(slowest, performance.now() - start);
    const first = result.kind === 'match' ? names(result)[0] : '';
    if (first && core(first) === target) found++; else missed.push(`${typed} (${target})`);
    if (plainSearch(typed).some((company) => core(company.name) === target)) plain++;
  }
  const percent = (count) => `${((100 * count) / targets.length).toFixed(1)}%`.padStart(6);
  console.log(`${label.padEnd(18)} ${percent(found)}        ${percent(plain)}   ${missed.slice(0, 4).join(', ')}`);
}
console.log(`\nslowest single search: ${slowest.toFixed(1)} ms`);
