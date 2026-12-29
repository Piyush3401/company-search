// The search itself. No page code here, so it can be tested on its own.
//
//   text typed -> readQuery -> matchCompany for each company -> keep the best tier -> filter
//
// The rule: every word typed must match something about the company (its name, old name,
// state, status, year or number). If no company satisfies every word, the closest ones
// are returned as "partial", together with the words that did not match.

import { LEGAL_WORDS, slipsBetween, splitWords, wordScore } from './words.js';

export const MAX_QUERY_LENGTH = 500;
const LONG_TEXT_WORDS = 8;
const FULL_NUMBER = /[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}/;
const YEAR = /^(19|20)\d\d$/;
const STATUS_WORDS = {
  Active: ['active'],
  Amalgamated: ['amalgamated', 'merged'],
  'Strike Off': ['strike', 'struck', 'off'],
  'Under Liquidation': ['liquidation', 'liquidated'],
};

const compact = (text) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');
/** O and 0, I and 1 look alike on paper, so treat them as the same character. */
const lookalike = (number) => number.replace(/O/g, '0').replace(/I/g, '1');

export function createSearch(companies) {
  const records = companies.map((company) => {
    const words = splitWords(company.name);
    return {
      company,
      nameWords: words.filter((word) => !LEGAL_WORDS.has(word)),
      oldWords: splitWords(company.oldName).filter((word) => !LEGAL_WORDS.has(word)),
      stateWords: splitWords(company.state),
      stateCode: company.number.slice(6, 8).toLowerCase(),
      statusWords: STATUS_WORDS[company.status] ?? splitWords(company.status),
      hasIndia: words.includes('india'),
      lookalikeNumber: lookalike(company.number),
    };
  });

  // How many companies use each word. Rare words identify a company better than common ones.
  const usedBy = new Map();
  for (const { nameWords, oldWords } of records) {
    for (const word of new Set([...nameWords, ...oldWords])) usedBy.set(word, (usedBy.get(word) ?? 0) + 1);
  }
  const vocabulary = [...usedBy.keys()];
  const stateVocabulary = [...new Set(records.flatMap((record) => record.stateWords))];

  const bestNameScore = (typed) => Math.max(0, ...vocabulary.map((word) => wordScore(typed, word)));
  const isWholeWord = (typed) => vocabulary.some((word) => word.length - typed.length <= 1 && wordScore(typed, word) >= 0.8);

  const isIndia = (typed) => {
    const score = typed.length >= 4 ? wordScore(typed, 'india') : 0;
    return score >= 0.75 && score >= bestNameScore(typed);
  };

  /** Repairs spacing: "blue peak" -> "bluepeak", "manthanlogistics" -> "manthan logistics". */
  function fixSpacing(words) {
    const joined = [];
    for (let i = 0; i < words.length; i++) {
      const pair = i + 1 < words.length ? words[i] + words[i + 1] : '';
      const bothFine = pair && isWholeWord(words[i]) && isWholeWord(words[i + 1]);
      if (pair && !bothFine && !/\d/.test(pair) && isWholeWord(pair)
        && !stateVocabulary.includes(words[i + 1])) {
        joined.push(pair);
        i++;
      } else joined.push(words[i]);
    }
    return joined.flatMap((word) => {
      if (word.length < 7 || /\d/.test(word) || bestNameScore(word) > 0) return [word];
      for (let cut = 3; cut <= word.length - 3; cut++) {
        const parts = [word.slice(0, cut), word.slice(cut)];
        if (parts.every(isWholeWord)) return parts;
      }
      return [word];
    });
  }

  function readQuery(text) {
    const clipped = text.slice(0, MAX_QUERY_LENGTH);
    const allWords = splitWords(clipped);
    const useful = fixSpacing(allWords.filter((word) => !LEGAL_WORDS.has(word)));
    // "India" is added and dropped freely, so it only decides ties, unless it is all we have.
    const withoutIndia = useful.filter((word) => !isIndia(word));
    const words = withoutIndia.length ? withoutIndia : useful;
    const isLong = words.length > LONG_TEXT_WORDS;
    const saysPrivate = allWords.some((word) => ['private', 'pvt', 'pvtltd', 'p'].includes(word));
    const saysLimited = allWords.some((word) => ['limited', 'ltd'].includes(word));

    return {
      hadWords: allWords.length > 0,
      isLong,
      saysIndia: useful.some(isIndia),
      type: saysPrivate ? 'private' : saysLimited ? 'public' : '',
      tokens: [...new Set(words)].map((word) => readToken(word, isLong)),
    };
  }

  /** Works out once per typed word which name and state words it could stand for. */
  function readToken(typed, strict) {
    const minimum = strict ? 0.85 : 0;
    const closest = (options) =>
      new Map(options.map((word) => [word, wordScore(typed, word)]).filter(([, score]) => score > minimum));
    const hasDigit = /\d/.test(typed);
    const isYear = YEAR.test(typed);
    const names = hasDigit ? new Map() : closest(vocabulary);
    if (!isIndia(typed)) names.delete('india');
    const states = hasDigit ? new Map() : closest(stateVocabulary);
    // A state only competes with a name when it is at least as good a reading, and "de"
    // should bring up Devgiri, not every company in Delhi.
    const nameBest = Math.max(0, ...names.values());
    for (const [word, score] of states) {
      if (score < nameBest || (nameBest && typed.length < 4)) states.delete(word);
    }
    const [likeliest = ''] = [...names].sort((a, b) => b[1] - a[1])[0] ?? [];
    return {
      typed,
      names,
      states,
      likeliest,
      year: isYear ? typed : '',
      numberPart: hasDigit && !isYear && typed.length >= 4 ? lookalike(typed.toUpperCase()) : '',
      weight: Math.log(1 + companies.length / (usedBy.get(likeliest) ?? 1)),
    };
  }

  /** Scores one company against every typed word, using either its current or its old name. */
  function scoreName(record, nameWords, query) {
    let score = 0;
    let possible = 0;
    let matchedFirstWord = false;
    const unmatched = [];
    const readings = [];
    for (const token of query.tokens) {
      let best = 0;
      let readAs = '';
      nameWords.forEach((word, index) => {
        const value = token.names.get(word) ?? 0;
        if (value > 0 && index === 0) matchedFirstWord = true;
        if (value > best) { best = value; readAs = word; }
      });
      let weight = token.weight;
      if (!best) {
        const stateWord = record.stateWords.find((word) => token.states.has(word));
        const matchesFact = (token.year && token.year === record.company.year)
          || (token.numberPart && record.lookalikeNumber.includes(token.numberPart))
          || stateWord
          || token.typed === record.stateCode
          || record.statusWords.includes(token.typed);
        if (matchesFact) {
          best = 1;
          weight = 1;
          readAs = stateWord ?? '';
          if (token.numberPart) weight = 4;
        }
      }
      possible += weight;
      score += weight * best;
      if (!best) unmatched.push(token.typed);
      else readings.push({ typed: token.typed, word: readAs || token.typed });
    }
    return { score, share: possible ? score / possible : 0, unmatched, matchedFirstWord, readings };
  }

  function matchCompany(record, query) {
    const current = scoreName(record, record.nameWords, query);
    const old = record.oldWords.length ? scoreName(record, record.oldWords, query) : null;
    const viaOldName = Boolean(old && old.score > current.score);
    const match = viaOldName ? old : current;
    const { company, hasIndia } = record;
    // Small nudges that only separate near-twins; they never outweigh a better word match.
    let rank = match.share;
    if (viaOldName) rank -= 0.03;
    else {
      if (query.saysIndia === hasIndia) rank += 0.02;
      if (query.type && (query.type === 'public') === company.isPublic) rank += 0.01;
    }
    return { company, viaOldName, ...match, rank };
  }

  function searchByWords(query) {
    const matches = records.map((record) => matchCompany(record, query)).filter((match) => match.score > 0);
    const complete = matches.filter((match) => match.unmatched.length === 0);
    if (complete.length) {
      // The whole name decides what a misspelt word meant: "tarangini indra" is Tarangini
      // Infra, although "indra" on its own looks more like Indrayani.
      const bestShare = Math.max(...complete.map((match) => match.share));
      return { kind: 'match', matches: complete.filter((match) => match.share >= bestShare - 0.05), unmatched: [] };
    }

    // Nothing fits every word: keep only the companies that fit the most of what was typed.
    const best = Math.max(0, ...matches.map((match) => match.score));
    const closest = matches.filter((match) => match.score >= best - 0.15);
    // Sharing only a trade word ("Steels") is not a useful answer to "Tata Steels".
    const useful = closest.filter((match) => match.matchedFirstWord);
    if (!useful.length) return { kind: 'none', matches: [], unmatched: query.tokens.map((token) => token.typed) };
    const missedByAll = query.tokens.map((token) => token.typed)
      .filter((typed) => useful.every((match) => match.unmatched.includes(typed)));
    return { kind: query.isLong ? 'match' : 'partial', matches: useful, unmatched: missedByAll };
  }

  /** Looks for a full company number, even mistyped. Returns null when the text has none. */
  function searchByNumber(text) {
    const clipped = text.slice(0, MAX_QUERY_LENGTH);
    const whole = compact(clipped).replace(/^(CIN|COMPANYNUMBER)(NO|NUMBER)?/, '');
    const digits = (value) => value.replace(/\D/g, '').length;
    const looksFull = (value) => value.length >= 18 && value.length <= 24
      && digits(value) >= 8 && digits(lookalike(value)) >= 13;
    const exactForm = compact(clipped).match(FULL_NUMBER)?.[0];
    const typed = exactForm ?? [whole, ...clipped.split(/\s+/).map(compact)].find(looksFull);
    if (typed) {
      const wanted = lookalike(typed);
      const exact = records.filter((record) => record.lookalikeNumber === wanted);
      if (exact.length) return { kind: 'match', typedNumber: typed, records: exact };
      return { typedNumber: typed, ...closestNumbers(wanted, (record) => record.lookalikeNumber, 3) };
    }
    // Only the last six digits: the registration number.
    if (/^\d{6}$/.test(whole) && !records.some((record) => record.lookalikeNumber.includes(whole))) {
      return { typedNumber: whole, ...closestNumbers(whole, (record) => record.company.number.slice(-6), 1) };
    }
    return null;
  }

  function closestNumbers(wanted, numberOf, limit) {
    const near = records
      .map((record) => ({ record, slips: slipsBetween(wanted, numberOf(record)) }))
      .filter(({ slips }) => slips <= limit);
    if (!near.length) return { kind: 'none', records: [] };
    const fewest = Math.min(...near.map(({ slips }) => slips));
    return { kind: 'near-number', slips: fewest, records: near.filter(({ slips }) => slips === fewest).map(({ record }) => record) };
  }

  /** Single words from a failed search that would find something on their own. */
  function suggestWords(query) {
    return query.tokens
      .filter((token) => token.likeliest)
      .map((token) => ({ word: token.likeliest, count: usedBy.get(token.likeliest) }))
      .sort((a, b) => a.count - b.count)
      .slice(0, 3);
  }

  function find(text) {
    if (!text.trim()) return { kind: 'all', matches: records.map(({ company }) => ({ company, viaOldName: false, rank: 0 })) };

    const byNumber = searchByNumber(text);
    if (byNumber) {
      const { records: found, ...rest } = byNumber;
      return { ...rest, byNumber: true, matches: found.map(({ company }) => ({ company, viaOldName: false, rank: 1 })) };
    }

    const query = readQuery(text);
    const tooShort = query.tokens.length > 0 && query.tokens.every(({ typed }) => typed.length < 2 || /^\d{1,3}$/.test(typed));
    if (!query.tokens.length || tooShort) {
      return { kind: 'too-vague', reason: !query.hadWords ? 'no-letters' : tooShort ? 'short' : 'legal-words', matches: [] };
    }
    const result = searchByWords(query);
    const top = result.matches.reduce((best, match) => (!best || match.rank > best.rank ? match : best), null);
    const readings = top?.readings ?? [];
    const corrected = readings.some(({ typed, word }) => !word.startsWith(typed));
    return {
      ...result,
      isLong: query.isLong,
      reading: corrected || query.isLong ? readings.map(({ word }) => word) : [],
      suggestions: result.kind === 'match' ? [] : suggestWords(query),
    };
  }

  return function search(text, { state = '', status = '' } = {}) {
    const found = find(text);
    const inState = (match) => !state || match.company.state === state;
    const inStatus = (match) => !status || match.company.status === status;
    const kept = found.matches.filter((match) => inState(match) && inStatus(match));
    // When two names fit equally well, one that a running company uses comes first.
    const isActive = (match) => match.company.status === 'Active';
    const namesInUse = new Set(kept.filter(isActive).map((match) => match.company.name));
    const nameOrder = (match) => (found.kind === 'all' || namesInUse.has(match.company.name) ? 0 : 1);
    const statusOrder = (match) => (isActive(match) ? 0 : 1);
    const shown = kept.sort((a, b) =>
      (Math.abs(b.rank - a.rank) > 1e-9 ? b.rank - a.rank : 0)
      || nameOrder(a) - nameOrder(b)
      || a.company.name.localeCompare(b.company.name)
      || statusOrder(a) - statusOrder(b)
      || a.company.incorporated.localeCompare(b.company.incorporated));
    return {
      ...found,
      matches: shown,
      total: found.matches.length,
      stateCounts: countBy(found.matches.filter(inStatus), 'state'),
      statusCounts: countBy(found.matches.filter(inState), 'status'),
    };
  };
}

function countBy(matches, field) {
  const counts = {};
  for (const { company } of matches) counts[company[field]] = (counts[company[field]] ?? 0) + 1;
  return counts;
}
