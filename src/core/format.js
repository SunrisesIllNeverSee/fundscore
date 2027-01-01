'use strict';

const PARTS = [
  ['artifacts', 'Product and trust', 'coverage'],
  ['momentum', 'Team and momentum', 'momentum'],
  ['business', 'Business', 'business'],
];

const LEVELS = { proven: '✅ Proven', shown: '🔎 Shown, not proven', partial: '🟡 Part way', said: '💬 Only said', missing: '⚠️ Missing' };

const tableIcon = (c) =>
  c.status === 'not_applicable' ? 'N/A' : c.status === 'unavailable' ? 'Unknown' : c.level === 'missing' && c.required ? '❌ Missing' : LEVELS[c.level];

/** What one improvement asks for: run the check, or go and make the proof. */
const nextStep = (f) => (f.verifiable ? 'The proof may already be there: run with --verify.' : f.proof || '');

/** One line on what was looked at outside the repo. */
function verificationLine({ verification: v }) {
  if (!v.ran)
    return v.notChecked.length
      ? `Nothing outside the repo was opened. ${v.notChecked.length} check(s) point to proof there; --verify goes and looks.`
      : 'Nothing outside the repo was opened.';
  const list = (label, ids) => (ids.length ? ` ${label}: ${ids.join(', ')}.` : '');
  return `Looked outside the repo.${list('Proven', v.proven)}${list('Did not hold up', v.failed)}${list('Could not be confirmed', v.unconfirmed)}`;
}

const points = (c) => `${Math.round(c.weight * c.credit * 10) / 10} of ${c.weight}`;

/** "Improve my score" as Markdown: missing proof, biggest gain first. */
function improvementLines(report, limit = Infinity) {
  const fixes = report.fixDeltas.filter((f) => f.actionable);
  const slow = report.fixDeltas.filter((f) => !f.actionable);
  const lines = [];
  if (fixes.length) {
    lines.push('### 📌 Improve my score', '', '_The proof that is missing, biggest gain first. Points assume the proof checks out and nothing else changes._', '');
    fixes.slice(0, limit).forEach((f, i) => lines.push(`${i + 1}. **${f.label}** (+${f.delta} pts). ${nextStep(f)} _Now: ${f.reason}_`));
    lines.push('');
  }
  if (slow.length) lines.push(`**Takes people and weeks:** ${slow.map((f) => `${f.label} (+${f.delta} pts)`).join('; ')}.`, '');
  return lines;
}

/** The same list for a terminal: what `fundscore improve` prints. */
function toImprovements(report) {
  const fixes = report.fixDeltas.filter((f) => f.actionable);
  const slow = report.fixDeltas.filter((f) => !f.actionable);
  const row = (f) => [`  +${f.delta.toFixed(1).padStart(4)}  ${f.label}`, `         now: ${f.reason}`, `         do:  ${nextStep(f)}`];
  return [
    `fundscore improve: ${report.scores.overallScore}/100 now`,
    `  ${verificationLine(report)}`,
    '',
    ...(fixes.length ? ['  Missing proof, biggest gain first', '', ...fixes.flatMap(row)] : ['  Nothing left to prove.']),
    ...(slow.length ? ['', '  Takes people and weeks', ...slow.map((f) => `  +${f.delta.toFixed(1).padStart(4)}  ${f.label} (${f.reason})`)] : []),
  ].join('\n');
}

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
  lines.push('> Scoring model v' + (report.scoringVersion || 1) + '. A claim earns a third of a check, something to look at earns two thirds, and only proof earns it all. ' + verificationLine(report));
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

  for (const [, label, field] of PARTS) {
    lines.push(`### ${label}`);
    lines.push('');
    lines.push('| # | Check | Points | Evidence | Notes |');
    lines.push('|---|-------|--------|----------|-------|');
    report[field].checks.forEach((c, i) => {
      const evidence = c.evidenceDetails?.length
        ? c.evidenceDetails.map((e) => e.file + ':' + e.line).join(', ')
        : c.evidence.length ? c.evidence.join(', ') : '—';
      lines.push(`| ${i + 1} | ${c.label} | ${points(c)} | ${tableIcon(c)} | ${c.reason} \`${evidence}\` |`);
    });
    lines.push('');
  }

  for (const notice of report.notices || []) lines.push(`> ${notice}`, '');

  lines.push(...improvementLines(report, 10));

  lines.push('---');
  lines.push(
    '_Powered by [fundscore](https://github.com/SunrisesIllNeverSee/fundscore) — Lighthouse for repos. No LLM. Deterministic; nothing outside the repo is opened unless you ask with --verify._',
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
    `  ${label.padEnd(9)}: ${scores[key].toFixed(1)}/100  (${scored(checks).filter((c) => c.level === 'proven').length} proven, ${scored(checks).filter((c) => ['shown', 'partial', 'said'].includes(c.level)).length} in part, ${scored(checks).filter((c) => c.level === 'missing').length} missing)`;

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

  lines.push(`  Outside  : ${verificationLine(report)}`);

  // Improve my score: the biggest gains
  const fixes = report.fixDeltas.filter((f) => f.actionable);
  if (fixes.length > 0) {
    lines.push('', '  Improve my score (`fundscore improve` lists everything):');
    fixes.slice(0, 5).forEach((f) => lines.push(`    +${f.delta.toFixed(1)} pts  ${f.label}: ${nextStep(f)}`));
  }

  for (const notice of report.notices || []) lines.push('', `  Note: ${notice}`);

  return lines.join('\n');
}

module.exports = { toMarkdown, toSummary, toImprovements };
