'use strict';

const path = require('path');
const os = require('os');
const fs = require('fs');

const { score } = require('../src/core/index');
const { inferLens } = require('../src/core/lens');
const { runRubric } = require('../src/core/rubric');
const { computeBusiness } = require('../src/core/business');
const { buildLensReport } = require('../src/core/lens-report');
const {
  scoreReadability,
  scoreSpecificity,
  scoreStructure,
  scoreConsistency,
} = require('../src/core/quality');
const { toMarkdown, toSummary } = require('../src/core/format');
const { getFixPlan } = require('../src/core/templates');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Short but real documents: enough written text to count as evidence.
const DOCS = {
  funding:
    '# Funding\nWe are raising a $1.5M seed round to hire two engineers and run twelve months of paid customer pilots.',
  roadmap:
    '# Roadmap\nNow: launch the hosted beta to ten design partners. Next: reach 1000 users and ship billing integrations.',
  risks:
    '# Risks\nLarger competitors could bundle this for free. Mitigation: focus on accountants, who need audit trails those tools lack.',
  comps:
    '# Comps\nCompetitor X raised $5M and serves enterprises. Competitor Y is cheaper but has no approval flow for small teams.',
  contributing:
    '# Contributing\nFork the repo, create a branch, run the test suite, and open a pull request describing what changed and why.',
  changelog:
    '# Changelog\n## [0.1.0]\n- Initial release with invoice import, scheduled reminders, a command line interface, and CSV export for accountants.',
  architecture:
    '# Architecture\nA Node.js CLI parses invoices into a local SQLite store; a worker sends reminders and retries failed deliveries.',
};

function makeTempRepo(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fundscore-test-'));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
  }
  return dir;
}

function cleanupDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// lens.js
// ---------------------------------------------------------------------------
describe('inferLens', () => {
  test('detects pre-seed from text', () => {
    const lens = inferLens(['We are raising a pre-seed round of $250k']);
    expect(lens.round).toBe('pre-seed');
    expect(lens.checkSize).toBe('unknown'); // round amount is not a check size
  });

  test('does not infer a round from a SAFE instrument', () => {
    const lens = inferLens(['Offering a SAFE note to investors']);
    expect(lens.round).toBe('unknown');
  });

  test('detects solo founder', () => {
    const lens = inferLens(['I am a solo founder building this']);
    expect(lens.teamMode).toBe('solo');
  });

  test('detects NAICS code', () => {
    const lens = inferLens(['NAICS: 511210 Software publishers']);
    expect(lens.naics).toBe('511210');
  });

  test('applies overrides', () => {
    const lens = inferLens(['some text'], {
      lens: { round: 'series-a', naics: '999999' },
    });
    expect(lens.round).toBe('series-a');
    expect(lens.naics).toBe('999999');
    expect(lens.confidence.round).toBe('override');
  });

  test('returns unknown for empty input', () => {
    const lens = inferLens([]);
    expect(lens.round).toBe('unknown');
    expect(lens.teamMode).toBe('unknown');
    expect(lens.naics).toBe('unknown');
  });
});

// ---------------------------------------------------------------------------
// quality.js (0-100 scale)
// ---------------------------------------------------------------------------
describe('scoreReadability', () => {
  test('returns low score for very short text', () => {
    expect(scoreReadability('Hi')).toBeLessThan(50);
  });

  test('returns high score for normal prose', () => {
    const text =
      'This tool helps founders score their funding readiness. It checks your repo for key investor artifacts. You can run it locally or in CI.';
    expect(scoreReadability(text)).toBeGreaterThanOrEqual(60);
  });
});

describe('scoreSpecificity', () => {
  test('returns 0 for empty text', () => {
    expect(scoreSpecificity('')).toBe(0);
  });

  test('increases with more concrete numbers', () => {
    const low = 'We have some users and revenue.';
    const high =
      'We have 500 users, $12k MRR, 3 enterprise clients, and 85% retention.';
    expect(scoreSpecificity(high)).toBeGreaterThan(scoreSpecificity(low));
  });
});

describe('scoreStructure', () => {
  test('returns low score for plain prose', () => {
    expect(scoreStructure('Just a paragraph.')).toBeLessThan(50);
  });

  test('returns higher score for well-structured markdown', () => {
    const md =
      '# Title\n## Section\n### Sub\n- item 1\n- item 2\n- item 3\n- item 4\n```js\ncode\n```';
    expect(scoreStructure(md)).toBeGreaterThanOrEqual(50);
  });
});

describe('scoreConsistency', () => {
  test('returns 100 for consistent text', () => {
    expect(scoreConsistency('We have 100 users on the platform.')).toBe(100);
  });

  test('deducts for contradicting numbers', () => {
    const bad =
      'We have 100 users on the platform. Currently 500 users are active.';
    expect(scoreConsistency(bad)).toBeLessThan(100);
  });
});

// ---------------------------------------------------------------------------
// rubric.js (0-100 scale)
// ---------------------------------------------------------------------------
describe('runRubric', () => {
  let dir;
  afterEach(() => {
    if (dir) {
      cleanupDir(dir);
      dir = null;
    }
  });

  test('readme-exists check passes when README.md is present', () => {
    dir = makeTempRepo({ 'README.md': '# My App\nA great tool.\n' });
    const { findFile, readFile } = require('../src/core/loader');
    const ctx = {
      repoRoot: dir,
      files: ['README.md'],
      readFile: (f) => readFile(dir, f),
      findFile: (f) => findFile(dir, f),
    };
    const { checks } = runRubric(ctx);
    const readmeCheck = checks.find((c) => c.id === 'readme-exists');
    expect(readmeCheck.pass).toBe(true);
  });

  test('readme-exists check fails when no README', () => {
    dir = makeTempRepo({ LICENSE: 'MIT' });
    const { findFile, readFile } = require('../src/core/loader');
    const ctx = {
      repoRoot: dir,
      files: ['LICENSE'],
      readFile: (f) => readFile(dir, f),
      findFile: (f) => findFile(dir, f),
    };
    const { checks } = runRubric(ctx);
    const readmeCheck = checks.find((c) => c.id === 'readme-exists');
    expect(readmeCheck.pass).toBe(false);
  });

  test('license check passes when LICENSE file exists', () => {
    dir = makeTempRepo({ LICENSE: 'MIT License', 'README.md': '# x' });
    const { findFile, readFile } = require('../src/core/loader');
    const ctx = {
      repoRoot: dir,
      files: ['LICENSE', 'README.md'],
      readFile: (f) => readFile(dir, f),
      findFile: (f) => findFile(dir, f),
    };
    const { checks } = runRubric(ctx);
    expect(checks.find((c) => c.id === 'license').pass).toBe(true);
  });

  test('weight overrides are applied', () => {
    dir = makeTempRepo({ 'README.md': '# x' });
    const { findFile, readFile } = require('../src/core/loader');
    const ctx = {
      repoRoot: dir,
      files: ['README.md'],
      readFile: (f) => readFile(dir, f),
      findFile: (f) => findFile(dir, f),
    };
    const { checks } = runRubric(ctx, { weights: { 'readme-exists': 99 } });
    expect(checks.find((c) => c.id === 'readme-exists').weight).toBe(99);
  });

  test('score is 0 when no checks pass', () => {
    dir = makeTempRepo({});
    const { findFile, readFile, listFiles } = require('../src/core/loader');
    const ctx = {
      repoRoot: dir,
      files: listFiles(dir),
      readFile: (f) => readFile(dir, f),
      findFile: (f) => findFile(dir, f),
    };
    const { score: rubricScore } = runRubric(ctx);
    expect(rubricScore).toBe(0);
  });

  test('score is 100 when all checks pass', () => {
    // Create a repo that passes every check
    dir = makeTempRepo({
      'README.md': [
        '# My App',
        'A great tool for customers who need invoicing automation.',
        'https://myapp.vercel.app',
        'Contact: hello@example.com | Demo: https://myapp.vercel.app/demo',
        '## Market',
        'Competitors: X, Y, Z. TAM: $10B.',
        '## License',
        'MIT',
      ].join('\n'),
      LICENSE: 'MIT',
      'FUNDING.md':
        DOCS.funding,
      'ROADMAP.md': DOCS.roadmap,
      'RISKS.md': DOCS.risks,
      'COMPARABLES.md': DOCS.comps,
      'SECURITY.md': '# Security\nReport to security@example.com',
      'CONTRIBUTING.md': DOCS.contributing,
      'CHANGELOG.md': DOCS.changelog,
      'ARCHITECTURE.md': DOCS.architecture,
      'package.json': JSON.stringify({ scripts: { test: 'jest' } }),
    });
    const { findFile, readFile, listFiles } = require('../src/core/loader');
    const ctx = {
      repoRoot: dir,
      files: listFiles(dir),
      readFile: (f) => readFile(dir, f),
      findFile: (f) => findFile(dir, f),
    };
    const { score: rubricScore } = runRubric(ctx);
    // git-activity and contributor-count will fail (not a git repo)
    // but all other checks should pass
    expect(rubricScore).toBeGreaterThan(80);
  });

  test('multi-language test detection: Python', () => {
    dir = makeTempRepo({ 'README.md': '# x', 'test_app.py': 'def test_total():\n    assert 1 + 1 == 2\n' });
    const { findFile, readFile, listFiles } = require('../src/core/loader');
    const ctx = {
      repoRoot: dir,
      files: listFiles(dir),
      readFile: (f) => readFile(dir, f),
      findFile: (f) => findFile(dir, f),
    };
    const { checks } = runRubric(ctx);
    expect(checks.find((c) => c.id === 'tests-or-ci').pass).toBe(true);
  });

  test('multi-language test detection: Go', () => {
    dir = makeTempRepo({ 'README.md': '# x', 'main_test.go': 'package main\nfunc TestTotal(t *testing.T) {}\n' });
    const { findFile, readFile, listFiles } = require('../src/core/loader');
    const ctx = {
      repoRoot: dir,
      files: listFiles(dir),
      readFile: (f) => readFile(dir, f),
      findFile: (f) => findFile(dir, f),
    };
    const { checks } = runRubric(ctx);
    expect(checks.find((c) => c.id === 'tests-or-ci').pass).toBe(true);
  });

  test('deployed-url check detects Vercel URL', () => {
    dir = makeTempRepo({
      'README.md': '# App\nLive at https://myapp.vercel.app',
    });
    const { findFile, readFile, listFiles } = require('../src/core/loader');
    const ctx = {
      repoRoot: dir,
      files: listFiles(dir),
      readFile: (f) => readFile(dir, f),
      findFile: (f) => findFile(dir, f),
    };
    const { checks } = runRubric(ctx);
    expect(checks.find((c) => c.id === 'deployed-url').pass).toBe(true);
  });

  test('deployed-url check does not match GitHub URLs', () => {
    dir = makeTempRepo({
      'README.md': '# App\nSee https://github.com/user/repo',
    });
    const { findFile, readFile, listFiles } = require('../src/core/loader');
    const ctx = {
      repoRoot: dir,
      files: listFiles(dir),
      readFile: (f) => readFile(dir, f),
      findFile: (f) => findFile(dir, f),
    };
    const { checks } = runRubric(ctx);
    expect(checks.find((c) => c.id === 'deployed-url').pass).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// business.js
// ---------------------------------------------------------------------------
describe('computeBusiness', () => {
  let dir;
  afterEach(() => {
    if (dir) {
      cleanupDir(dir);
      dir = null;
    }
  });

  test('monetization-clarity passes when README mentions pricing', () => {
    dir = makeTempRepo({
      'README.md': '# App\n$29/mo per user. SaaS subscription.',
    });
    const { findFile, readFile, listFiles } = require('../src/core/loader');
    const ctx = {
      repoRoot: dir,
      files: listFiles(dir),
      readFile: (f) => readFile(dir, f),
      findFile: (f) => findFile(dir, f),
    };
    const { checks } = computeBusiness(ctx);
    expect(checks.find((c) => c.id === 'monetization-clarity').pass).toBe(true);
  });

  test('recession-resilience passes when README mentions recurring revenue', () => {
    dir = makeTempRepo({
      'README.md': '# App\nRecurring revenue model with high retention.',
    });
    const { findFile, readFile, listFiles } = require('../src/core/loader');
    const ctx = {
      repoRoot: dir,
      files: listFiles(dir),
      readFile: (f) => readFile(dir, f),
      findFile: (f) => findFile(dir, f),
    };
    const { checks } = computeBusiness(ctx);
    expect(checks.find((c) => c.id === 'recession-resilience').pass).toBe(true);
  });

  test('business score is 0 when no signals present', () => {
    dir = makeTempRepo({ 'README.md': '# App\nA tool.' });
    const { findFile, readFile, listFiles } = require('../src/core/loader');
    const ctx = {
      repoRoot: dir,
      files: listFiles(dir),
      readFile: (f) => readFile(dir, f),
      findFile: (f) => findFile(dir, f),
    };
    const { score: bizScore } = computeBusiness(ctx);
    expect(bizScore).toBe(0);
  });

  test('business score increases with more signals', () => {
    const low = makeTempRepo({ 'README.md': '# App\nA tool.' });
    const high = makeTempRepo({
      'README.md':
        '# App\n$29/mo SaaS. 500 users. 85% retention. $12k MRR. Recurring revenue.',
      'FUNDING.md':
        '# Funding\nSeed $1.5M. TAM $10B. Competitors: X, Y. CAC $50, LTV $500.',
      'RISKS.md':
        '# Risks\nRunway 18 months. Contingency: pivot to enterprise.',
    });
    const { findFile, readFile, listFiles } = require('../src/core/loader');
    const ctxLow = {
      repoRoot: low,
      files: listFiles(low),
      readFile: (f) => readFile(low, f),
      findFile: (f) => findFile(low, f),
    };
    const ctxHigh = {
      repoRoot: high,
      files: listFiles(high),
      readFile: (f) => readFile(high, f),
      findFile: (f) => findFile(high, f),
    };
    const { score: lowScore } = computeBusiness(ctxLow);
    const { score: highScore } = computeBusiness(ctxHigh);
    expect(highScore).toBeGreaterThan(lowScore);
    cleanupDir(low);
    cleanupDir(high);
  });
});

// ---------------------------------------------------------------------------
// lens-report.js
// ---------------------------------------------------------------------------
describe('buildLensReport', () => {
  test('returns report for pre-seed round', () => {
    const checks = { artifacts: [], business: [] };
    const report = buildLensReport('pre-seed', checks);
    expect(report.round).toBe('Pre-Seed');
    expect(report.roundScore).toBeGreaterThanOrEqual(0);
    expect(report.roundScore).toBeLessThanOrEqual(100);
    expect(report.required).toBeDefined();
    expect(report.expected).toBeDefined();
    expect(report.bonus).toBeDefined();
  });

  test('returns report for unknown round', () => {
    const report = buildLensReport('unknown', { artifacts: [], business: [] });
    expect(report.round).toBe('General');
  });

  test('round score is 100 when all required/expected/bonus checks pass', () => {
    // pre-seed required: readme-exists, readme-oneliner, contact-team, audience-customer
    // pre-seed expected: readme-demo, deployed-url, license, tests-or-ci, git-activity
    // pre-seed bonus: funding-or-roadmap, monetization-clarity, market-evidence
    const allChecks = [
      ...[
        'readme-exists',
        'readme-oneliner',
        'contact-team',
        'audience-customer',
        'readme-demo',
        'deployed-url',
        'license',
        'tests-or-ci',
        'git-activity',
        'funding-or-roadmap',
        'monetization-clarity',
        'market-evidence',
      ].map((id) => ({ id, pass: true })),
    ];
    const report = buildLensReport('pre-seed', {
      artifacts: allChecks,
      business: [],
    });
    expect(report.roundScore).toBe(100);
  });

  test('missing items are sorted required > expected > bonus', () => {
    const checks = {
      artifacts: [
        { id: 'readme-exists', pass: false },
        { id: 'readme-demo', pass: false },
      ],
      business: [{ id: 'monetization-clarity', pass: false }],
    };
    const report = buildLensReport('pre-seed', checks);
    expect(report.missing.length).toBeGreaterThan(0);
    expect(report.missing[0].category).toBe('required');
  });
});

// ---------------------------------------------------------------------------
// templates.js
// ---------------------------------------------------------------------------
describe('getFixPlan', () => {
  test('returns templates for missing checks', () => {
    const missing = [
      { id: 'funding-or-roadmap', label: 'Funding', reason: 'missing' },
      { id: 'risks-honest', label: 'Risks', reason: 'missing' },
      { id: 'security', label: 'Security', reason: 'missing' },
    ];
    const plan = getFixPlan(missing);
    const files = plan.map((p) => p.file);
    expect(files).toContain('FUNDING.md');
    expect(files).toContain('ROADMAP.md');
    expect(files).toContain('RISKS.md');
    expect(files).toContain('SECURITY.md');
  });

  test('returns empty array when all checks pass', () => {
    const plan = getFixPlan([]);
    expect(plan).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// scorer.js (integration)
// ---------------------------------------------------------------------------
describe('score (integration)', () => {
  let dir;
  afterEach(() => {
    if (dir) {
      cleanupDir(dir);
      dir = null;
    }
  });

  test('returns a valid report object for minimal repo', () => {
    dir = makeTempRepo({ 'README.md': '# Test\n' });
    const report = score(dir);
    expect(report).toHaveProperty('scores.overallScore');
    expect(report.scores.overallScore).toBeGreaterThanOrEqual(0);
    expect(report.scores.overallScore).toBeLessThanOrEqual(100);
    expect(report).toHaveProperty('lens');
    expect(report).toHaveProperty('coverage.checks');
    expect(report).toHaveProperty('business.checks');
    expect(report).toHaveProperty('quality.dimensions');
    expect(report).toHaveProperty('lensReport');
    expect(report).toHaveProperty('fixDeltas');
  });

  test('overallScore improves with more artifacts', () => {
    const minimal = makeTempRepo({ 'README.md': '# Test\n' });
    const full = makeTempRepo({
      'README.md': [
        '# My Startup',
        '',
        'We help small businesses manage invoices automatically.',
        '',
        '## Target Customers',
        'Small business owners who spend too much time on billing.',
        '',
        '## Demo',
        'https://myapp.vercel.app/demo',
        '',
        '## Contact',
        'Email us at hello@example.com',
        '',
        '## License',
        'MIT',
      ].join('\n'),
      LICENSE: 'MIT License',
      'FUNDING.md':
        '# Funding\nSeeking $500k pre-seed SAFE. Solo founder. $29/mo SaaS. Recurring revenue.',
      'ROADMAP.md': '# Roadmap\n- Q1: Launch\n- Q2: 100 customers',
      'SECURITY.md': '# Security\nReport issues to security@example.com',
      'package.json': JSON.stringify({ scripts: { test: 'jest' } }),
    });
    const r1 = score(minimal);
    const r2 = score(full);
    expect(r2.scores.artifactsScore).toBeGreaterThan(r1.scores.artifactsScore);
    expect(r2.scores.businessScore).toBeGreaterThan(r1.scores.businessScore);
    cleanupDir(minimal);
    cleanupDir(full);
  });

  test('BUG-1: throws on nonexistent path', () => {
    expect(() => score('/tmp/fundscore-does-not-exist-12345')).toThrow(
      /does not exist/,
    );
  });

  test('BUG-1: throws on file (not directory)', () => {
    const tmpFile = path.join(os.tmpdir(), 'fundscore-test-file.txt');
    fs.writeFileSync(tmpFile, 'test');
    expect(() => score(tmpFile)).toThrow(/not a directory/);
    fs.unlinkSync(tmpFile);
  });

  test('fixDeltas are sorted by score impact (descending)', () => {
    dir = makeTempRepo({ 'README.md': '# Test\n' });
    const report = score(dir);
    if (report.fixDeltas.length > 1) {
      for (let i = 1; i < report.fixDeltas.length; i++) {
        expect(report.fixDeltas[i - 1].delta).toBeGreaterThanOrEqual(
          report.fixDeltas[i].delta,
        );
      }
    }
  });

  test('generatedAt is present and is an ISO string', () => {
    dir = makeTempRepo({ 'README.md': '# Test\n' });
    const report = score(dir);
    expect(report.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });
});

// ---------------------------------------------------------------------------
// format.js
// ---------------------------------------------------------------------------
describe('toMarkdown', () => {
  let dir;
  afterEach(() => {
    if (dir) {
      cleanupDir(dir);
      dir = null;
    }
  });

  test('outputs a markdown string with required sections', () => {
    dir = makeTempRepo({ 'README.md': '# Test\n', LICENSE: 'MIT' });
    const report = score(dir);
    const md = toMarkdown(report);
    expect(typeof md).toBe('string');
    expect(md).toMatch(/Fundscore/);
    expect(md).toMatch(/Overall Score/);
    expect(md).toMatch(/Artifacts/);
    expect(md).toMatch(/Business Viability/);
    expect(md).toMatch(/Quality/);
    expect(md).toMatch(/Asterisk/);
  });

  test('BUG-3: footer links to correct GitHub URL', () => {
    dir = makeTempRepo({ 'README.md': '# Test\n' });
    const report = score(dir);
    const md = toMarkdown(report);
    expect(md).toMatch(/SunrisesIllNeverSee\/fundscore/);
    expect(md).not.toMatch(/Burnmydays/);
  });
});

describe('toSummary', () => {
  let dir;
  afterEach(() => {
    if (dir) {
      cleanupDir(dir);
      dir = null;
    }
  });

  test('outputs a summary string with 0-100 scale', () => {
    dir = makeTempRepo({ 'README.md': '# Test\n' });
    const report = score(dir);
    const summary = toSummary(report);
    expect(typeof summary).toBe('string');
    expect(summary).toMatch(/fundscore/i);
    expect(summary).toMatch(/Overall/);
    expect(summary).toMatch(/\/100/);
  });
});

describe('evidence integrity regressions (model v2)', () => {
  let dir;
  afterEach(() => { if (dir) cleanupDir(dir); dir = null; });
  const checks = report => Object.fromEntries([...report.coverage.checks, ...report.business.checks].map(c => [c.id, c]));

  test('documentation about scoring does not score its own terminology', () => {
    dir = makeTempRepo({'README.md': [
      '# Scoring tool', 'A deterministic document scorer.',
      '## The three dimensions',
      '| Traction | 500 customers | $50k MRR |',
      'We charge $29/mo. Recurring revenue model with high retention.',
      '## Examples',
      'We are raising a pre-seed round. First check $250k.',
      '## Usage',
      '~~~md', '500 customers. TAM $10B.', '~~~',
    ].join('\n')});
    const report = score(dir);
    expect(report.scores.businessScore).toBe(0);
    expect(report.lens.round).toBe('unknown');
  });

  test('negation, lost customers, aspirations and roadmap targets do not count as traction', () => {
    dir = makeTempRepo({
      'README.md': '# App\nWe have no paying customers.\nWe lost 100 customers.\nWe target 500 users.\nWe have no moat.\nOur churn is unsustainable.\nWe have $0 MRR.',
      'ROADMAP.md': '# Roadmap\nQ2: 1000 customers.',
    });
    const c = checks(score(dir));
    for (const id of ['traction-evidence','recession-resilience','pricing-power','monetization-clarity']) {
      expect(c[id].pass).toBe(false);
    }
  });

  test('explicit numeric claims retain actual file and line provenance', () => {
    dir = makeTempRepo({
      'README.md': '# App\nWe build invoicing tools.',
      'docs/METRICS.md': '# Metrics\nWe have 500 active users.\n85% customer retention.',
      'docs/RISKS.md': '# Risks\nContingency: pivot to enterprise.',
    });
    const c = checks(score(dir));
    expect(c['traction-evidence']).toMatchObject({pass:true,status:'documented',evidence:['docs/METRICS.md']});
    expect(c['traction-evidence'].evidenceDetails[0]).toMatchObject({file:'docs/METRICS.md',line:2});
    expect(c['contingency-depth']).toMatchObject({pass:true,evidence:['docs/RISKS.md']});
  });

  test('a generic URL or badges are not a demo or a deployment', () => {
    dir = makeTempRepo({'README.md':'# App\n[![badge](https://img.shields.io/badge/test)](https://github.com/a/b)\nSee https://nodejs.org and https://other-company.com.'});
    const c = checks(score(dir));
    expect(c['readme-demo'].pass).toBe(false);
    expect(c['deployed-url'].pass).toBe(false);
  });

  test('explicit demo and deployment references are documented, not verified', () => {
    dir = makeTempRepo({'README.md':'# App\n## Demo\nhttps://app.vercel.app/demo\n## Screenshots\n![Screenshot](./screen.png)'});
    const c = checks(score(dir));
    expect(c['readme-demo'].pass).toBe(true);
    expect(c['deployed-url'].pass).toBe(true);
  });

  test('CI and dependency scanning files are visible', () => {
    dir = makeTempRepo({'.github/workflows/ci.yml':'name: CI\njobs:\n  test:\n    steps:\n      - run: npm test', '.github/dependabot.yml':'version: 2'});
    const c = checks(score(dir));
    expect(c['tests-or-ci']).toMatchObject({pass:true,evidence:['.github/workflows/ci.yml']});
    expect(c.security).toMatchObject({pass:true,evidence:['.github/dependabot.yml']});
  });

  test('planning and market research are recognized; generic architecture runbooks are not', () => {
    dir = makeTempRepo({
      'PLAN.md':'# Plan\n## Phase 1: launch',
      'RESEARCH.md':'# Research\n## I. The competitive landscape\nNamed competitors.',
      'docs/ARCHITECTURE-RECOVERY-PROTOCOL.md':'# Generic protocol',
    });
    const c = checks(score(dir));
    expect(c['funding-or-roadmap'].pass).toBe(true);
    expect(c['market-comps'].pass).toBe(true);
    expect(c.architecture.pass).toBe(false);
  });

  test('solo founder is not penalized for multiple contributors', () => {
    dir = makeTempRepo({'README.md':'# App\nI am a solo founder building an invoicing app.'});
    const report = score(dir);
    expect(checks(report)['contributor-count'].status).toBe('not_applicable');
    expect(report.fixDeltas.some(x => x.id === 'contributor-count')).toBe(false);
  });

  test('missing Git history is unavailable, not a recommendation to manufacture activity', () => {
    dir = makeTempRepo({'README.md':'# App'});
    const report = score(dir);
    expect(checks(report)['git-activity'].status).toBe('unavailable');
    expect(report.fixDeltas.some(x => x.id === 'git-activity')).toBe(false);
  });

  test('fix deltas match normalized dimension weights and cannot exceed remaining headroom', () => {
    dir = makeTempRepo({'README.md':'# App', '.fundscore.yml':'scoring:\n  artifactsWeight: 5\n  businessWeight: 3\n  qualityWeight: 2'});
    const r = score(dir);
    expect(r.scores.weights).toEqual({artifacts:0.5,business:0.3,quality:0.2});
    expect(r.fixDeltas.find(x => x.id === 'funding-or-roadmap').delta).toBeCloseTo(50 * 9 / 95, 2);
    expect(r.fixDeltas.reduce((sum,x) => sum+x.delta,0)).toBeLessThanOrEqual(100-r.scores.overallScore+0.15);
  });

  test('invalid weights and malformed configuration fail explicitly', () => {
    dir = makeTempRepo({'.fundscore.yml':'scoring:\n  artifactsWeight: -1'});
    expect(() => score(dir)).toThrow(/Invalid scoring weights/);
    fs.writeFileSync(path.join(dir,'.fundscore.yml'),'weights: [broken');
    expect(() => score(dir)).toThrow(/Invalid .fundscore.yml/);
  });

  test('missing configured required checks override a permissive score threshold', () => {
    dir = makeTempRepo({'README.md':'# App', '.fundscore.yml':'required:\n  funding-or-roadmap: true\nthresholds:\n  warn: 1\n  fail: 0'});
    expect(score(dir).status).toBe('fail');
  });

  test('fundraising instrument and raise amount do not infer check size', () => {
    expect(inferLens(['We are raising a pre-seed round of $1M.','First check: $250k.'])).toMatchObject({round:'pre-seed',checkSize:'$250k',confidence:{checkSize:'inferred'}});
    expect(inferLens(['We are raising $1M via SAFE.'])).toMatchObject({round:'unknown',checkSize:'unknown'});
    expect(inferLens(['We are raising a seed round.','We are raising a pre-seed round.']).round).toBe('unknown');
  });

  test('actual shallow clone reports unavailable git history, full clone counts commits', () => {
    const {execFileSync} = require('child_process');
    dir = makeTempRepo({'README.md':'# App'});
    const source = path.join(dir,'source');
    const clone = path.join(dir,'shallow');
    fs.mkdirSync(source);
    const git = args => execFileSync('git',args,{cwd:source,stdio:'ignore'});
    git(['init']);
    fs.writeFileSync(path.join(source,'README.md'),'# App\nA real application for users.');
    git(['add','README.md']);
    git(['-c','user.name=Test','-c','user.email=test@example.com','commit','-m','initial']);
    fs.appendFileSync(path.join(source,'README.md'),'\nUpdated.');
    git(['add','README.md']);
    git(['-c','user.name=Test','-c','user.email=test@example.com','commit','-m','second']);
    execFileSync('git',['clone','--depth','1','file://'+source,clone],{stdio:'ignore'});
    expect(checks(score(clone))['git-activity'].status).toBe('unavailable');
    expect(checks(score(source))['git-activity'].reason).toMatch(/2 commits/);
  });
});

describe('substance: paperwork alone cannot pass', () => {
  let dir;
  afterEach(() => { if (dir) cleanupDir(dir); dir = null; });
  const checks = report => Object.fromEntries(report.coverage.checks.map(c => [c.id, c]));
  const shell = {
    'README.md': [
      '# Nothing',
      'This repository contains no product and no code at all.',
      'Contact: see https://example.com demo. Founder team. Architecture. Getting started install usage.',
      '## Market',
      'TAM market size competitors positioning growth rate. Pricing $10/mo subscription revenue. Recurring revenue moat fixed costs diversification. Switching costs retention CAC LTV upsell. Automation API scale margins. Runway contingency plan fallback. Customers users traction revenue.',
      '## Risks',
      'Limitations.',
    ].join('\n\n'),
    'test_x.py': 'x',
  };
  for (const f of ['SECURITY', 'ROADMAP', 'LICENSE', 'COMPARABLES', 'ARCHITECTURE', 'CHANGELOG', 'RISKS', 'CONTRIBUTING']) shell[f + '.md'] = '# ' + f + '\n';
  const app = 'function total(items) {\n  let sum = 0;\n  for (const i of items) {\n    sum += i.price;\n  }\n  return sum;\n}\n';

  test('an empty repo full of headings and buzzwords fails (scored 82 in v1)', () => {
    dir = makeTempRepo(shell);
    const r = score(dir);
    expect(r.status).toBe('fail');
    expect(r.scores.overallScore).toBeLessThanOrEqual(25);
    expect(r.product.present).toBe(false);
    for (const id of ['funding-or-roadmap', 'risks-honest', 'license', 'tests-or-ci', 'security', 'changelog', 'contributing', 'architecture']) {
      expect([id, checks(r)[id].pass]).toEqual([id, false]);
    }
    expect(r.fixDeltas.find(f => f.id === 'product-present')).toBeDefined();
    expect(toSummary(r)).toMatch(/none found, score capped/);
  });

  test('a token source file does not rescue the same repo', () => {
    dir = makeTempRepo({ ...shell, 'src/app.js': app });
    const r = score(dir);
    expect(r.product).toMatchObject({ present: true, kind: 'code' });
    expect(r.status).not.toBe('pass');
  });

  test('complete documents without any product are still capped', () => {
    dir = makeTempRepo({ 'README.md': '# App\nWe build invoicing tools for accountants.', 'FUNDING.md': DOCS.funding, 'ROADMAP.md': DOCS.roadmap, 'RISKS.md': DOCS.risks, 'tests/app.test.js': 'test("x", () => { expect(1).toBe(1); });\n'.repeat(6) });
    const r = score(dir);
    expect(r.scores.overallScore).toBeLessThanOrEqual(25);
    expect(r.status).toBe('fail');
  });

  test('a repo whose product is written content is not capped', () => {
    const files = { 'README.md': '# Skills\nWriting skills for agents.' };
    for (let i = 0; i < 5; i++) files[`skills/s${i}/SKILL.md`] = '# Skill\n' + (DOCS.comps + ' ' + DOCS.risks + ' ' + DOCS.contributing).replace(/#/g, '');
    dir = makeTempRepo(files);
    expect(score(dir).product).toMatchObject({ present: true, kind: 'content' });
  });

  test('source code in deep folders is found', () => {
    dir = makeTempRepo({ 'README.md': '# App', 'src/main/java/com/acme/billing/core/Total.java': app });
    expect(score(dir).product).toMatchObject({ present: true, kind: 'code' });
  });

  test('unedited scaffolds earn nothing until they are filled in', () => {
    const { TEMPLATES } = require('../src/core/templates');
    dir = makeTempRepo({ 'src/app.js': app });
    for (const f of ['FUNDING.md', 'ROADMAP.md', 'RISKS.md', 'SECURITY.md', 'COMPARABLES.md']) fs.writeFileSync(path.join(dir, f), TEMPLATES[f](dir));
    let c = checks(score(dir));
    for (const id of ['funding-or-roadmap', 'risks-honest', 'security', 'market-comps']) expect([id, c[id].pass]).toEqual([id, false]);
    expect(c['risks-honest'].reason).toMatch(/almost no content/);
    fs.writeFileSync(path.join(dir, 'RISKS.md'), DOCS.risks);
    c = checks(score(dir));
    expect(c['risks-honest'].pass).toBe(true);
  });

  test('the npm default test script is not a test', () => {
    dir = makeTempRepo({ 'package.json': JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }) });
    expect(checks(score(dir))['tests-or-ci'].pass).toBe(false);
  });
});
