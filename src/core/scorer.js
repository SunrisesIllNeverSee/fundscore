'use strict';

const fs = require('fs');
const path = require('path');
const { readFile, findFile, listFiles, loadOverrides } = require('./loader');
const { inferLens } = require('./lens');
const { runRubric } = require('./rubric');
const { computeBusiness } = require('./business');
const { computeQuality } = require('./quality');
const { buildLensReport } = require('./lens-report');
const { findProduct, SCORE_CAP_WITHOUT_PRODUCT } = require('./substance');

/**
 * Default scoring weights (0-100 scale).
 * Three dimensions: artifacts, business viability, quality.
 */
const DEFAULT_WEIGHTS = { artifacts: 0.5, business: 0.3, quality: 0.2 };

/**
 * Default thresholds (0-100 scale).
 */
const DEFAULT_THRESHOLDS = { warn: 50, fail: 30 };

/**
 * Build the check context used by all scoring modules.
 * @param {string} repoRoot
 * @param {string[]} files
 * @returns {object}
 */
function buildContext(repoRoot, files) {
  return {
    repoRoot,
    files,
    readFile: (f) => readFile(repoRoot, f),
    findFile: (f) => findFile(repoRoot, f),
  };
}

/**
 * Score a repository and return a structured report.
 * @param {string} repoRoot - absolute path to repo root
 * @returns {object} report
 */
function score(repoRoot) {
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
  const ctx = buildContext(resolved, files);

  // Lens inference
  const textBlobs = [
    readFile(resolved, 'README.md'),
    readFile(resolved, 'FUNDING.md'),
    readFile(resolved, 'ROADMAP.md'),
    readFile(resolved, 'docs/FUNDING.md'),
    readFile(resolved, 'docs/ROADMAP.md'),
  ];
  const lens = inferLens(textBlobs, overrides);
  ctx.lens = lens;

  // Dimension 1: Artifacts (coverage)
  const { score: artifactsScore, checks } = runRubric(ctx, overrides);

  // Dimension 2: Business viability (investor signal communication)
  const { score: businessScore, checks: businessChecks } = computeBusiness(
    ctx,
    overrides,
  );

  // Dimension 3: Quality (heuristic text properties)
  const { qualityScore, dimensions } = computeQuality(ctx);

  // Weights (configurable via overrides)
  const weightOverrides = (overrides && overrides.scoring) || {};
  const artifactsWeight =
    weightOverrides.artifactsWeight !== undefined
      ? Number(weightOverrides.artifactsWeight)
      : DEFAULT_WEIGHTS.artifacts;
  const businessWeight =
    weightOverrides.businessWeight !== undefined
      ? Number(weightOverrides.businessWeight)
      : DEFAULT_WEIGHTS.business;
  const qualityWeight =
    weightOverrides.qualityWeight !== undefined
      ? Number(weightOverrides.qualityWeight)
      : DEFAULT_WEIGHTS.quality;

  const totalWeight = artifactsWeight + businessWeight + qualityWeight;
  if (![artifactsWeight, businessWeight, qualityWeight].every(w => Number.isFinite(w) && w >= 0) || totalWeight <= 0) throw new Error('Invalid scoring weights');
  const uncappedScore =
    Math.round(
      ((artifactsScore * artifactsWeight +
        businessScore * businessWeight +
        qualityScore * qualityWeight) /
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
    [...checks, ...businessChecks].some(c => c.required && c.weight > 0 && !c.pass && c.status !== 'not_applicable') ? 'fail' :
    overallScore >= thresholds.warn
      ? 'pass'
      : overallScore >= thresholds.fail
        ? 'warn'
        : 'fail';

  // Investor lens report (round-specific gap analysis)
  const lensReport = buildLensReport(lens.round, {
    artifacts: checks,
    business: businessChecks,
  });

  // Score deltas for missing items
  const fixDeltas = [[checks, artifactsWeight], [businessChecks, businessWeight]].flatMap(([group, dimensionWeight]) => {
    const applicable = group.filter(c => c.status !== 'not_applicable' && c.weight > 0);
    const denominator = applicable.reduce((sum, c) => sum + c.weight, 0);
    if (!denominator || !dimensionWeight) return [];
    return applicable.filter(c => !c.pass && c.status !== 'unavailable').map(c => ({
      id: c.id, label: c.label,
      delta: Math.round(c.weight / denominator * dimensionWeight / totalWeight * 10000) / 100,
      reason: c.reason,
    }));
  });
  if (!product.present) {
    fixDeltas.push({
      id: 'product-present', label: 'Repo contains a product (source code or a body of content)',
      delta: Math.round((uncappedScore - overallScore) * 100) / 100,
      reason: product.reason,
    });
  }
  fixDeltas.sort((a, b) => b.delta - a.delta);

  return {
    repoRoot: resolved,
    // BUG-2 fix: generatedAt is metadata, not part of deterministic score
    generatedAt: new Date().toISOString(),
    scoringVersion: 2,
    lens,
    lensReport,
    scores: {
      artifactsScore,
      businessScore,
      qualityScore,
      overallScore,
      weights: {
        artifacts: artifactsWeight / totalWeight,
        business: businessWeight / totalWeight,
        quality: qualityWeight / totalWeight,
      },
    },
    product,
    status,
    thresholds,
    coverage: { checks },
    business: { checks: businessChecks },
    quality: { dimensions },
    fixDeltas,
  };
}

module.exports = { score };
