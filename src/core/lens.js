'use strict';

const { claimLines, isUnrealized } = require('./evidence');

const STAGES = [
  [/\bpre[- ]seed\b/i, 'pre-seed'],
  [/\bseries[- ]?a\b/i, 'series-a'],
  [/\bseed\b/i, 'seed'],
  [/\bgrant\b/i, 'grant'],
];

function inferLens(textBlobs, overrides = {}) {
  const lines = textBlobs.filter(Boolean).flatMap(text => claimLines({
    findFile: file => file === 'README.md' ? file : null,
    readFile: () => text,
  }, ['README.md']).map(row => row.text));
  const combined = lines.join('\n');
  const fundraising = lines.filter(l => /\b(?:we are raising|we're raising|raising|seeking|currently raising|our (?:current )?(?:funding round|round)|funding round\s*:|applying for)\b/i.test(l) && !/\b(?:not raising|no plans|hypothetical|example)\b/i.test(l));
  const candidates = new Set();
  for (const line of fundraising) {
    const match = STAGES.find(([pattern]) => pattern.test(line));
    if (match) candidates.add(match[1]);
  }
  const round = candidates.size === 1 ? [...candidates][0] : 'unknown';
  const check = lines.filter(l => !isUnrealized(l)).join('\n').match(/\b(?:check size|first check|ticket size)\s*[:=]?\s*(\$\s*[\d,.]+\s*[kmb]?)/i);
  const checkSize = check ? check[1].replace(/\s/g, '') : 'unknown';
  let teamMode = 'unknown';
  const teamLine = lines.find(l => /(?:\b(?:i am|i'm|we are|our team)\b|\bteam mode\s*:)/i.test(l) && /\b(?:founders?|operating team|full team|staff)\b/i.test(l) && !isUnrealized(l));
  if (teamLine && /\b(?:solo|sole|single)\s+founder\b/i.test(teamLine)) teamMode = 'solo';
  else if (teamLine && /\b(?:co[- ]?founders?|founding team)\b/i.test(teamLine)) teamMode = 'small-team';
  else if (teamLine && /\b(?:operating team|full team|staff)\b/i.test(teamLine)) teamMode = 'operating-team';
  const naicsMatch = combined.match(/naics[:\s#*_]+(\d{4,6})/i);
  const naics = naicsMatch ? naicsMatch[1] : 'unknown';
  const supplied = overrides.lens || {};
  const fields = {round, checkSize, teamMode, naics};
  const confidence = {};
  for (const key of Object.keys(fields)) {
    confidence[key] = supplied[key] ? 'override' : fields[key] === 'unknown' ? 'default' : 'inferred';
    if (supplied[key]) fields[key] = supplied[key];
  }
  return {...fields, confidence};
}

module.exports = { inferLens };
