'use strict';

/**
 * Run a list of checks and return per-check results plus a 0-100 score.
 * Each check: { id, label, weight, required, check(ctx) -> { pass, evidence, reason, ... } }
 */
function runChecks(definitions, ctx, weights = {}, required = {}) {
  const checks = definitions.map((def) => {
    const weight = weights[def.id] !== undefined ? Number(weights[def.id]) : def.weight;
    if (!Number.isFinite(weight) || weight < 0) throw new Error('Invalid check weight: ' + def.id);
    let result;
    try {
      result = def.check(ctx);
    } catch (err) {
      result = { pass: false, reason: `Check error: ${err.message}` };
    }
    return {
      id: def.id,
      label: def.label,
      weight,
      required: required[def.id] !== undefined ? Boolean(required[def.id]) : Boolean(def.required),
      pass: result.pass,
      status: result.status || (result.pass ? 'present' : 'missing'),
      evidence: result.evidence || [],
      evidenceDetails: result.evidenceDetails || [],
      reason: result.reason || '',
    };
  });
  const total = checks.reduce((s, c) => s + (c.status === 'not_applicable' ? 0 : c.weight), 0);
  const earned = checks.reduce((s, c) => s + (c.pass ? c.weight : 0), 0);
  return { score: total > 0 ? Math.round((earned / total) * 10000) / 100 : 0, checks };
}

const pass = (evidence, reason, extra = {}) => ({ pass: true, evidence: [].concat(evidence), reason, ...extra });
const fail = (reason, extra = {}) => ({ pass: false, evidence: [], reason, ...extra });
const fromRow = (row, reason) =>
  pass(row.file, reason, {
    evidenceDetails: [{ file: row.file, line: row.line, excerpt: String(row.url || row.text).slice(0, 240) }],
  });

module.exports = { runChecks, pass, fail, fromRow };
