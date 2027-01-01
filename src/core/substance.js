'use strict';

const { listFiles } = require('./loader');

// Deterministic substance tests. A file existing is not evidence: an empty
// document, an unedited scaffold or a repo with nothing in it earns no credit.
const MIN_DOC_WORDS = 15;
const MIN_CONTENT_WORDS = 50;
const MIN_CONTENT_FILES = 5;
const MIN_CODE_LINES = 5;
const SCORE_CAP_WITHOUT_PRODUCT = 25;

const CODE_FILE =
  /\.(?:[cm]?[jt]sx?|py|ipynb|rb|go|rs|java|kts?|swift|cs|fs|c|h|cc|cpp|hpp|mm?|php|scala|clj[sc]?|cljc|ex|exs|erl|hs|ml|lua|r|jl|dart|zig|nim|lisp|el|scm|pl|pm|sh|bash|zsh|ps1|sql|vue|svelte|astro|html|css|scss|sol|tf|nix|proto|wgsl|glsl|hlsl|metal|cu|ino|vb|pas|f90|cob|cbl|asm|s|v|sv|vhdl?|gd|groovy|cr|d|elm|purs|rkt|coffee|cairo|move|hx)$/i;
const CONTENT_FILE = /\.(?:md|mdx|rst|txt|adoc|tex)$/i;
const TEST_FILE =
  /(?:^|[\\/])(?:tests?|__tests__|spec)[\\/]|(?:^|[\\/])(?:test_[^\\/]*|conftest|setup)\.py$|[._](?:test|spec)\.\w+$|_test\.\w+$/i;
// Files that only configure or describe the repo, never the product itself.
const CONFIG_FILE = /(?:^|[\\/])[^\\/]*\.config\.[cm]?[jt]s$|^\.github[\\/]/i;

const stripComments = (content) =>
  String(content || '').replace(/<!--[\s\S]*?(?:-->|$)/g, '');

/** Words someone actually wrote: no headings, comments, or empty template slots. */
function bodyWords(content) {
  const lines = stripComments(content).split(/\r?\n/);
  const isRule = (line) => /^\s*\|?[\s:|-]*-[\s:|-]*$/.test(line || '') && /\|/.test(line || '');
  const text = lines
    .filter(
      (line, i) =>
        !/^\s*#{1,6}\s/.test(line) && // headings
        !/^\s*(?:=+|-+)\s*$/.test(line) && // setext underline, rule
        !isRule(line) &&
        !(/\|/.test(line) && isRule(lines[i + 1])), // table header
    )
    .join('\n');
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) || [];
}

function isSubstantive(content, min = MIN_DOC_WORDS) {
  const words = bodyWords(content);
  // Repeating one word is not writing.
  return words.length >= min && new Set(words.map((w) => w.toLowerCase())).size >= min / 2;
}

/**
 * First candidate that holds real content. Also reports a file that exists but
 * is too thin, so the reason can say so. A candidate may be a directory.
 */
function findDocument(ctx, candidates, accept = () => false) {
  let thin = null;
  for (const name of candidates) {
    const found = ctx.findFile(name);
    if (!found) continue;
    const content = ctx.readFile(found);
    if (content !== null) {
      if (isSubstantive(content) || accept(stripComments(content)))
        return { found, thin: null };
    } else if (
      (ctx.files || []).some(
        (f) =>
          (f.startsWith(found + '/') || f.startsWith(found + '\\')) &&
          CONTENT_FILE.test(f) &&
          isSubstantive(ctx.readFile(f)),
      )
    ) {
      return { found, thin: null };
    }
    thin = thin || found;
  }
  return { found: null, thin };
}

const thinReason = (file) =>
  `${file} exists but has almost no content (fewer than ${MIN_DOC_WORDS} words beyond headings and placeholders).`;

/** Is a README section matching `heading` followed by real text? */
function hasSection(content, heading) {
  const lines = String(content || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^(#{1,6})\s+(.+)/);
    if (!h || !heading.test(h[2])) continue;
    let end = i + 1;
    while (end < lines.length) {
      const next = lines[end].match(/^(#{1,6})\s/);
      if (next && next[1].length <= h[1].length) break;
      end++;
    }
    if (isSubstantive(lines.slice(i + 1, end).join('\n'))) return true;
  }
  return false;
}

/**
 * Does the repo contain a product at all? Either source code outside tests and
 * config, or a real body of written content (skills, docs, a book, a dataset
 * description), since not every product is code.
 */
function findProduct(ctx) {
  const shallow = findProductIn(ctx, ctx.files || []);
  if (shallow.present || !ctx.repoRoot) return shallow;
  // The normal listing stops a few folders down; Java and Kotlin sources sit deeper.
  return findProductIn(ctx, listFiles(ctx.repoRoot, 12));
}

function findProductIn(ctx, files) {
  for (const f of files) {
    if (!CODE_FILE.test(f) || TEST_FILE.test(f) || CONFIG_FILE.test(f)) continue;
    const lines = (ctx.readFile(f) || '').split(/\r?\n/).filter((l) => /\w/.test(l));
    // Generated one-line bundles still count by size.
    if (lines.length >= MIN_CODE_LINES || lines.join('').length >= 400) {
      return { present: true, kind: 'code', evidence: [f], reason: `Source code found (${f}).` };
    }
  }
  const written = [];
  for (const f of files) {
    if (!CONTENT_FILE.test(f) || /^(?:readme|licen[sc]e)\b/i.test(f) || CONFIG_FILE.test(f)) continue;
    if (isSubstantive(ctx.readFile(f), MIN_CONTENT_WORDS)) written.push(f);
    if (written.length >= MIN_CONTENT_FILES) {
      return { present: true, kind: 'content', evidence: written, reason: 'A body of written content found; no source code.' };
    }
  }
  return {
    present: false,
    kind: null,
    evidence: [],
    reason: `No product found: no source code outside tests, and fewer than ${MIN_CONTENT_FILES} documents with real content. Overall score is capped at ${SCORE_CAP_WITHOUT_PRODUCT}.`,
  };
}

module.exports = {
  bodyWords,
  isSubstantive,
  findDocument,
  thinReason,
  hasSection,
  findProduct,
  SCORE_CAP_WITHOUT_PRODUCT,
};
