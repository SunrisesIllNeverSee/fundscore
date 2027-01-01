'use strict';

/**
 * How much of a check's points each level of evidence earns.
 *
 * said     the repo says so and shows nothing for it
 * shown    there is something to look at, such as a link or a price, but
 *          nobody has looked
 * partial  proven, but less of it than earns everything; earns the square of
 *          its share, so half way is a quarter of the points
 * proven   the proof was seen: a file or commit in the repo, or a page,
 *          package or chat that answered when --verify asked
 *
 * Where the two fractions come from: docs/TUNING.md.
 */
const CREDIT = { missing: 0, said: 1 / 3, shown: 2 / 3, proven: 1 };

const build = (level) => (evidence, reason, extra = {}) => ({ level, evidence: [].concat(evidence), reason, ...extra });
const proven = build('proven');
const shown = build('shown');
const said = build('said');
const missing = (reason, extra = {}) => ({ level: 'missing', evidence: [], reason, ...extra });

/** Something that can be counted, part of the way to what earns everything. */
const partly = (share, evidence, reason, extra = {}) => {
  if (share >= 1) return proven(evidence, reason, extra);
  return share > 0 ? { level: 'partial', credit: share ** 2, evidence: [].concat(evidence), reason, ...extra } : missing(reason, extra);
};

/** File, line and text of a row, for the report. */
const at = (row) => ({
  evidence: [row.file],
  evidenceDetails: [{ file: row.file, line: row.line, excerpt: String(row.url || row.text).slice(0, 240) }],
});

/**
 * Lay what --verify found over an offline result.
 * ok true: proven. ok false: looked at and not there, so only the claim is
 * left. ok null: no answer either way, so the level stays as it was.
 */
function applyProof(result, proof) {
  if (!proof || result.level === 'proven' || result.status === 'not_applicable') return result;
  const checked = { ok: proof.ok, detail: proof.detail };
  if (proof.ok === true) return { ...result, level: 'proven', credit: 1, reason: proof.detail, checked };
  if (proof.ok === false && result.level === 'shown') return { ...result, level: 'said', reason: proof.detail, checked };
  return { ...result, reason: [result.reason, proof.detail].filter(Boolean).join(' '), checked };
}

/**
 * Run a list of checks and return per-check results plus a 0-100 score.
 * Each check: { id, label, weight, required, proof, check(ctx) }, where proof
 * says what would earn full points. ctx.proofs holds what --verify found.
 */
function runChecks(definitions, ctx, weights = {}, required = {}) {
  let total = 0;
  let earned = 0;
  const checks = definitions.map((def) => {
    const weight = Number(weights[def.id] ?? def.weight);
    if (!Number.isFinite(weight) || weight < 0) throw new Error('Invalid check weight: ' + def.id);
    let result;
    try {
      result = def.check(ctx);
    } catch (err) {
      result = missing(`Check error: ${err.message}`);
    }
    result = applyProof(result, ctx.proofs?.[def.id]);
    const credit = result.credit ?? CREDIT[result.level];
    if (result.status !== 'not_applicable') {
      total += weight;
      earned += weight * credit;
    }
    return {
      id: def.id,
      label: def.label,
      weight,
      required: Boolean(required[def.id] ?? def.required),
      // Something is there to look at, proven or not.
      pass: result.level === 'shown' || result.level === 'proven',
      level: result.level,
      credit: Math.round(credit * 100) / 100,
      status: result.status || result.level,
      evidence: result.evidence || [],
      evidenceDetails: result.evidenceDetails || [],
      reason: result.reason || '',
      ...(credit < 1 && def.proof ? { proof: def.proof } : {}),
      ...(result.probes?.length ? { probes: result.probes } : {}),
      ...(result.checked ? { checked: result.checked } : {}),
    };
  });
  return { score: total > 0 ? Math.round((earned / total) * 10000) / 100 : 0, checks };
}

module.exports = { CREDIT, runChecks, proven, shown, said, missing, partly, at };
