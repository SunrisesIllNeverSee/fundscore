'use strict';

// Conservative Markdown evidence extraction. The engine recognizes explicit,
// inspectable claims, not their truth; external verification is out of scope.
function claimLines(ctx, names) {
  const paths = [...new Set(names.flatMap(name => [name, 'docs/' + name]))];
  const rows = [];
  for (const name of paths) {
    const file = ctx.findFile ? ctx.findFile(name) : name;
    if (!file) continue;
    const content = ctx.readFile(file);
    if (!content) continue;
    let fence = null;
    let comment = false;
    let excludedLevel = 0;
    let section = '';
    content.split(/\r?\n/).forEach((raw, i) => {
      const trimmed = raw.trim();
      if (comment) {
        if (trimmed.includes('-->')) comment = false;
        return;
      }
      if (trimmed.includes('<!--')) {
        comment = !trimmed.includes('-->');
        return;
      }
      const marker = trimmed.match(/^(\x60{3,}|~{3,})/);
      if (marker) {
        if (!fence) fence = marker[1][0];
        else if (marker[1][0] === fence) fence = null;
        return;
      }
      if (fence) return;
      const heading = trimmed.match(/^(#{1,6})\s+(.+)/);
      if (heading) {
        const level = heading[1].length;
        section = heading[2];
        if (excludedLevel && level <= excludedLevel) excludedLevel = 0;
        if (!excludedLevel && /\b(?:examples?|tutorial|templates?|rubric|scoring|score history|round-specific|how agents use|configuration|quick start|commands|table of contents|ecosystem|the three (?:dimensions|parts)|design principles|tools)\b/i.test(heading[2])) excludedLevel = level;
        return;
      }
      if (excludedLevel || !trimmed || /^\||^>|^<|^\s*\[!/.test(trimmed)) return;
      const text = trimmed.replace(/^[-*+]\s+|^\d+\.\s+/, '').replace(/[*_]/g, '');
      if (/\b(?:for example|e\.g\.|placeholder|tbd|todo|insert here|investors (?:expect|want|look for)|checks? (?:for|whether)|sample data)\b/i.test(text)) return;
      rows.push({ file, line: i + 1, text, section });
    });
  }
  return rows;
}

function isUnrealized(text) {
  return /\b(?:no|not|never|zero|without|lack(?:s|ing)?|unproven|unknown|hypothetical|lost|losing|declined|decline|decreased|target(?:ing)?|goal|projected|forecast|planned|aim(?:s|ing)? to|hope to|will|could|would|expect(?:ed)? to)\b/i.test(text);
}

/**
 * Every line of a document a reader sees: no fenced code, no HTML comments.
 * Unlike claimLines this keeps HTML, tables and badge rows, because that is
 * where READMEs put their links. Use it for links and headings, not for claims.
 */
function visibleLines(ctx, name = 'README.md') {
  const file = ctx.findFile ? ctx.findFile(name) : name;
  const content = file ? ctx.readFile(file) : null;
  if (!content) return [];
  const rows = [];
  let fence = null;
  let comment = false;
  content.split(/\r?\n/).forEach((raw, i) => {
    // Keep only what stands outside HTML comments, which may span lines.
    let text = '';
    let at = 0;
    while (at < raw.length) {
      const edge = raw.indexOf(comment ? '-->' : '<!--', at);
      if (!comment) text += raw.slice(at, edge < 0 ? raw.length : edge);
      if (edge < 0) break;
      at = edge + (comment ? 3 : 4);
      comment = !comment;
    }
    const marker = text.trim().match(/^(`{3,}|~{3,})/);
    if (marker) {
      if (!fence) fence = marker[1][0];
      else if (marker[1][0] === fence) fence = null;
      rows.push({ file, line: i + 1, text: '', fenced: true });
      return;
    }
    rows.push({ file, line: i + 1, text: text.trim(), fenced: Boolean(fence) });
  });
  return rows;
}

const URL_PATTERN = /https?:\/\/[^\s)<>"'\]`]+/g;

/** Links in the README as { url, host, file, line, text }. */
function readmeLinks(ctx) {
  return visibleLines(ctx)
    .filter((row) => !row.fenced)
    .flatMap((row) =>
      (row.text.match(URL_PATTERN) || []).flatMap((url) => {
        try {
          const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
          return [{ url, host, file: row.file, line: row.line, text: row.text }];
        } catch {
          return [];
        }
      }),
    );
}

// Hosts that carry badges, packages, code, docs of other people's tools, or
// social profiles. A link to one of these is not a link to the product.
const THIRD_PARTY =
  /(?:^|\.)(?:github\.com|githubusercontent\.com|githubassets\.com|github\.blog|gitlab\.com|npmjs\.(?:com|org)|nodejs\.org|shields\.io|pypi\.org|pepy\.tech|pepy\.io|fury\.io|codecov\.io|coveralls\.io|travis-ci\.(?:org|com)|circleci\.com|appveyor\.com|goreportcard\.com|docker\.(?:com|io)|godoc\.org|go\.dev|golang\.org|crates\.io|docs\.rs|rust-lang\.org|python\.org|opensource\.org|gnu\.org|apache\.org|contrib\.rocks|star-history\.com|badgen\.net|coreinfrastructure\.org|bestpractices\.dev|securityscorecards\.dev|discord\.(?:gg|com)|discordapp\.com|slack\.com|twitter\.com|x\.com|youtube\.com|youtu\.be|linkedin\.com|reddit\.com|facebook\.com|instagram\.com|t\.me|wikipedia\.org|contributor-covenant\.org|gitter\.im|patreon\.com|ko-fi\.com|buymeacoffee\.com|paypal\.(?:com|me)|opencollective\.com|producthunt\.com|trendshift\.io|medium\.com|dev\.to|sonarcloud\.io|snyk\.io|codspeed\.io|codacy\.com|codeclimate\.com|fossa\.(?:com|io)|deepsource\.(?:com|io)|deepwiki\.com|zenodo\.org|doi\.org|conventionalcommits\.org|keepachangelog\.com|semver\.org|visualstudio\.com|vsmarketplacebadges\.dev|google\.com|apple\.com|microsoft\.com|amazonaws\.com|amazon\.com|cloudinary\.com|imgur\.com|arxiv\.org|huggingface\.co|modelcontextprotocol\.io|json-schema\.org|w3\.org|mozilla\.org|stackoverflow\.com|tailwindcss\.com|reactjs\.org|react\.dev|nextjs\.org|vuejs\.org|typescriptlang\.org|postgresql\.org|kubernetes\.io|helm\.sh|yarnpkg\.com|pnpm\.io|brew\.sh|openai\.com|anthropic\.com|claude\.(?:com|ai)|example\.(?:com|org)|localhost)$/;

module.exports = { claimLines, isUnrealized, visibleLines, readmeLinks, THIRD_PARTY };
