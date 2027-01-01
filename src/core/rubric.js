'use strict';

const { visibleLines, readmeLinks, THIRD_PARTY } = require('./evidence');
const { runChecks, pass, fail, fromRow } = require('./checks');
const { history } = require('./git');
const { listFiles } = require('./loader');
const { findDocument, thinReason, hasSection, isSubstantive } = require('./substance');

/**
 * Product and trust: what someone finds when they open the repo.
 * Where each weight comes from: docs/TUNING.md.
 */

const LICENSE_TEXT =
  /\b(?:MIT|Apache|BSD|[AL]?GPL|MPL|ISC|BSL|EUPL|Unlicense|CC0|CC[- ]BY|Creative Commons|Business Source|Elastic License|PolyForm|Functional Source)\b|all\s+rights\s+reserved|proprietary|copyright\s+(?:\(c\)|©|\d{4})/i;
const OPEN_LICENSE =
  /\bMIT\b|Permission is hereby granted, free of charge|Apache License|\b(?:GNU )?(?:Affero |Lesser )?General Public License|\b[AL]?GPL(?:v?\d|\b)|\bBSD\b|Redistribution and use in source and binary forms|Mozilla Public License|\bMPL\b|\bISC\b|\bEUPL\b|European Union Public Licen[cs]e|\bUnlicense\b|free and unencumbered software/i;
const RESTRICTED_LICENSE =
  /Business Source License|Elastic License|Server Side Public License|Sustainable Use License|Commons Clause|PolyForm|Functional Source License|Fair Source/i;

// A test file has to contain a test, not just be named like one.
const TEST_CONTENT =
  /\b(?:describe|it|test|expect|assert\w*|should)\b\s*[.(!]|\bassert\b|\bdef\s+test|\bclass\s+Test|\bfunc\s+Test|#\[(?:\w+::)?test|@Test\b/;
const TEST_PATH =
  /(?:^|[\\/])(?:tests?|__tests__|spec|e2e|cypress)[\\/].*\.\w+$|[._-](?:test|spec)\.\w+$|(?:^|[\\/])test_[^\\/]*\.py$|_(?:test|spec)\.\w+$|(?:^|[\\/])\w+Tests?\.(?:java|kt|cs|swift|php|scala)$/i;
const NOT_CODE = /\.(?:mdx?|txt|rst|json|ya?ml|toml|snap|lock|csv|xml|html|svg|png)$/i;
const TEST_SUITE_FILES = 10;

const isTest = (ctx, f) => TEST_PATH.test(f) && !NOT_CODE.test(f) && TEST_CONTENT.test(ctx.readFile(f) || '');

const RUN_COMMAND =
  /\b(?:npm (?:i|install|create|init)|npx|pnpm (?:add|i|install|dlx)|yarn (?:add|install|create|global)|bunx?|deno (?:run|install)|pipx? install|pip3 install|uvx?|poetry (?:add|install)|conda install|docker(?:-compose| compose)?|helm (?:install|repo)|kubectl apply|brew install|cargo (?:install|add|run)|go (?:get|install|run)|curl|wget|git clone|composer require|gem install|bundle|dotnet (?:add|tool|run)|mix|make|apt(?:-get)? install|code --install-extension)\b/i;

/** Deep listing for things that sit far down the tree, read on first use. */
function allFiles(ctx) {
  if (!ctx.allFiles) {
    const deep = ctx.repoRoot ? listFiles(ctx.repoRoot, 12) : [];
    ctx.allFiles = deep.length ? deep : ctx.files || [];
  }
  return ctx.allFiles;
}

const document = (ctx, names, missing, accept) => {
  const { found, thin } = findDocument(ctx, names, accept);
  return found ? pass(found, `Found ${found}.`) : fail(thin ? thinReason(thin) : missing);
};

const prose = (text) =>
  text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[*_`>|#]/g, ' ');

const registrable = (host) => host.split('.').slice(-2).join('.');
const HOSTED_APP = /\.(?:vercel\.app|netlify\.app|fly\.dev|herokuapp\.com|onrender\.com|pages\.dev|web\.app|railway\.app|streamlit\.app|github\.io)$/;

function readLicense(ctx) {
  for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENCE', 'COPYING', 'LICENSE-MIT', 'LICENSE-APACHE', 'COPYING.md']) {
    const file = ctx.findFile(name);
    if (file) return { file, text: ctx.readFile(file) || '' };
  }
  return null;
}

const DEFAULT_CHECKS = [
  {
    id: 'readme-exists',
    label: 'README exists',
    weight: 2,
    required: true,
    check(ctx) {
      const found = ctx.findFile('README.md');
      return found ? pass(found, 'README is present.') : fail('No README found.');
    },
  },
  {
    id: 'readme-oneliner',
    label: 'README says what it is in its first lines',
    weight: 2,
    check(ctx) {
      // The first 40 lines: past a logo and a badge row, before the details.
      const row = visibleLines(ctx)
        .filter((r) => !r.fenced && r.line <= 40 && !/^(?:#{2,}|[-*+]\s|\d+\.\s|\|)/.test(r.text))
        .find((r) => (prose(r.text).match(/[\p{L}][\p{L}'’-]*/gu) || []).length >= 6);
      return row
        ? fromRow(row, 'The opening describes the project.')
        : fail('The first lines never say in a sentence what this is and who it is for.');
    },
  },
  {
    id: 'readme-start',
    label: 'README shows how to get started',
    weight: 3,
    check(ctx) {
      const rows = visibleLines(ctx);
      const heading = rows.find(
        (r) =>
          !r.fenced &&
          /^(?:#{1,6}\s|<h[1-6])/i.test(r.text) &&
          /install|get(?:ting)? started|quick ?start|set ?up|usage|how to (?:run|use)|run(?:ning)? |deploy/i.test(r.text),
      );
      const command = rows.find((r) => RUN_COMMAND.test(r.text) && (r.fenced || /`/.test(r.text)));
      if (heading && command) return fromRow(command, 'A getting-started section with a command to run.');
      return fail(
        heading
          ? 'There is a getting-started section, but no command to copy.'
          : 'No getting-started section: a visitor cannot try it.',
      );
    },
  },
  {
    id: 'readme-demo',
    label: 'README shows the product (screenshot, video or demo)',
    weight: 2,
    check(ctx) {
      const rows = visibleLines(ctx).filter((r) => !r.fenced);
      for (const row of rows) {
        if (/https?:\/\/(?:demo|play|playground|try|live)\.[\w-]+\.|\bdemo\b[^)]*\]\(https?:|youtube\.com\/watch|youtu\.be\/|loom\.com\/share|vimeo\.com\/\d/i.test(row.text))
          return fromRow(row, 'Demo or video linked; not opened.');
        const images = [
          ...row.text.matchAll(/!\[([^\]]*)\]\(([^)\s]+)/g),
          ...row.text.matchAll(/<(?:img|video|source)\b[^>]*?(?:alt=["']([^"']*)["'][^>]*?)?\bsrc(?:set)?=["']([^"']+)["']/gi),
        ];
        for (const [, alt, src] of images) {
          const text = `${alt || ''} ${src}`;
          if (/shields\.io|badge|badgen|codecov|circleci|travis|contrib\.rocks|star-history|api\.producthunt|trendshift|\bactions\/workflows\b/i.test(text)) continue;
          if (/logo|icon|avatar|sponsor|favicon|wordmark|buymeacoffee|flag/i.test(text)) continue;
          return fromRow(row, 'Picture of the product; contents not checked.');
        }
      }
      return fail('No screenshot, video or demo link. A logo or badge does not count.');
    },
  },
  {
    id: 'deployed-url',
    label: 'Links to its own live site or app',
    weight: 4,
    check(ctx) {
      const own = {};
      let explicit = null;
      for (const link of readmeLinks(ctx)) {
        const hosted = HOSTED_APP.test(link.host) && !/img|badge/i.test(link.url);
        if (!hosted && THIRD_PARTY.test(link.host)) continue;
        const key = hosted ? link.host : registrable(link.host);
        (own[key] = own[key] || []).push(link);
        if (!explicit && (hosted || /\b(?:live (?:at|demo|site|app)|website|home ?page|try it|sign ?up|deployed (?:at|to)|production)\b/i.test(link.text))) explicit = link;
      }
      const best = Object.values(own).sort((a, b) => b.length - a.length)[0];
      if (best && best.length >= 3)
        return fromRow(best[0], `Links to its own site (${best[0].host}) ${best.length} times; not opened.`);
      if (explicit) return fromRow(explicit, 'Link to a live site or app; not opened.');
      return fail('No link to a live site or app of its own.');
    },
  },
  {
    id: 'documentation',
    label: 'Documentation beyond the README',
    weight: 4,
    check(ctx) {
      const link = readmeLinks(ctx).find(
        (l) =>
          (/^docs?\./.test(l.host) || /\/(?:docs?|documentation|guide)(?:[/#?]|$)/i.test(l.url) || /readthedocs|gitbook/.test(l.host)) &&
          (!THIRD_PARTY.test(l.host) || /readthedocs|gitbook/.test(l.host)),
      );
      if (link) return fromRow(link, 'Documentation site linked; not opened.');
      const pages = allFiles(ctx).filter(
        (f) => /^(?:docs?|documentation|website|www|apps[\\/](?:docs|www|web|website))[\\/].*\.(?:mdx?|rst|adoc)$/i.test(f) && isSubstantive(ctx.readFile(f)),
      );
      return pages.length >= 3
        ? pass(pages.slice(0, 5), `${pages.length} documentation pages in the repo.`)
        : fail('No documentation site and fewer than three written pages in docs/.');
    },
  },
  {
    id: 'license',
    label: 'License stated',
    weight: 2,
    check(ctx) {
      const license = readLicense(ctx);
      if (license && (LICENSE_TEXT.test(license.text) || isSubstantive(license.text)))
        return pass(license.file, `${license.file} found.`);
      const readme = ctx.readFile('README.md') || '';
      if (LICENSE_TEXT.test(readme)) return pass('README.md', 'README names the license.');
      return fail(license ? `${license.file} exists but names no license.` : 'No license file or licensing mention found.');
    },
  },
  {
    id: 'open-license',
    label: 'Open-source license (grants require one)',
    weight: 1,
    check(ctx) {
      const license = readLicense(ctx);
      const text = license ? license.text : ctx.readFile('README.md') || '';
      const open = OPEN_LICENSE.test(license ? text.slice(0, 4000) : (text.match(/licen[sc]e[\s\S]{0,300}/gi) || []).join(' '));
      return open && !RESTRICTED_LICENSE.test(license ? text.slice(0, 4000) : '')
        ? pass(license ? license.file : 'README.md', 'Recognized open-source license.')
        : fail('No recognized open-source license.');
    },
  },
  {
    id: 'tests',
    label: 'Has tests',
    weight: 3,
    check(ctx) {
      const file = allFiles(ctx).find((f) => isTest(ctx, f));
      return file ? pass(file, 'Test files with tests in them.') : fail('No test file with a test in it.');
    },
  },
  {
    id: 'test-suite',
    label: `A real test suite (${TEST_SUITE_FILES}+ test files)`,
    weight: 4,
    check(ctx) {
      const found = [];
      for (const f of allFiles(ctx)) {
        if (isTest(ctx, f)) found.push(f);
        if (found.length >= TEST_SUITE_FILES) return pass(found.slice(0, 3), `${TEST_SUITE_FILES} or more test files.`);
      }
      return fail(`${found.length} test file(s); companies that raised usually have ${TEST_SUITE_FILES} or more.`);
    },
  },
  {
    id: 'ci',
    label: 'Checks run automatically (CI)',
    weight: 2,
    check(ctx) {
      const file = allFiles(ctx).find(
        (f) => /^\.github[\\/]workflows[\\/].*\.ya?ml$/.test(f) && /^\s*(?:-\s*)?(?:run|uses):/m.test(ctx.readFile(f) || ''),
      );
      if (file) return pass(file, 'CI workflow detected.');
      for (const name of ['.gitlab-ci.yml', '.travis.yml', '.circleci/config.yml', 'azure-pipelines.yml', 'Jenkinsfile', '.buildkite/pipeline.yml']) {
        const other = ctx.findFile(name);
        if (other && isSubstantive(ctx.readFile(other), 5)) return pass(other, 'CI configuration detected.');
      }
      return fail('No CI workflow that runs anything.');
    },
  },
  {
    id: 'security',
    label: 'Security policy or dependency scanning',
    weight: 3,
    check(ctx) {
      // A one-line policy is enough if it says where to report.
      const { found, thin } = findDocument(ctx, ['SECURITY.md', '.github/SECURITY.md', 'docs/SECURITY.md'], (text) =>
        /[^\s@]+@[^\s@]+\.\w+|https?:\/\/\S+/.test(text),
      );
      if (found) return pass(found, `${found} found.`);
      const scan = ctx.files.find((f) => /dependabot\.ya?ml|\.snyk|\.whitesource|renovate\.json/.test(f) && /\w/.test(ctx.readFile(f) || ''));
      if (scan) return pass(scan, 'Dependency scanning config detected.');
      return fail(thin ? thinReason(thin) : 'No SECURITY.md or dependency scanning config found.');
    },
  },
  {
    id: 'releases',
    label: 'Ships versions (3+ version tags, or a changelog)',
    weight: 2,
    check(ctx) {
      const { found, thin } = findDocument(ctx, ['CHANGELOG.md', 'CHANGELOG', 'CHANGES.md', 'HISTORY.md', 'RELEASES.md', 'docs/CHANGELOG.md']);
      if (found) return pass(found, `Found ${found}.`);
      const h = history(ctx);
      if (h.available && h.versionTags.length >= 3)
        return pass(h.versionTags.slice(-3), `${h.versionTags.length} version tags; release notes not checked.`);
      return fail(thin ? thinReason(thin) : 'No changelog and fewer than three version tags.');
    },
  },
  {
    id: 'roadmap',
    label: 'Says where it is going (roadmap)',
    weight: 2,
    check(ctx) {
      const { found, thin } = findDocument(ctx, ['ROADMAP.md', 'docs/ROADMAP.md', 'FUNDING.md', 'docs/FUNDING.md']);
      if (found) return pass(found, `Found ${found}.`);
      for (const name of ['PLAN.md', 'docs/PLAN.md']) {
        const plan = ctx.findFile(name);
        if (plan && /^#{1,6}\s+(?:phase|milestone|roadmap)\b/im.test(ctx.readFile(plan) || '')) return pass(plan, 'Plan with phase or milestone headings found.');
      }
      const readme = ctx.readFile('README.md') || '';
      if (hasSection(readme, /roadmap|what.?s next|coming soon|upcoming|milestones/i)) return pass('README.md', 'README has a roadmap section.');
      const link = visibleLines(ctx).find((r) => !r.fenced && /\[[^\]]*roadmap[^\]]*\]\([^)]+\)|\]\([^)]*(?:roadmap|\/projects\/\d+|\/milestones)[^)]*\)|href=["'][^"']*roadmap/i.test(r.text));
      if (link) return fromRow(link, 'Roadmap linked; not opened.');
      return fail(thin ? thinReason(thin) : 'No roadmap file, README section or link.');
    },
  },
  {
    id: 'architecture',
    label: 'Technical design written down',
    weight: 1,
    check(ctx) {
      const result = document(
        ctx,
        ['ARCHITECTURE.md', 'docs/ARCHITECTURE.md', 'DESIGN.md', 'docs/DESIGN.md', 'docs/architecture'],
        'No architecture or design documentation found.',
      );
      if (result.pass) return result;
      const pages = allFiles(ctx).filter(
        (f) => /^docs[\\/].*(?:architecture|technical[-_ ]design|system[-_ ]design|adr)[^\\/]*\.(?:mdx?|rst|txt)$/i.test(f) && !/protocol|runbook|template|example/i.test(f) && isSubstantive(ctx.readFile(f)),
      );
      return pages.length ? pass(pages.slice(0, 5), 'Named architecture or design documents found.') : result;
    },
  },
];

function runRubric(ctx, overrides = {}) {
  return runChecks(DEFAULT_CHECKS, ctx, (overrides && overrides.weights) || {}, (overrides && overrides.required) || {});
}

module.exports = { runRubric, DEFAULT_CHECKS };
