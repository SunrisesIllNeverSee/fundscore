'use strict';

const { visibleLines, readmeLinks, THIRD_PARTY } = require('./evidence');
const { runChecks, proven, shown, said, missing, partly, at } = require('./checks');
const { history } = require('./git');
const { allFiles, githubSlug, packages } = require('./identity');
const { readWriting } = require('./writing');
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
const DOC_PAGES = 3;
const VERSIONS = 3;

const isTest = (ctx, f) => TEST_PATH.test(f) && !NOT_CODE.test(f) && TEST_CONTENT.test(ctx.readFile(f) || '');

const RUN_COMMAND =
  /\b(?:npm (?:i|install|create|init)|npx|pnpm (?:add|i|install|dlx)|yarn (?:add|install|create|global)|bunx?|deno (?:run|install)|pipx? install|pip3 install|uvx?|poetry (?:add|install)|conda install|docker(?:-compose| compose)?|helm (?:install|repo)|kubectl apply|brew install|cargo (?:install|add|run)|go (?:get|install|run)|curl|wget|git clone|composer require|gem install|bundle|dotnet (?:add|tool|run)|mix|make|apt(?:-get)? install|code --install-extension)\b/i;

const document = (ctx, names, absent, accept) => {
  const { found, thin } = findDocument(ctx, names, accept);
  return found ? proven(found, `Found ${found}.`) : missing(thin ? thinReason(thin) : absent);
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

/** Passing mention of a thing, outside code and tables: enough for "said", never more. */
const mention = (ctx, pattern) => visibleLines(ctx).find((r) => !r.fenced && !r.text.startsWith('|') && pattern.test(prose(r.text)));
const page = (row, expect = 'page') => ({ ...at(row), probes: [{ type: 'page', url: row.url, expect }] });
const firstUrl = (text) => (text.match(/https?:\/\/[^\s)<>"'\]`]+/) || [])[0];

const DEFAULT_CHECKS = [
  {
    id: 'readme-exists',
    label: 'README exists',
    weight: 2,
    required: true,
    proof: 'Add a README.',
    check(ctx) {
      const found = ctx.findFile('README.md');
      return found ? proven(found, 'README is present.') : missing('No README found.');
    },
  },
  {
    id: 'readme-oneliner',
    label: 'README says what it is in its first lines',
    weight: 2,
    proof: 'Open the README with one plain sentence: what it is and who it is for.',
    check(ctx) {
      // The first 40 lines: past a logo and a badge row, before the details.
      const row = visibleLines(ctx)
        .filter((r) => !r.fenced && r.line <= 40 && !/^(?:#{2,}|[-*+]\s|\d+\.\s|\|)/.test(r.text))
        .find((r) => (prose(r.text).match(/[\p{L}][\p{L}'’-]*/gu) || []).length >= 6);
      return row
        ? proven(row.file, 'The opening describes the project.', at(row))
        : missing('The first lines never say in a sentence what this is and who it is for.');
    },
  },
  {
    id: 'readme-start',
    label: 'README shows how to get started',
    weight: 3,
    proof: 'Add a getting-started section with a command people can copy.',
    check(ctx) {
      const rows = visibleLines(ctx);
      const heading = rows.find(
        (r) =>
          !r.fenced &&
          /^(?:#{1,6}\s|<h[1-6])/i.test(r.text) &&
          /install|get(?:ting)? started|quick ?start|set ?up|usage|how to (?:run|use)|run(?:ning)? |deploy/i.test(r.text),
      );
      const command = rows.find((r) => RUN_COMMAND.test(r.text) && (r.fenced || /`/.test(r.text)));
      if (heading && command) return proven(command.file, 'A getting-started section with a command to run.', at(command));
      return heading
        ? said(heading.file, 'There is a getting-started section, but no command to copy.', at(heading))
        : missing('No getting-started section: a visitor cannot try it.');
    },
  },
  {
    id: 'readme-writing',
    label: 'README is easy to read and specific',
    weight: 1,
    proof: 'Short sentences, sections, lists, and real numbers about what it does.',
    check(ctx) {
      const { words, tests } = readWriting(ctx);
      if (!words) return missing('No README text to read.');
      const failed = tests.filter((t) => !t.ok).map((t) => t.name);
      // Below 50 words there is nothing to judge, however tidy it looks.
      const share = words < 50 ? 0 : 1 - failed.length / tests.length;
      return partly(share, 'README.md', failed.length ? `Missing: ${failed.join(', ')}.` : 'Sections, lists, short sentences and numbers.');
    },
  },
  {
    id: 'readme-demo',
    label: 'README shows the product (screenshot, video or demo)',
    weight: 2,
    proof: 'Put a screenshot or recording in the repo and show it in the README, or link a demo that opens.',
    check(ctx) {
      const rows = visibleLines(ctx).filter((r) => !r.fenced);
      let linked = null;
      let broken = null;
      for (const row of rows) {
        const demo = row.text.match(/https?:\/\/(?:demo|play|playground|try|live)\.[\w-]+\.[^\s)<>"'\]]+|https?:\/\/[^\s)<>"'\]]*(?:youtube\.com\/watch|youtu\.be\/|loom\.com\/share|vimeo\.com\/\d)[^\s)<>"'\]]*/i) || row.text.match(/\bdemo\b[^)]*\]\((https?:[^)\s]+)/i);
        if (demo) linked = linked || { ...row, url: demo[1] || demo[0], kind: 'Demo or video linked' };
        const images = [
          ...row.text.matchAll(/!\[([^\]]*)\]\(([^)\s]+)/g),
          ...row.text.matchAll(/<(?:img|video|source)\b[^>]*?(?:alt=["']([^"']*)["'][^>]*?)?\bsrc(?:set)?=["']([^"']+)["']/gi),
        ];
        for (const [, alt, src] of images) {
          const text = `${alt || ''} ${src}`;
          if (/shields\.io|badge|badgen|codecov|circleci|travis|contrib\.rocks|star-history|api\.producthunt|trendshift|\bactions\/workflows\b/i.test(text)) continue;
          if (/logo|icon|avatar|sponsor|favicon|wordmark|buymeacoffee|flag/i.test(text)) continue;
          if (!/^(?:https?:)?\/\//i.test(src)) {
            const file = ctx.findFile(src.replace(/[?#].*$/, '').replace(/^\.?\//, ''));
            if (file) return proven(file, 'A picture of the product is in the repo; what it shows is not judged.', at(row));
            broken = broken || row;
            continue;
          }
          linked = linked || { ...row, url: src.replace(/^\/\//, 'https://'), kind: 'Picture linked' };
        }
      }
      if (linked) return shown(linked.file, `${linked.kind}; not opened.`, page(linked));
      if (broken) return said(broken.file, 'The README shows a picture that is not in the repo.', at(broken));
      const word = mention(ctx, /\b(?:screenshots?|demo|video|recording)\b/i);
      return word
        ? said(word.file, 'A demo or screenshot is mentioned, but there is none to look at.', at(word))
        : missing('No screenshot, video or demo link. A logo or badge does not count.');
    },
  },
  {
    id: 'deployed-url',
    label: 'Links to its own live site or app',
    weight: 4,
    proof: 'Link your live site or app, and make sure it opens and names this project.',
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
        return shown(best[0].file, `Links to its own site (${best[0].host}) ${best.length} times; not opened.`, page(best[0], 'own'));
      if (explicit) return shown(explicit.file, 'Link to a live site or app; not opened.', page(explicit, 'own'));
      const word = mention(ctx, /\b(?:live (?:site|app|version)|deployed (?:at|to|on)|in production|our website)\b/i);
      return word
        ? said(word.file, 'Says it is live, with no link to it.', at(word))
        : missing('No link to a live site or app of its own.');
    },
  },
  {
    id: 'documentation',
    label: 'Documentation beyond the README',
    weight: 4,
    proof: `Write ${DOC_PAGES} real pages in docs/, or link a documentation site that opens.`,
    check(ctx) {
      const pages = allFiles(ctx).filter(
        (f) => /^(?:docs?|documentation|website|www|apps[\\/](?:docs|www|web|website))[\\/].*\.(?:mdx?|rst|adoc)$/i.test(f) && isSubstantive(ctx.readFile(f)),
      );
      if (pages.length >= DOC_PAGES) return proven(pages.slice(0, 5), `${pages.length} documentation pages in the repo.`);
      const link = readmeLinks(ctx).find(
        (l) =>
          (/^docs?\./.test(l.host) || /\/(?:docs?|documentation|guide)(?:[/#?]|$)/i.test(l.url) || /readthedocs|gitbook/.test(l.host)) &&
          (!THIRD_PARTY.test(l.host) || /readthedocs|gitbook/.test(l.host)),
      );
      if (link) return shown(link.file, 'Documentation site linked; not opened.', page(link, 'own'));
      return partly(pages.length / DOC_PAGES, pages, `${pages.length} documentation page(s) in docs/, and no documentation site.`);
    },
  },
  {
    id: 'license',
    label: 'License stated',
    weight: 2,
    proof: 'Add a LICENSE file with the full text.',
    check(ctx) {
      const license = readLicense(ctx);
      if (license && (LICENSE_TEXT.test(license.text) || isSubstantive(license.text)))
        return proven(license.file, `${license.file} found.`);
      const readme = ctx.readFile('README.md') || '';
      if (LICENSE_TEXT.test(readme)) return said('README.md', 'The README names a license, but there is no license file.');
      return missing(license ? `${license.file} exists but names no license.` : 'No license file or licensing mention found.');
    },
  },
  {
    id: 'open-license',
    label: 'Open-source license (grants require one)',
    weight: 1,
    proof: 'Grants only: add the file of a recognized open-source license.',
    check(ctx) {
      const license = readLicense(ctx);
      if (license) {
        const text = license.text.slice(0, 4000);
        return OPEN_LICENSE.test(text) && !RESTRICTED_LICENSE.test(text)
          ? proven(license.file, 'Recognized open-source license.')
          : missing('The license file is not a recognized open-source license.');
      }
      const named = ((ctx.readFile('README.md') || '').match(/licen[sc]e[\s\S]{0,300}/gi) || []).join(' ');
      return OPEN_LICENSE.test(named)
        ? said('README.md', 'The README names an open license, but there is no license file.')
        : missing('No recognized open-source license.');
    },
  },
  {
    id: 'tests',
    label: 'Has tests',
    weight: 3,
    proof: 'Add a test file with a real test in it.',
    check(ctx) {
      const file = allFiles(ctx).find((f) => isTest(ctx, f));
      return file ? proven(file, 'Test files with tests in them.') : missing('No test file with a test in it.');
    },
  },
  {
    id: 'test-suite',
    label: `A real test suite (${TEST_SUITE_FILES}+ test files)`,
    weight: 4,
    proof: `Test more of the product: ${TEST_SUITE_FILES} files with tests in them earn everything.`,
    check(ctx) {
      const found = [];
      for (const f of allFiles(ctx)) {
        if (isTest(ctx, f)) found.push(f);
        if (found.length >= TEST_SUITE_FILES) return proven(found.slice(0, 3), `${TEST_SUITE_FILES} or more test files.`);
      }
      return partly(found.length / TEST_SUITE_FILES, found.slice(0, 3), `${found.length} test file(s); companies that raised usually have ${TEST_SUITE_FILES} or more.`);
    },
  },
  {
    id: 'ci',
    label: 'Checks run automatically (CI)',
    weight: 2,
    proof: 'Keep the latest run on the main branch green. --verify can read public GitHub Actions results only.',
    check(ctx) {
      const file = allFiles(ctx).find(
        (f) => /^\.github[\\/]workflows[\\/].*\.ya?ml$/.test(f) && /^\s*(?:-\s*)?(?:run|uses):/m.test(ctx.readFile(f) || ''),
      );
      const slug = file && githubSlug(ctx);
      if (file) return shown(file, 'CI workflow found; whether it passes was not checked.', slug ? { probes: [{ type: 'ci', slug }] } : {});
      for (const name of ['.gitlab-ci.yml', '.travis.yml', '.circleci/config.yml', 'azure-pipelines.yml', 'Jenkinsfile', '.buildkite/pipeline.yml']) {
        const other = ctx.findFile(name);
        if (other && isSubstantive(ctx.readFile(other), 5)) return shown(other, 'CI configuration found; whether it passes was not checked.');
      }
      return missing('No CI workflow that runs anything.');
    },
  },
  {
    id: 'security',
    label: 'Security policy or dependency scanning',
    weight: 3,
    proof: 'Add a SECURITY.md that says where to report a problem, or turn on dependency scanning.',
    check(ctx) {
      // A one-line policy is enough if it says where to report.
      const { found, thin } = findDocument(ctx, ['SECURITY.md', '.github/SECURITY.md', 'docs/SECURITY.md'], (text) =>
        /[^\s@]+@[^\s@]+\.\w+|https?:\/\/\S+/.test(text),
      );
      if (found) return proven(found, `${found} found.`);
      const scan = ctx.files.find((f) => /dependabot\.ya?ml|\.snyk|\.whitesource|renovate\.json/.test(f) && /\w/.test(ctx.readFile(f) || ''));
      if (scan) return proven(scan, 'Dependency scanning config detected.');
      return missing(thin ? thinReason(thin) : 'No SECURITY.md or dependency scanning config found.');
    },
  },
  {
    id: 'releases',
    label: `Ships versions (${VERSIONS}+ version tags)`,
    weight: 2,
    proof: `Tag your releases in git (${VERSIONS} or more), or publish them where --verify can see them.`,
    check(ctx) {
      const h = history(ctx);
      const tags = h.available ? h.versionTags : [];
      if (tags.length >= VERSIONS) return proven(tags.slice(-3), `${tags.length} version tags in git.`);
      const { found, thin } = findDocument(ctx, ['CHANGELOG.md', 'CHANGELOG', 'CHANGES.md', 'HISTORY.md', 'RELEASES.md', 'docs/CHANGELOG.md']);
      const slug = githubSlug(ctx);
      const probes = [...packages(ctx).slice(0, 1).map((p) => ({ type: 'versions', ...p, slug })), ...(slug ? [{ type: 'releases', slug }] : [])];
      if (found) return shown(found, `${found} lists versions; ${tags.length} version tag(s) in git to back it up.`, { probes });
      return partly(tags.length / VERSIONS, tags, thin ? thinReason(thin) : `No changelog and ${tags.length} version tag(s).`, { probes });
    },
  },
  {
    id: 'roadmap',
    label: 'Says where it is going (roadmap)',
    weight: 2,
    proof: 'Write down what comes next, in ROADMAP.md or a README section.',
    check(ctx) {
      const { found, thin } = findDocument(ctx, ['ROADMAP.md', 'docs/ROADMAP.md', 'FUNDING.md', 'docs/FUNDING.md']);
      if (found) return proven(found, `Found ${found}.`);
      for (const name of ['PLAN.md', 'docs/PLAN.md']) {
        const plan = ctx.findFile(name);
        if (plan && /^#{1,6}\s+(?:phase|milestone|roadmap)\b/im.test(ctx.readFile(plan) || '')) return proven(plan, 'Plan with phase or milestone headings found.');
      }
      const readme = ctx.readFile('README.md') || '';
      if (hasSection(readme, /roadmap|what.?s next|coming soon|upcoming|milestones/i)) return proven('README.md', 'README has a roadmap section.');
      const link = visibleLines(ctx).find((r) => !r.fenced && /\[[^\]]*roadmap[^\]]*\]\([^)]+\)|\]\([^)]*(?:roadmap|\/projects\/\d+|\/milestones)[^)]*\)|href=["'][^"']*roadmap/i.test(r.text));
      if (link) {
        const url = (link.text.match(/https?:\/\/[^\s)<>"'\]`]*(?:roadmap|\/projects\/\d+|\/milestones)[^\s)<>"'\]`]*/i) || [])[0] || firstUrl(link.text);
        return shown(link.file, 'Roadmap linked; not opened.', url ? page({ ...link, url }) : at(link));
      }
      const word = mention(ctx, /\broadmap\b|\bcoming soon\b/i);
      return word
        ? said(word.file, 'A roadmap is mentioned, but there is none to read.', at(word))
        : missing(thin ? thinReason(thin) : 'No roadmap file, README section or link.');
    },
  },
  {
    id: 'architecture',
    label: 'Technical design written down',
    weight: 1,
    proof: 'Describe how the parts fit together, in docs/ARCHITECTURE.md.',
    check(ctx) {
      const result = document(
        ctx,
        ['ARCHITECTURE.md', 'docs/ARCHITECTURE.md', 'DESIGN.md', 'docs/DESIGN.md', 'docs/architecture'],
        'No architecture or design documentation found.',
      );
      if (result.level === 'proven') return result;
      const pages = allFiles(ctx).filter(
        (f) => /^docs[\\/].*(?:architecture|technical[-_ ]design|system[-_ ]design|adr)[^\\/]*\.(?:mdx?|rst|txt)$/i.test(f) && !/protocol|runbook|template|example/i.test(f) && isSubstantive(ctx.readFile(f)),
      );
      if (pages.length) return proven(pages.slice(0, 5), 'Named architecture or design documents found.');
      return hasSection(ctx.readFile('README.md') || '', /architecture|how it works|under the hood|design/i)
        ? partly(0.5, 'README.md', 'The README has a section on how it works; no separate design document.')
        : result;
    },
  },
];

function runRubric(ctx, overrides = {}) {
  return runChecks(DEFAULT_CHECKS, ctx, (overrides && overrides.weights) || {}, (overrides && overrides.required) || {});
}

module.exports = { runRubric, DEFAULT_CHECKS };
