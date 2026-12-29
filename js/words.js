// Compares single words: how likely is it that someone typing A meant B?

/** Words that appear in almost every registered name, so they cannot identify one. */
export const LEGAL_WORDS = new Set([
  'private', 'pvt', 'pvtltd', 'p', 'limited', 'ltd', 'llp', 'company', 'co', 'the', 'and',
  'ms', 'messrs', 'cin', 'no', 'number', 'of',
]);

/** Everyday long or short forms of words used in the list. */
const ALIASES = { infrastructure: 'infra', traders: 'trading', trader: 'trading', bharat: 'india' };

export function splitWords(text) {
  return text
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\bm\/s\b/g, ' ')
    .replace(/['’.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((word) => (Object.hasOwn(ALIASES, word) ? ALIASES[word] : word));
}

/**
 * Reduces a word to how it sounds in Indian English, so spellings that sound the
 * same get the same key: Vasundhra / Vasundhara / Wasundra, Zephyrus / Zefirus.
 */
export function soundKey(word) {
  const consonants = word
    .replace(/ph/g, 'f')
    .replace(/ch|ck|kh|q/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/c/g, 'k')
    .replace(/w/g, 'v')
    .replace(/z/g, 's')
    .replace(/(?!^)h/g, '')
    .replace(/y/g, 'i');
  const first = consonants[0] ?? '';
  const start = /[aeiou]/.test(first) ? 'a' : first;
  return (start + consonants.slice(1).replace(/[aeiou]/g, '')).replace(/(.)\1+/g, '$1');
}

/**
 * Number of typing slips between two words. A missing, extra or wrong letter is
 * one slip, and so are two swapped neighbours (Damerau-Levenshtein distance).
 */
export function slipsBetween(a, b) {
  let beforePrevious = [];
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        current[j] = Math.min(current[j], beforePrevious[j - 2] + 1);
      }
    }
    beforePrevious = previous;
    previous = current;
  }
  return previous[b.length];
}

/** Longer words may contain more slips. Short ones must be exact, or everything matches. */
function slipsAllowed(length) {
  if (length <= 3) return 0;
  if (length <= 5) return 1;
  if (length <= 7) return 2;
  return 3;
}

/** 1 = the same word, 0 = unrelated. */
export function wordScore(typed, word) {
  if (typed === word) return 1;
  if (typed.length >= 2 && word.startsWith(typed)) return 0.93 + 0.06 * (typed.length / word.length);

  const key = soundKey(typed);
  if (key.length >= 3 && key === soundKey(word)) return 0.92;

  // Far too long to be this word. Also keeps a pasted wall of letters fast.
  if (typed.length > word.length + 3) return 0;

  const longest = Math.max(typed.length, word.length);
  const slips = slipsBetween(typed, word);
  if (slips <= slipsAllowed(longest)) return 0.95 * (1 - slips / longest);

  // An unfinished word that already has one slip in it: "vasnd" on the way to "vasundhra".
  if (typed.length >= 5 && word.length > typed.length) {
    const lengths = [typed.length - 1, typed.length, typed.length + 1];
    if (lengths.some((length) => slipsBetween(typed, word.slice(0, length)) <= 1)) return 0.65;
  }
  return 0;
}
