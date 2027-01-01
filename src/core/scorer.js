'use strict';

const fs = require('fs');
const path = require('path');
const { readFile, findFile, findReadme, listFiles, loadOverrides } = require('./loader');
const { inferLens } = require('./lens');
const { runRubric } = require('./rubric');
const { computeBusiness } = require('./business');
const { computeMomentum } = require('./momentum');
const { buildLensReport } = require('./lens-report');
const { findProduct, SCORE_CAP_WITHOUT_PRODUCT } = require('./substance');

/**
 * Default part weights. Team and momentum carries as much as everything in the
 * files, because investors rank the team first and it separated companies that
 * raised from projects that did not better than any document. docs/TUNING.md.
 */
const DEFAULT_WEIGHTS = { artifacts: 0.4, momentum: 0.4, business: 0.2 };

/**
 * Default thresholds (0-100 scale): three in four companies scored 60 or more
 * shortly before they raised, and one in ten projects with no raise did.
 */
const DEFAULT_THRESHOLDS = { warn: 60, fail: 40 };

const HISTORY_CHECKS = new Set(['steady-work', 'recent-pace', 'active-team', 'growing-team']);

// Ids that older .fundscore.yml files may name, and what covers them now.
const RETIRED = {
  'readme-cta': 'contact-route',
  'contact-team': 'contact-route',
  'funding-or-roadmap': 'roadmap',
  'tests-or-ci': 'tests and ci',
  changelog: 'releases',
  'git-activity': 'steady-work and recent-pace',
  'contributor-count': 'active-team and growing-team',
  'market-comps': 'market-evidence',
  'risks-honest': 'contingency-depth',
};

/** Say so when a config asks for something this model no longer scores. */
function configNotices(overrides, known) {
  const notices = [];
  for (const key of ['weights', 'required', 'businessWeights', 'businessRequired']) {
    for (const id of Object.keys(overrides[key] || {})) {
      if (known.has(id)) continue;
      notices.push(
        id in RETIRED
          ? `.fundscore.yml: ${key}.${id} has no effect; ${RETIRED[id] ? 'replaced by ' + RETIRED[id] : 'that check was removed'}.`
          : `.fundscore.yml: ${key}.${id} is not a check.`,
      );
    }
  }
  if (overrides.scoring?.qualityWeight !== undefined)
    notices.push('.fundscore.yml: scoring.qualityWeight has no effect; writing quality is now the readme-writing check, under weights.');
  return notices;
}

/**
 * Build the check context used by all scoring modules.
 * @param {string} repoRoot
 * @param {string[]} files
 * @param {Date} [asOf]
 * @returns {object}
 */
function buildContext(repoRoot, files, asOf) {
  // README.rst, .github/README.md and friends stand in for README.md.
  const readme = findReadme(repoRoot);
  return {
    repoRoot,
    files,
    asOf,
    readFile: (f) => (f === 'README.md' ? readme && readFile(repoRoot, readme) : readFile(repoRoot, f)),
    findFile: (f) => (f === 'README.md' ? readme : findFile(repoRoot, f)),
  };
}

/**
 * Score a repository and return a structured report.
 * @param {string} repoRoot - absolute path to repo root
 * @param {{asOf?: string|Date, proofs?: object}} [options] - asOf counts
 *   activity back from a past date, to score an old checkout as it stood then;
 *   proofs is what src/core/verify.js found outside the repo
 * @returns {object} report
 */
function score(repoRoot, options = {}) {
  const asOf = options.asOf ? new Date(options.asOf) : undefined;
  if (asOf && Number.isNaN(asOf.getTime())) throw new Error(`Invalid asOf date: ${options.asOf}`);
  // BUG-1 fix: validate path exists
  const resolved = path.resolve(repoRoot);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Repository path does not exist: ${resolved}`);
  }
  const stat = fs.statSync(resolved);
  if (!stat.isDirectory()) {
    throw new Error(`Path is not a directory: ${resolved}`);
  }

  const files = listFiles(resolved);
  const overrides = loadOverrides(resolved);
  const ctx = buildContext(resolved, files, asOf);
  ctx.proofs = options.proofs;

  // Lens inference
  const textBlobs = [
    ctx.readFile('README.md'),
    readFile(resolved, 'FUNDING.md'),
    readFile(resolved, 'ROADMAP.md'),
    readFile(resolved, 'docs/FUNDING.md'),
    readFile(resolved, 'docs/ROADMAP.md'),
  ];
  const lens = inferLens(textBlobs, overrides);
  ctx.lens = lens;

  const { score: artifactsScore, checks } = runRubric(ctx, overrides);
  const { score: momentumScore, checks: momentumChecks } = computeMomentum(ctx, overrides);
  const { score: businessScore, checks: businessChecks } = computeBusiness(ctx, overrides);
  const allChecks = [...checks, ...momentumChecks, ...businessChecks];
  const notices = configNotices(overrides, new Set(allChecks.map((c) => c.id)));

  // Weights (configurable via overrides)
  const weightOverrides = (overrides && overrides.scoring) || {};
  const artifactsWeight = Number(weightOverrides.artifactsWeight ?? DEFAULT_WEIGHTS.artifacts);
  const momentumWeight = Number(weightOverrides.momentumWeight ?? DEFAULT_WEIGHTS.momentum);
  const businessWeight = Number(weightOverrides.businessWeight ?? DEFAULT_WEIGHTS.business);

  const totalWeight = artifactsWeight + momentumWeight + businessWeight;
  if (![artifactsWeight, momentumWeight, businessWeight].every(w => Number.isFinite(w) && w >= 0) || totalWeight <= 0) throw new Error('Invalid scoring weights');
  const uncappedScore =
    Math.round(
      ((artifactsScore * artifactsWeight +
        momentumScore * momentumWeight +
        businessScore * businessWeight) /
        totalWeight) *
        100,
    ) / 100;

  // A repo with nothing in it cannot pass on paperwork alone.
  const product = findProduct(ctx);
  const overallScore = product.present
    ? uncappedScore
    : Math.min(uncappedScore, SCORE_CAP_WITHOUT_PRODUCT);

  // Thresholds
  const thresholds = {
    warn: Number(overrides.thresholds?.warn ?? DEFAULT_THRESHOLDS.warn),
    fail: Number(overrides.thresholds?.fail ?? DEFAULT_THRESHOLDS.fail),
  };
  if (![thresholds.warn, thresholds.fail].every(t => Number.isFinite(t) && t >= 0 && t <= 100) || thresholds.fail > thresholds.warn) throw new Error('Invalid score thresholds: expected 0 <= fail <= warn <= 100');

  const status =
    !product.present ? 'fail' :
    allChecks.some(c => c.required && c.weight > 0 && !c.pass && c.status !== 'not_applicable') ? 'fail' :
    overallScore >= thresholds.warn
      ? 'pass'
      : overallScore >= thresholds.fail
        ? 'warn'
        : 'fail';

  // Without history, steady work and team earn nothing. Say what that hides.
  const noHistory = momentumChecks.filter((c) => c.status === 'unavailable' && c.weight > 0);
  if (noHistory.length) {
    const applicable = momentumChecks.filter((c) => c.status !== 'not_applicable').reduce((sum, c) => sum + c.weight, 0);
    const hidden = Math.round((noHistory.reduce((sum, c) => sum + c.weight, 0) / applicable) * (momentumWeight / totalWeight) * 100);
    notices.push(
      (/shallow/i.test(noHistory[0].reason)
        ? 'This is a shallow clone: the history is missing, so Git history is not available here. Run `git fetch --unshallow`, or set `fetch-depth: 0` on actions/checkout, and score again.'
        : `Git history is not available here. ${noHistory[0].reason}`) + ` Up to ${hidden} points for steady work and team are not counted.`,
    );
  }

  // Investor lens report (round-specific gap analysis)
  const lensReport = buildLensReport(lens.round, {
    artifacts: checks,
    momentum: momentumChecks,
    business: businessChecks,
  });

  // What each check still has to give, and the proof that would earn it
  const fixDeltas = [[checks, artifactsWeight], [momentumChecks, momentumWeight], [businessChecks, businessWeight]].flatMap(([group, dimensionWeight]) => {
    const applicable = group.filter(c => c.status !== 'not_applicable' && c.weight > 0);
    const denominator = applicable.reduce((sum, c) => sum + c.weight, 0);
    if (!denominator || !dimensionWeight) return [];
    return applicable.filter(c => c.credit < 1 && c.status !== 'unavailable').map(c => ({
      id: c.id, label: c.label,
      level: c.level, credit: c.credit,
      // Nobody fixes these in an afternoon: they take people and weeks.
      actionable: !HISTORY_CHECKS.has(c.id),
      // The proof may exist already, and only --verify can see it.
      verifiable: Boolean(c.probes) && !c.checked && c.level === 'shown',
      delta: Math.round(c.weight * (1 - c.credit) / denominator * dimensionWeight / totalWeight * 10000) / 100,
      reason: c.reason,
      proof: c.proof,
    }));
  });
  if (!product.present) {
    fixDeltas.push({
      id: 'product-present', label: 'Repo contains a product (source code or a body of content)',
      actionable: true, verifiable: false, level: 'missing', credit: 0,
      proof: 'Put the product in the repo.',
      delta: Math.round((uncappedScore - overallScore) * 100) / 100,
      reason: product.reason,
    });
  }
  fixDeltas.sort((a, b) => b.delta - a.delta);

  const withProof = allChecks.filter((c) => c.probes && c.weight > 0 && c.status !== 'not_applicable');
  return {
    repoRoot: resolved,
    // BUG-2 fix: generatedAt is metadata, not part of deterministic score
    generatedAt: new Date().toISOString(),
    scoringVersion: 4,
    ...(asOf ? { asOf: asOf.toISOString() } : {}),
    lens,
    lensReport,
    scores: {
      artifactsScore,
      momentumScore,
      businessScore,
      overallScore,
      weights: {
        artifacts: artifactsWeight / totalWeight,
        momentum: momentumWeight / totalWeight,
        business: businessWeight / totalWeight,
      },
    },
    // What this run did and did not look at outside the repo.
    verification: {
      ran: Boolean(options.proofs),
      proven: withProof.filter((c) => c.checked?.ok === true).map((c) => c.id),
      failed: withProof.filter((c) => c.checked?.ok === false).map((c) => c.id),
      unconfirmed: withProof.filter((c) => c.checked && c.checked.ok === null).map((c) => c.id),
      notChecked: withProof.filter((c) => !c.checked && c.level === 'shown').map((c) => c.id),
    },
    product,
    status,
    thresholds,
    coverage: { checks },
    momentum: { checks: momentumChecks },
    business: { checks: businessChecks },
    fixDeltas,
    notices,
  };
}

module.exports = { score, buildContext };
