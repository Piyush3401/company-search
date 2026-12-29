import test from 'node:test';
import assert from 'node:assert/strict';
import { companies, names, sameName, search, skipped, tellApart } from './helpers.js';
import { readCompanies } from '../js/companies.js';
import { slipsBetween, wordScore } from '../js/words.js';

const everyNameStarts = (result, start) => {
  assert.ok(result.matches.length > 0, 'expected at least one match');
  for (const { company, viaOldName } of result.matches) {
    assert.ok((viaOldName ? company.oldName : company.name).startsWith(start), `${company.name} should not match`);
  }
};

test('reads all 600 companies and skips none', () => {
  assert.equal(companies.length, 600);
  assert.deepEqual(skipped, []);
});

test('skips a broken row but refuses a file with a missing column', () => {
  const head = 'company_number,name,old_name,state,incorporated,status,paid_up_capital_inr';
  const good = 'U63241UP2023PTC100000,"Asha, Bros Private Limited",,Uttar Pradesh,2023-07-22,Active,100000';
  const result = readCompanies(`${head}\r\n${good}\r\nnot-a-number,X,,Y,2020-01-01,Active,1\r\n`);
  assert.equal(result.companies[0].name, 'Asha, Bros Private Limited');
  assert.deepEqual(result.skipped, [3]);
  assert.throws(() => readCompanies('name,state\nA,B'), /missing: company_number/);
});

test('every company is found by its own name, old name and number', () => {
  for (const company of companies) {
    const byName = search(company.name).matches;
    assert.ok(byName.some((match) => match.company === company), company.name);
    assert.equal(byName[0].company.name.replace(/[()]/g, ''), company.name.replace(/[()]/g, ''), 'its exact name comes first');
    assert.deepEqual(search(company.number).matches.map((match) => match.company), [company]);
    if (company.oldName) {
      const hit = search(company.oldName).matches.find((match) => match.company === company);
      assert.ok(hit?.viaOldName, company.oldName);
    }
  }
});

test('finds misspelt names and says how it read them', () => {
  for (const [typed, start, reading] of [
    ['vasundara kemicals', 'Vasundhra Chemicals', ['vasundhra', 'chemicals']],
    ['zefirus helthcare', 'Zephyrus Healthcare', ['zephyrus', 'healthcare']],
    ['cauveri trading', 'Kaveriya Trading', ['kaveriya', 'trading']],
    ['mnathan logistcs', 'Manthan Logistics', ['manthan', 'logistics']],
  ]) {
    const result = search(typed);
    everyNameStarts(result, start);
    assert.deepEqual(result.reading, reading);
  }
});

test('repairs spacing and ignores Pvt Ltd, punctuation and case', () => {
  everyNameStarts(search('blue peak infra'), 'Bluepeak Infra');
  everyNameStarts(search('manthanlogistics'), 'Manthan Logistics');
  everyNameStarts(search('M/s. MANTHAN  LOGISTICS (P) LTD.'), 'Manthan Logistics');
});

test('finds a company by its old name and marks it as such', () => {
  const [match] = search('everline foods').matches;
  assert.equal(match.company.name, 'Quillon Agro India Private Limited');
  assert.equal(match.viaOldName, true);
});

test('India, Private and Limited only decide the order of near-twins', () => {
  const withIndia = search('manthan logistics india');
  assert.equal(names(withIndia)[0], 'Manthan Logistics India Private Limited');
  assert.ok(names(withIndia).includes('Manthan Logistics Private Limited'));
  assert.equal(names(search('manthan logistics ltd'))[0], 'Manthan Logistics Limited');
  assert.equal(names(search('manthan logistics pvt ltd'))[0], 'Manthan Logistics Private Limited');
});

test('accepts a state, status or year typed next to the name', () => {
  const result = search('manthan logistics telengana');
  assert.equal(result.matches.length, 2);
  assert.ok(result.matches.every(({ company }) => company.state === 'Telangana'));
  assert.ok(search('manthan 1997').matches.every(({ company }) => company.year === '1997'));
  assert.ok(search('struck off kerala').matches.every(({ company }) => company.status === 'Strike Off' && company.state === 'Kerala'));
});

test('reads company numbers with spaces, labels, O for 0, or only the last digits', () => {
  for (const typed of ['U63241 UP 2023 PTC 100000', 'CIN: u63241up2023ptc100000', 'U63241UP2O23PTC1OOOOO', 'cin U63241-UP-2023-PTC-1OOOOO', '100000']) {
    const result = search(typed);
    assert.equal(result.kind, 'match', typed);
    assert.equal(result.matches[0].company.number, 'U63241UP2023PTC100000', typed);
  }
  assert.equal(search('Please check U63241UP2023PTC100000 before signing the lease.').matches.length, 1);
});

test('a wrong company number is offered as a near miss, never as a match', () => {
  const result = search('U63241UP2023PTC100001');
  assert.equal(result.kind, 'near-number');
  assert.equal(result.slips, 1);
  assert.equal(search('999999').kind, 'none');
});

test('never passes off a different company as a match', () => {
  for (const typed of ['tata steels', 'reliance', 'infosys', 'xyz', 'a'.repeat(5000), '<img src=x onerror=1>']) {
    assert.equal(search(typed).kind, 'none', typed.slice(0, 20));
  }
  const partial = search('manthan logistics hyderabad');
  assert.equal(partial.kind, 'partial');
  assert.deepEqual(partial.unmatched, ['hyderabad']);
});

test('explains input it cannot use', () => {
  assert.equal(search('').kind, 'all');
  assert.equal(search('   ').matches.length, 600);
  assert.equal(search('private limited').reason, 'legal-words');
  assert.equal(search('मंथन').reason, 'no-letters');
  assert.equal(search('m').reason, 'short');
});

test('picks the company out of a pasted paragraph', () => {
  const result = search('Tax invoice issued by M/s Manthan Logistics Pvt. Ltd., Plot 12, Phase II, Jeedimetla, Hyderabad, Telangana 500055 dated 12 March');
  assert.equal(result.isLong, true);
  everyNameStarts(result, 'Manthan Logistics');
});

test('filters narrow the results and report what they hide', () => {
  const result = search('manthan logistics', { state: 'Gujarat' });
  assert.equal(result.matches.length, 0);
  assert.equal(result.total, 7);
  assert.equal(result.stateCounts.Telangana, 2);
  const both = search('', { state: 'Kerala', status: 'Active' });
  assert.ok(both.matches.every(({ company }) => company.state === 'Kerala' && company.status === 'Active'));
  assert.equal(both.stateCounts.Kerala, both.matches.length);
});

test('no two companies with the same name get the same description', () => {
  for (const company of companies) {
    const twins = sameName(company);
    const lines = twins.map(tellApart);
    if (twins.length === 1) assert.deepEqual(lines, ['']);
    else assert.equal(new Set(lines).size, twins.length, lines.join(' | '));
  }
});

test('the rest of the name decides what a misspelt word meant', () => {
  everyNameStarts(search('tarangini indra'), 'Tarangini Infra');
  everyNameStarts(search('indra'), 'Indrayani');
});

test('counts typing slips and keeps different words in the list apart', () => {
  assert.equal(slipsBetween('manthan', 'mnathan'), 1);
  assert.equal(slipsBetween('steels', 'steel'), 1);
  const words = [...new Set(companies.flatMap((company) => company.name.toLowerCase().split(' ').slice(0, 2)))];
  for (const a of words) for (const b of words) if (a !== b) assert.ok(wordScore(a, b) < 0.7, `${a} / ${b}`);
});
