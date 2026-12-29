// Turns the CSV file into company records the rest of the app can trust.

const COLUMNS = ['company_number', 'name', 'old_name', 'state', 'incorporated', 'status', 'paid_up_capital_inr'];
const COMPANY_NUMBER = /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/;

/** Splits CSV text into rows. Handles quoted fields, so a name may contain a comma. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const endField = () => { row.push(field.trim()); field = ''; };
  const endRow = () => {
    endField();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  };

  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') endField();
    else if (char === '\n') endRow();
    else if (char !== '\r') field += char;
  }
  endRow();
  return rows;
}

/**
 * Reads the company list. A missing column is fatal; a bad row is skipped and
 * reported, so one broken line cannot take the whole search down.
 */
export function readCompanies(csvText) {
  const [header = [], ...rows] = parseCsv(csvText);
  const missing = COLUMNS.filter((column) => !header.includes(column));
  if (missing.length) throw new Error(`The company list is missing: ${missing.join(', ')}`);

  const at = Object.fromEntries(COLUMNS.map((column) => [column, header.indexOf(column)]));
  const companies = [];
  const skipped = [];
  const seen = new Set();

  rows.forEach((row, index) => {
    const get = (column) => row[at[column]] ?? '';
    const number = get('company_number').toUpperCase();
    const capital = Number(get('paid_up_capital_inr'));
    const valid = COMPANY_NUMBER.test(number) && !seen.has(number) && get('name') && get('state')
      && get('status') && /^\d{4}-\d{2}-\d{2}$/.test(get('incorporated')) && Number.isFinite(capital);
    if (!valid) { skipped.push(index + 2); return; }
    seen.add(number);
    companies.push({
      number,
      name: get('name'),
      oldName: get('old_name'),
      state: get('state'),
      incorporated: get('incorporated'),
      year: get('incorporated').slice(0, 4),
      status: get('status'),
      capital,
      isPublic: number.slice(12, 15) === 'PLC',
    });
  });
  return { companies, skipped };
}
