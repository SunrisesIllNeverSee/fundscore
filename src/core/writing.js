'use strict';

const { visibleLines } = require('./evidence');

/**
 * Is the README easy to take in? Five plain tests, each worth a fifth. They
 * measure shape, not taste or truth, and nothing here judges the English.
 */
function readWriting(ctx) {
  const rows = visibleLines(ctx).filter((r) => !r.fenced && r.text);
  const headings = rows.filter((r) => /^#{1,6}\s|^<h[1-6]\b/i.test(r.text)).length;
  const listed = rows.filter((r) => /^(?:[-*+]|\d+[.)])\s|^\|.*\|/.test(r.text)).length;
  const prose = rows
    .filter((r) => !/^(?:#{1,6}\s|\||!\[|\[!\[|<)/.test(r.text))
    .map((r) => r.text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, ' ').replace(/^(?:[-*+]|\d+[.)])\s+/, '').replace(/[*_`>]/g, ''));
  const words = prose.join(' ').match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) || [];
  const sentences = prose.flatMap((t) => t.split(/[.!?:](?:\s|$)/)).map((t) => (t.match(/[\p{L}\p{N}'’-]+/gu) || []).length).filter((n) => n > 2);
  const average = sentences.length ? sentences.reduce((a, b) => a + b, 0) / sentences.length : 0;
  const specifics = (prose.join('\n').match(/\b\d[\d,.]*\s?(?:%|x|ms|s|k|m|gb|mb|users?|customers?|minutes?|seconds?|hours?|days?|lines?|languages?|integrations?|countries|requests?|stars)?\b/gi) || []).length;
  return {
    words: words.length,
    tests: [
      { ok: words.length >= 150 && words.length <= 3000, name: '150 to 3,000 words' },
      { ok: headings >= 4, name: 'four or more sections' },
      { ok: listed >= 4, name: 'lists or tables to scan' },
      { ok: average > 0 && average <= 20, name: 'short sentences' },
      { ok: specifics >= 3, name: 'at least three numbers' },
    ],
  };
}

module.exports = { readWriting };
