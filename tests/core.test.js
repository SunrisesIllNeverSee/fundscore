'use strict';

const path = require('path');
const os = require('os');
const fs = require('fs');

const { score } = require('../src/core/index');
const { inferLens } = require('../src/core/lens');
const { runRubric } = require('../src/core/rubric');
const { computeBusiness } = require('../src/core/business');
const { buildLensReport } = require('../src/core/lens-report');
const { computeMomentum } = require('../src/core/momentum');
const { countPeople, isPerson } = require('../src/core/git');
const { toMarkdown, toSummary, toImprovements } = require('../src/core/format');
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

// Everything the product part looks for, in a small repo.
const COMPLETE = {
  'README.md': [
    '# My App',
    'Invoicing that reminds your customers so you never have to chase them.',
    '![Dashboard](docs/dashboard.png)',
    'Website: https://myapp.dev',
    '## What it does',
    'It reads your open invoices and writes a polite reminder for each one. Setup takes 5 minutes, and a reminder goes out after 7, 14 and 30 days. Every reminder waits for your approval first. Customers can pay from the message, and the invoice closes itself when the money arrives.',
    '- Reads invoices from a folder or a mailbox, and keeps the original file next to each entry',
    '- Writes reminders in 12 languages, in the tone that you choose for each customer',
    '- Shows what is late, what is paid and what is still waiting, on one page',
    '- Exports everything to a spreadsheet for your accountant at the end of the month',
    '## Who it is for',
    'Small firms that send between 10 and 500 invoices a month, and have nobody whose job it is to chase them. It is not a full accounting package. It works next to the one that you already have, and it never changes your books.',
    '## Getting started',
    '```bash',
    'npm install myapp',
    '```',
    'Read the docs at https://docs.myapp.dev',
  ].join('\n'),
  LICENSE: 'MIT License\nPermission is hereby granted, free of charge, to any person obtaining a copy',
  'ROADMAP.md': DOCS.roadmap,
  'SECURITY.md': '# Security\nReport to security@myapp.dev',
  'CHANGELOG.md': DOCS.changelog,
  'ARCHITECTURE.md': DOCS.architecture,
  '.github/workflows/ci.yml': 'jobs:\n  test:\n    steps:\n      - run: npm test',
  'docs/dashboard.png': 'image',
  'src/app.js': 'line();\n'.repeat(10),
  ...Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [`tests/t${i}.test.js`, 'test("adds", () => { expect(1 + 1).toBe(2); });\n']),
  ),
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

  test('a complete repo reaches 100 only when its outside proof holds up', () => {
    dir = makeTempRepo(COMPLETE);
    const report = score(dir);
    expect(report.coverage.checks.filter((c) => !c.pass).map((c) => c.id)).toEqual([]);
    const open = report.coverage.checks.filter((c) => c.level === 'shown').map((c) => c.id);
    expect(open).toEqual(['deployed-url', 'documentation', 'ci', 'releases']);
    expect(report.scores.artifactsScore).toBeLessThan(100);
    const proofs = Object.fromEntries(open.map((id) => [id, { ok: true, detail: 'Seen.' }]));
    expect(score(dir, { proofs }).scores.artifactsScore).toBe(100);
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
    expect(checks.find((c) => c.id === 'tests').pass).toBe(true);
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
    expect(checks.find((c) => c.id === 'tests').pass).toBe(true);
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
  let dir;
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
    const { ROUND_CHECKLISTS } = require('../src/core/lens-report');
    for (const [round, list] of Object.entries(ROUND_CHECKLISTS)) {
      const all = [...list.required, ...list.expected, ...list.bonus];
      expect(new Set(all).size).toBe(all.length);
      const report = buildLensReport(round, { momentum: all.map((id) => ({ id, pass: true })) });
      expect(report.roundScore).toBe(100);
    }
  });

  test('every check a round list names exists', () => {
    const { ROUND_CHECKLISTS } = require('../src/core/lens-report');
    dir = makeTempRepo({ 'README.md': '# x' });
    const r = score(dir);
    const ids = new Set([...r.coverage.checks, ...r.momentum.checks, ...r.business.checks].map((c) => c.id));
    for (const list of Object.values(ROUND_CHECKLISTS))
      for (const id of [...list.required, ...list.expected, ...list.bonus]) expect(ids).toContain(id);
    cleanupDir(dir);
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
      { id: 'roadmap', label: 'Roadmap', reason: 'missing' },
      { id: 'releases', label: 'Releases', reason: 'missing' },
      { id: 'security', label: 'Security', reason: 'missing' },
    ];
    const plan = getFixPlan(missing);
    const files = plan.map((p) => p.file);
    expect(files).toContain('ROADMAP.md');
    expect(files).toContain('CHANGELOG.md');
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
    expect(report).toHaveProperty('momentum.checks');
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
    expect(md).toMatch(/Product and trust/);
    expect(md).toMatch(/Team and momentum/);
    expect(md).toMatch(/Business/);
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

describe('evidence integrity regressions', () => {
  let dir;
  afterEach(() => { if (dir) cleanupDir(dir); dir = null; });
  const checks = report => Object.fromEntries([...report.coverage.checks, ...report.momentum.checks, ...report.business.checks].map(c => [c.id, c]));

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
    for (const id of ['traction-evidence','monetization-clarity']) {
      expect(c[id].pass).toBe(false);
    }
  });

  test('explicit numeric claims retain actual file and line provenance', () => {
    dir = makeTempRepo({
      'README.md': '# App\nWe build invoicing tools.',
      'docs/METRICS.md': '# Metrics\nWe have 500 active users.\n85% customer retention.',
    });
    const c = checks(score(dir));
    expect(c['traction-evidence']).toMatchObject({pass:true,status:'shown',evidence:['docs/METRICS.md']});
    expect(c['traction-evidence'].evidenceDetails[0]).toMatchObject({file:'docs/METRICS.md',line:2});
  });

  test('a generic URL or badges are not a demo or a deployment', () => {
    dir = makeTempRepo({'README.md':'# App\n[![badge](https://img.shields.io/badge/test)](https://github.com/a/b)\nSee https://nodejs.org and https://other-company.com.'});
    const c = checks(score(dir));
    expect(c['readme-demo'].pass).toBe(false);
    expect(c['deployed-url'].pass).toBe(false);
  });

  test('explicit demo and deployment references are shown, not proven', () => {
    dir = makeTempRepo({'README.md':'# App\n## Demo\nhttps://app.vercel.app/demo\n## Screenshots\n![Screenshot](https://img.app.dev/screen.png)'});
    const c = checks(score(dir));
    for (const id of ['readme-demo', 'deployed-url']) expect(c[id]).toMatchObject({ pass: true, level: 'shown', credit: 0.67 });
  });

  test('CI and dependency scanning files are visible', () => {
    dir = makeTempRepo({'.github/workflows/ci.yml':'name: CI\njobs:\n  test:\n    steps:\n      - run: npm test', '.github/dependabot.yml':'version: 2'});
    const c = checks(score(dir));
    expect(c.ci).toMatchObject({pass:true,evidence:['.github/workflows/ci.yml']});
    expect(c.security).toMatchObject({pass:true,evidence:['.github/dependabot.yml']});
  });

  test('a plan with phases counts as a roadmap; generic architecture runbooks are not', () => {
    dir = makeTempRepo({
      'PLAN.md':'# Plan\n## Phase 1: launch',
      'docs/ARCHITECTURE-RECOVERY-PROTOCOL.md':'# Generic protocol',
    });
    const c = checks(score(dir));
    expect(c.roadmap.pass).toBe(true);
    expect(c.architecture.pass).toBe(false);
  });

  test('solo founder is not penalized for multiple contributors', () => {
    dir = makeTempRepo({'README.md':'# App\nI am a solo founder building an invoicing app.'});
    const report = score(dir);
    expect(checks(report)['active-team'].status).toBe('not_applicable');
    expect(checks(report)['growing-team'].status).toBe('not_applicable');
    expect(report.fixDeltas.some(x => /team/.test(x.id))).toBe(false);
  });

  test('missing Git history is unavailable, not a recommendation to manufacture activity', () => {
    dir = makeTempRepo({'README.md':'# App'});
    const report = score(dir);
    expect(checks(report)['steady-work'].status).toBe('unavailable');
    expect(report.fixDeltas.some(x => x.id === 'steady-work')).toBe(false);
    expect(toSummary(report)).toMatch(/Git history is not available/);
  });

  test('fix deltas match normalized dimension weights and cannot exceed remaining headroom', () => {
    dir = makeTempRepo({'README.md':'# App', '.fundscore.yml':'scoring:\n  artifactsWeight: 5\n  momentumWeight: 3\n  businessWeight: 2'});
    const r = score(dir);
    expect(r.scores.weights).toEqual({artifacts:0.5,momentum:0.3,business:0.2});
    const total = r.coverage.checks.reduce((sum, c) => sum + c.weight, 0);
    expect(r.fixDeltas.find(x => x.id === 'roadmap').delta).toBeCloseTo(50 * 2 / total, 2);
    expect(r.fixDeltas.reduce((sum,x) => sum+x.delta,0)).toBeLessThanOrEqual(100-r.scores.overallScore+0.15);
  });

  test('invalid weights and malformed configuration fail explicitly', () => {
    dir = makeTempRepo({'.fundscore.yml':'scoring:\n  artifactsWeight: -1'});
    expect(() => score(dir)).toThrow(/Invalid scoring weights/);
    fs.writeFileSync(path.join(dir,'.fundscore.yml'),'weights: [broken');
    expect(() => score(dir)).toThrow(/Invalid .fundscore.yml/);
  });

  test('missing configured required checks override a permissive score threshold', () => {
    dir = makeTempRepo({'README.md':'# App', '.fundscore.yml':'required:\n  roadmap: true\nthresholds:\n  warn: 1\n  fail: 0'});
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
    const shallow = score(clone);
    expect(checks(shallow)['recent-pace'].status).toBe('unavailable');
    for (const text of [toSummary(shallow), toImprovements(shallow), toMarkdown(shallow)]) {
      expect(text).toMatch(/shallow clone/);
      expect(text).toMatch(/fetch-depth: 0/);
      expect(text).toMatch(/Up to 24 points/);
    }
    expect(toImprovements(score(source))).not.toMatch(/shallow/);
    expect(checks(score(source))['recent-pace'].reason).toMatch(/2 commits/);
  });
});

describe('substance: paperwork alone cannot pass', () => {
  let dir;
  afterEach(() => { if (dir) cleanupDir(dir); dir = null; });
  const checks = report => Object.fromEntries([...report.coverage.checks, ...report.momentum.checks, ...report.business.checks].map(c => [c.id, c]));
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
    for (const id of ['roadmap', 'license', 'tests', 'ci', 'security', 'releases', 'contributing', 'architecture', 'contact-route', 'readme-start', 'community-channel']) {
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
    for (const f of ['ROADMAP.md', 'SECURITY.md']) fs.writeFileSync(path.join(dir, f), TEMPLATES[f](dir));
    let c = checks(score(dir));
    for (const id of ['roadmap', 'security']) expect([id, c[id].pass]).toEqual([id, false]);
    expect(c.roadmap.reason).toMatch(/almost no content/);
    fs.writeFileSync(path.join(dir, 'ROADMAP.md'), DOCS.roadmap);
    c = checks(score(dir));
    expect(c.roadmap.pass).toBe(true);
  });

  test('the npm default test script is not a test', () => {
    dir = makeTempRepo({ 'package.json': JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }) });
    expect(checks(score(dir)).tests.pass).toBe(false);
  });
});

describe('team and momentum (model v3)', () => {
  let dir;
  afterEach(() => { if (dir) cleanupDir(dir); dir = null; });
  const checks = (report) => Object.fromEntries([...report.coverage.checks, ...report.momentum.checks, ...report.business.checks].map((c) => [c.id, c]));
  const person = (name, email = name.replace(/\W/g, '') + '@example.com') => ({ name, email });

  // commits: [[days before asOf, name, email], ...]
  function repoWithHistory(commits, files = {}) {
    const { execFileSync } = require('child_process');
    const repo = makeTempRepo({ 'README.md': '# App\nA real application for small teams.', ...files });
    const git = (args, env) => execFileSync('git', args, { cwd: repo, stdio: 'ignore', env: { ...process.env, ...env } });
    git(['init']);
    git(['add', '.']);
    for (const [days, name, email] of commits) {
      const date = new Date(Date.parse('2026-06-01T12:00:00Z') - days * 86400000).toISOString();
      git(['-c', `user.name=${name}`, '-c', `user.email=${email || name.replace(/\W/g, '') + '@example.com'}`, 'commit', '--allow-empty', '-m', 'work', '--no-gpg-sign'], { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
    }
    return repo;
  }

  test('steady weeks count, one busy day does not', () => {
    dir = repoWithHistory(Array.from({ length: 9 }, (_, i) => [(8 - i) * 7 + 1, 'Ada']));
    expect(checks(score(dir, { asOf: '2026-06-02' }))['steady-work'].pass).toBe(true);
    cleanupDir(dir);
    dir = repoWithHistory(Array.from({ length: 55 }, () => [2, 'Ada']));
    const c = checks(score(dir, { asOf: '2026-06-02' }));
    expect(c['steady-work'].pass).toBe(false);
    expect(c['recent-pace'].pass).toBe(true);
  }, 20000);

  test('asOf ignores later commits and rejects a bad date', () => {
    dir = repoWithHistory([[200, 'Ada'], [1, 'Ada']]);
    expect(checks(score(dir, { asOf: '2026-01-01' }))['recent-pace'].reason).toMatch(/^1 commits/);
    expect(() => score(dir, { asOf: 'someday' })).toThrow(/Invalid asOf/);
  });

  test('one person with several names is one person; bots and agents are none', () => {
    const same = [person('Ada', 'a@x.com'), person('ada99', 'a@x.com'), person('ada99', 'b@y.com')];
    expect(countPeople(same)).toBe(1);
    expect(countPeople([...same, person('Grace')], [same[0], same[2]])).toBe(1);
    for (const p of [person('dependabot[bot]'), person('Claude', 'noreply@anthropic.com'), person('Cursor Agent', 'cursoragent@cursor.com')]) expect(isPerson(p)).toBe(false);
    for (const p of [person('Devin Booker'), person('Claude Monet'), person('Jules Verne')]) expect(isPerson(p)).toBe(true);
  });

  test('a folder inside another repo does not borrow its history', () => {
    dir = repoWithHistory([[1, 'Ada']], { 'packages/app/README.md': '# App' });
    expect(checks(score(path.join(dir, 'packages/app')))['recent-pace'].status).toBe('unavailable');
  });

  test('a chat invite counts, a badge or a code repo does not', () => {
    const at = (text) => {
      const repo = makeTempRepo({ 'README.md': '# App\n' + text });
      const result = checks(score(repo))['community-channel'].pass;
      cleanupDir(repo);
      return result;
    };
    expect(at('<a href="https://discord.gg/abc">Chat</a>')).toBe(true);
    expect(at('[Discussions](https://github.com/acme/app/discussions)')).toBe(true);
    expect(at('![chat](https://img.shields.io/discord/123)')).toBe(false);
    expect(at('Uses https://github.com/slack/bolt')).toBe(false);
    expect(at('```\nhttps://discord.gg/abc\n```')).toBe(false);
    expect(at('<!-- https://discord.gg/abc\nstill hidden --> shown')).toBe(false);
    expect(at('<!-- a --> https://discord.gg/abc <!-- b -->')).toBe(true);
  });
});

describe('checks retuned in model v3', () => {
  const one = (files) => {
    const repo = makeTempRepo(files);
    const r = score(repo);
    cleanupDir(repo);
    return Object.fromEntries([...r.coverage.checks, ...r.momentum.checks, ...r.business.checks].map((c) => [c.id, c.pass]));
  };

  test('a product picture counts, a logo or badge does not', () => {
    expect(one({ 'README.md': '# A\n![Logo](logo.png) ![ci](https://img.shields.io/x.svg)' })['readme-demo']).toBe(false);
    expect(one({ 'README.md': '# A\n<img width="600" src="docs/board.png">', 'docs/board.png': 'x' })['readme-demo']).toBe(true);
    // A picture that is not there shows nothing.
    expect(one({ 'README.md': '# A\n<img width="600" src="docs/board.png">' })['readme-demo']).toBe(false);
  });

  test('getting started needs a command, not just a heading', () => {
    expect(one({ 'README.md': '# A\n## Installation\nComing soon.' })['readme-start']).toBe(false);
    expect(one({ 'README.md': '# A\n## Installation\n```\nnpm install a\n```' })['readme-start']).toBe(true);
  });

  test('a source-available license is a license but not an open one', () => {
    const c = one({ 'README.md': '# A', LICENSE: 'Business Source License 1.1\nLicensor: A. Change License: Apache License, Version 2.0' });
    expect([c.license, c['open-license']]).toEqual([true, false]);
  });

  test('a pricing page, an app link and an email are explicit; the words alone are not', () => {
    const said = one({ 'README.md': '# A\nPricing and cloud and contact.' });
    const shown = one({ 'README.md': '# A\nSee https://acme.dev/pricing or https://app.acme.dev and write to hi@acme.dev' });
    for (const id of ['monetization-clarity', 'hosted-offer', 'contact-route']) expect([id, said[id], shown[id]]).toEqual([id, false, true]);
  });

  test('README.rst is read like README.md', () => {
    expect(one({ 'README.rst': 'App\n===\n\nInvoicing that reminds your customers for you every week.' })['readme-oneliner']).toBe(true);
  });

  test('config that names a retired check says so', () => {
    const repo = makeTempRepo({ 'README.md': '# A', '.fundscore.yml': 'required:\n  tests-or-ci: true\nscoring:\n  qualityWeight: 0.2' });
    const r = score(repo);
    cleanupDir(repo);
    expect(r.notices.join('\n')).toMatch(/tests-or-ci has no effect; replaced by tests and ci/);
    expect(r.notices.join('\n')).toMatch(/qualityWeight has no effect/);
    expect(toMarkdown(r)).toMatch(/qualityWeight/);
  });

  test('momentum weights can be overridden like the others', () => {
    const repo = makeTempRepo({ 'README.md': '# A' });
    const ctx = { repoRoot: repo, files: [], readFile: () => null, findFile: () => null };
    expect(computeMomentum(ctx, { weights: { contributing: 50 } }).checks.find((c) => c.id === 'contributing').weight).toBe(50);
    cleanupDir(repo);
  });
});

describe('levels of evidence (model v4)', () => {
  const levels = (files, options) => {
    const repo = makeTempRepo(files);
    const r = score(repo, options);
    cleanupDir(repo);
    return Object.fromEntries([...r.coverage.checks, ...r.momentum.checks, ...r.business.checks].map((c) => [c.id, c]));
  };
  const app = { 'src/app.js': 'line();\n'.repeat(10) };

  test('a claim earns a third, something to look at two thirds, proof everything', () => {
    const text = (line) => ({ ...app, 'README.md': `# A\n${line}` });
    expect(levels(text('We have pricing.'))['monetization-clarity']).toMatchObject({ level: 'said', credit: 0.33 });
    expect(levels(text('See https://acme.dev/pricing'))['monetization-clarity']).toMatchObject({ level: 'shown', credit: 0.67 });
    const proofs = { 'monetization-clarity': { ok: true, detail: 'Shows a price.' } };
    expect(levels(text('See https://acme.dev/pricing'), { proofs })['monetization-clarity']).toMatchObject({ level: 'proven', credit: 1 });
  });

  test('proof that fails leaves only the claim; no answer changes nothing', () => {
    const files = { ...app, 'README.md': '# A\nSee https://acme.dev/pricing' };
    const look = (ok) => levels(files, { proofs: { 'monetization-clarity': { ok, detail: 'x' } } })['monetization-clarity'];
    expect(look(false)).toMatchObject({ level: 'said', credit: 0.33, checked: { ok: false } });
    expect(look(null)).toMatchObject({ level: 'shown', credit: 0.67, checked: { ok: null } });
  });

  test('part of the way earns part of the points', () => {
    const t = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`tests/t${i}.test.js`, 'test("adds", () => { expect(2).toBe(2); });']));
    expect(levels({ ...app, ...t, 'README.md': '# A' })['test-suite']).toMatchObject({ level: 'partial', pass: false, credit: 0.25 });
  });

  test('the four business checks are back, and each can be met', () => {
    const c = levels({
      ...app,
      'README.md': '# A\nPlans from $9/month to $49/month: https://acme.dev/pricing\n## Known limits\n## Limitations\nIt reads only text invoices today. Scanned ones fail, so we keep the original file and ask you to type the amount instead.',
      'package.json': '{"name":"acme","version":"1.0.0","main":"a.js"}',
    });
    expect(c['recession-resilience'].level).toBe('shown');
    expect(c['pricing-power'].level).toBe('shown');
    expect(c['tech-enabled-margins']).toMatchObject({ level: 'shown', probes: [{ type: 'package', registry: 'npm', name: 'acme' }] });
    expect(c['contingency-depth'].level).toBe('proven');
  });

  test('writing is measured on shape, and a bare page earns nothing', () => {
    expect(levels({ ...app, 'README.md': COMPLETE['README.md'] })['readme-writing'].level).toBe('proven');
    expect(levels({ ...app, 'README.md': '# A\nShort.' })['readme-writing'].level).toBe('missing');
  });

  test('a repo full of claims and links, with nothing behind them, does not pass', () => {
    const repo = makeTempRepo({
      ...app,
      LICENSE: COMPLETE.LICENSE,
      'README.md': [
        '# Acme', 'Acme is the leading invoicing platform for finance teams at 500 companies.',
        'Trusted by 10,000 customers, with $2M ARR and 30% growth.', 'Alternative to Stripe and Intuit.',
        'Pricing from $9/month to $99/month: https://acme.dev/pricing', 'Start at https://app.acme.dev or write to sales@acme.dev',
        'Website https://acme.dev, docs https://docs.acme.dev, chat https://discord.gg/acme, demo https://demo.acme.dev',
        'Our roadmap: https://acme.dev/roadmap', '## Getting started', '```', 'npx acme', '```', '## Limitations', 'None we cannot work around. We will fix anything that you report to us within 24 hours instead of waiting.',
      ].join('\n\n'),
    });
    const r = score(repo);
    cleanupDir(repo);
    expect(r.status).not.toBe('pass');
    // And when somebody looks and finds nothing, it drops further.
    const shownIds = [...r.coverage.checks, ...r.momentum.checks, ...r.business.checks].filter((c) => c.probes).map((c) => c.id);
    expect(shownIds.length).toBeGreaterThan(6);
  });

  test('improve my score lists the missing proof, biggest gain first, and never asks for fakes', () => {
    const repo = makeTempRepo({ ...app, 'README.md': '# A\nSee https://acme.dev/pricing' });
    const r = score(repo);
    cleanupDir(repo);
    const gains = r.fixDeltas.map((f) => f.delta);
    expect(gains).toEqual([...gains].sort((a, b) => b - a));
    for (const f of r.fixDeltas) expect([f.id, Boolean(f.proof)]).toEqual([f.id, true]);
    expect(r.fixDeltas.find((f) => f.id === 'monetization-clarity')).toMatchObject({ verifiable: true, level: 'shown' });
    const text = toImprovements(r);
    expect(text).toMatch(/biggest gain first/);
    expect(text).toMatch(/Nothing outside the repo was opened/);
    expect(text).toMatch(/run with --verify/);
  });
});
