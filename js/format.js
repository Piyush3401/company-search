// Turns raw values into the way Indian readers expect to see them.

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const wholeNumber = new Intl.NumberFormat('en-IN');
const shortNumber = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

export const formatDate = (isoDate) => dateFormat.format(new Date(`${isoDate}T00:00:00Z`));

export function formatRupees(amount) {
  if (amount >= 1e7) return `₹${shortNumber.format(amount / 1e7)} crore`;
  if (amount >= 1e5) return `₹${shortNumber.format(amount / 1e5)} lakh`;
  return `₹${wholeNumber.format(amount)}`;
}

export const countOf = (count, one, many = `${one}s`) => `${wholeNumber.format(count)} ${count === 1 ? one : many}`;

export const shorten = (text, limit = 60) => {
  const tidy = text.trim().replace(/\s+/g, ' ');
  return tidy.length > limit ? `${tidy.slice(0, limit).trimEnd()}…` : tidy;
};

export const titleCase = (words) => words.map((word) => word[0].toUpperCase() + word.slice(1)).join(' ');

/** The parts a 21-character company number is made of. */
export function explainNumber(company) {
  const { number } = company;
  return [
    [number.slice(0, 1), number[0] === 'L' ? 'Listed' : 'Not listed'],
    [number.slice(1, 6), 'Industry code'],
    [number.slice(6, 8), company.state],
    [number.slice(8, 12), 'Year'],
    [number.slice(12, 15), company.isPublic ? 'Public' : 'Private'],
    [number.slice(15), 'Registration no.'],
  ];
}
