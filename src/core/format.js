'use strict';

const PARTS = [
  ['artifacts', 'Product and trust', 'coverage'],
  ['momentum', 'Team and momentum', 'momentum'],
  ['business', 'Business', 'business'],
];

const tableIcon = (c) =>
  c.status === 'not_applicable' ? 'N/A' : c.status === 'unavailable' ? 'Unknown' : c.pass ? '✅' : c.required ? '❌' : '⚠️';

/**
 * Format a fundscore report as a Markdown string.
 * @param {object} report
 * @returns {string}
 */
function toMarkdown(report) {
  const {
    lens,
    lensReport,
    scores,
    status,
    generatedAt,
    fixDeltas,
  } = report;

  const statusEmoji =
    status === 'pass' ? '✅' : status === 'warn' ? '⚠️' : '❌';
  const lines = [];

  lines.push('## 🔥 Fundscore — Investor Readiness Report');
  lines.push('');
  lines.push(`> Generated: ${generatedAt}`);
  lines.push('');
  lines.push('---');
  lines.push('');

  // Headline score
  lines.push(
    `### ${statusEmoji} Overall Score: **${scores.overallScore}/100**`,
    ...(report.product?.present === false ? ['', `> ❌ ${report.product.reason}`] : []),
  );
  lines.push('');
  lines.push(
    '> ⚠️ **Asterisk:** This is a snapshot of repo-readiness signals, not a business valuation. The score reflects what your repo communicates, not what your business is.',
  );
  lines.push('');
  lines.push('> Scoring model v' + (report.scoringVersion || 1) + '; documented claims are not verified; unavailable checks are not assumed to pass.');
  lines.push('');
  lines.push('| Dimension | Score | Weight |');
  lines.push('|-----------|-------|--------|');
  for (const [key, label] of PARTS)
    lines.push(`| ${label} | ${scores[key + 'Score'].toFixed(1)}/100 | ${Math.round(scores.weights[key] * 100)}% |`);
  lines.push('');

  // Investor lens
  lines.push('### 🔍 Investor Lens (inferred or configured)');
  lines.push('');
  lines.push('| Field | Value | Source |');
  lines.push('|-------|-------|--------|');
  lines.push(`| Round | ${lens.round} | ${lens.confidence.round} |`);
  lines.push(`| Check Size | ${lens.checkSize} | ${lens.confidence.checkSize || 'default'} |`);
  lines.push(`| Team Mode | ${lens.teamMode} | ${lens.confidence.teamMode} |`);
  lines.push(`| NAICS | ${lens.naics} | ${lens.confidence.naics} |`);
  lines.push('');

  // Round-specific report
  if (lensReport) {
    lines.push(
      `### 📊 Round-Specific Report: ${lensReport.round} (${lensReport.roundScore}/100)`,
    );
    lines.push('');
    lines.push(`> ${lensReport.description}`);
    lines.push('');
    lines.push(`> Typical size of this round (published medians, not your check size): ${lensReport.checkSize}`);
    lines.push('');

    const catLine = (label, data) => {
      if (data.total === 0) return null;
      const items = data.items.map(i => (i.pass ? '✅ ' : '❌ ') + i.id).join('; ');
      return `| ${label} | ${data.passed}/${data.total} | ${items} |`;
    };

    lines.push('| Category | Passed | Items |');
    lines.push('|----------|--------|-------|');
    const reqLine = catLine('Required', lensReport.required);
    const expLine = catLine('Expected', lensReport.expected);
    const bonLine = catLine('Bonus', lensReport.bonus);
    if (reqLine) lines.push(reqLine);
    if (expLine) lines.push(expLine);
    if (bonLine) lines.push(bonLine);
    lines.push('');
  }

  for (const [key, label, field] of PARTS) {
    lines.push(`### ${label}${key === 'business' ? ' (documented claims, not verified)' : ''}`);
    lines.push('');
    lines.push('| # | Check | Weight | Status | Notes |');
    lines.push('|---|-------|--------|--------|-------|');
    report[field].checks.forEach((c, i) => {
      const evidence = c.evidenceDetails?.length
        ? c.evidenceDetails.map((e) => e.file + ':' + e.line).join(', ')
        : c.evidence.length ? c.evidence.join(', ') : '—';
      lines.push(`| ${i + 1} | ${c.label} | ${c.weight} | ${tableIcon(c)} | ${c.reason} \`${evidence}\` |`);
    });
    lines.push('');
  }

  for (const notice of report.notices || []) lines.push(`> ${notice}`, '');

  // Fix recommendations with score deltas
  const fixes = (fixDeltas || []).filter((f) => f.actionable !== false);
  const slow = (fixDeltas || []).filter((f) => f.actionable === false);
  if (fixes.length > 0) {
    lines.push('### 📌 Recommended Fixes (isolated score impact, other checks unchanged)');
    lines.push('');
    fixes.slice(0, 10).forEach((f, i) => {
      lines.push(`${i + 1}. **${f.label}** (+${f.delta} pts) — ${f.reason}`);
    });
    lines.push('');
  }
  if (slow.length > 0) {
    lines.push(`**Takes people and weeks:** ${slow.map((f) => `${f.label} (+${f.delta} pts)`).join('; ')}.`);
    lines.push('');
  }

  lines.push('---');
  lines.push(
    '_Powered by [fundscore](https://github.com/SunrisesIllNeverSee/fundscore) — Lighthouse for repos. Deterministic, no LLM, no external APIs._',
  );

  return lines.join('\n');
}

/**
 * Format a short summary suitable for terminal stdout.
 * @param {object} report
 * @returns {string}
 */
function toSummary(report) {
  const { scores, status, lensReport } = report;
  const statusLabel =
    status === 'pass' ? '✅ PASS' : status === 'warn' ? '⚠️  WARN' : '❌ FAIL';
  const scored = (checks) => checks.filter((c) => c.weight > 0 && c.status !== 'not_applicable');
  const line = (label, key, checks) =>
    `  ${label.padEnd(9)}: ${scores[key].toFixed(1)}/100  (${scored(checks).filter((c) => c.pass).length}/${scored(checks).length} checks)`;

  const lines = [
    `fundscore ${statusLabel}`,
    `  Overall  : ${scores.overallScore}/100`,
    ...(report.product?.present === false
      ? ['  Product  : none found, score capped']
      : []),
    line('Product', 'artifactsScore', report.coverage.checks),
    line('Momentum', 'momentumScore', report.momentum.checks),
    line('Business', 'businessScore', report.business.checks),
  ];
  if (report.momentum.checks.some((c) => c.status === 'unavailable'))
    lines.push('  Git history is not available here, so team and activity earn nothing. Run on a full clone.');

  if (lensReport) {
    lines.push(
      `  Round    : ${lensReport.round} → ${lensReport.roundScore}/100  (typical round: ${lensReport.checkSize})`,
    );
  }

  // Top fixes with score deltas
  const fixes = (report.fixDeltas || []).filter((f) => f.actionable !== false);
  if (fixes.length > 0) {
    lines.push('');
    lines.push('  Top fixes (by score impact):');
    fixes.slice(0, 5).forEach((f) => {
      lines.push(`    +${f.delta.toFixed(1)} pts  ${f.label}`);
    });
  }

  for (const notice of report.notices || []) lines.push('', `  Note: ${notice}`);

  return lines.join('\n');
}

module.exports = { toMarkdown, toSummary };
