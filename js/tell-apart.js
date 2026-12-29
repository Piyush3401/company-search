// Companies can share the exact same registered name. This writes the one plain
// sentence that tells each of them from the others.

const STATUS_PHRASES = {
  Active: 'active one',
  Amalgamated: 'amalgamated one',
  'Strike Off': 'struck-off one',
  'Under Liquidation': 'one under liquidation',
};
const COUNT_WORDS = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six' };

export function createTellApart(companies) {
  const byName = new Map();
  for (const company of companies) {
    const same = byName.get(company.name) ?? [];
    same.push(company);
    byName.set(company.name, same);
  }

  /** Every company with exactly this registered name, whatever the filters say. */
  const sameName = (company) => byName.get(company.name) ?? [company];

  function tellApart(company) {
    const twins = sameName(company);
    if (twins.length < 2) return '';

    const local = twins.filter((twin) => twin.state === company.state);
    if (local.length === 1) return `The only one in ${company.state}`;

    const sameStatus = local.filter((twin) => twin.status === company.status);
    if (sameStatus.length === 1) return `The ${STATUS_PHRASES[company.status] ?? company.status} in ${company.state}`;

    const oldestFirst = [...local].sort((a, b) => a.incorporated.localeCompare(b.incorporated));
    const position = oldestFirst.indexOf(company);
    const size = COUNT_WORDS[local.length] ?? local.length;
    if (position === 0) return `The ${local.length === 2 ? 'older' : 'oldest'} of the ${size} in ${company.state}`;
    if (position === local.length - 1) return `The ${local.length === 2 ? 'newer' : 'newest'} of the ${size} in ${company.state}`;
    return `The one in ${company.state} from ${company.year}`;
  }

  return { sameName, tellApart };
}
