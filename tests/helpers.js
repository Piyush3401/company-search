import { readFileSync } from 'node:fs';
import { readCompanies } from '../js/companies.js';
import { createSearch } from '../js/search.js';
import { createTellApart } from '../js/tell-apart.js';

const csv = readFileSync(new URL('../companies.csv', import.meta.url), 'utf8');
export const { companies, skipped } = readCompanies(csv);
export const search = createSearch(companies);
export const { sameName, tellApart } = createTellApart(companies);
export const names = (result) => [...new Set(result.matches.map((match) => match.company.name))];
