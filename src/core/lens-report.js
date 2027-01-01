'use strict';

/**
 * Investor Lens Report: what companies had in the repo at each round.
 *
 * Pre-seed, seed and Series A lists come from companies scored as they stood
 * shortly before they raised: required means nine in ten or more had it,
 * expected means about half or more did, or that investors at that round ask
 * for it in writing. Series A rests on few companies. The grant list comes
 * from what NLnet, the Sovereign Tech Fund and NSF publish, not from the test
 * set. Sources and numbers: docs/TUNING.md.
 */

const ROUND_CHECKLISTS = {
  'pre-seed': {
    label: 'Pre-Seed',
    checkSize: '$125k - $500k',
    description:
      'Companies at this stage had a clear first sentence, a working product and someone building it every week. Paperwork was rare.',
    required: ['readme-exists', 'readme-oneliner', 'license', 'steady-work', 'recent-pace'],
    expected: [
      'active-team',
      'deployed-url',
      'readme-start',
      'readme-demo',
      'tests',
      'ci',
      'releases',
      'documentation',
      'community-channel',
    ],
    bonus: ['growing-team', 'contributing', 'test-suite', 'audience-customer', 'contact-route', 'hosted-offer', 'roadmap'],
  },
  seed: {
    label: 'Seed',
    checkSize: '$1M - $5.6M',
    description:
      'Companies at this stage had a live product, docs, tests, regular releases and several people committing.',
    required: [
      'readme-exists',
      'readme-oneliner',
      'license',
      'deployed-url',
      'documentation',
      'tests',
      'ci',
      'releases',
      'steady-work',
      'recent-pace',
      'active-team',
    ],
    expected: [
      'growing-team',
      'community-channel',
      'contributing',
      'issue-forms',
      'test-suite',
      'readme-start',
      'readme-demo',
      'security',
      'audience-customer',
    ],
    bonus: ['monetization-clarity', 'hosted-offer', 'contact-route', 'traction-evidence', 'market-evidence', 'roadmap', 'architecture', 'pricing-power', 'recession-resilience', 'tech-enabled-margins'],
  },
  'series-a': {
    label: 'Series A',
    checkSize: '$7M - $25M',
    description:
      'Investors at this stage look for adoption, a growing team and code that survives an audit.',
    required: [
      'readme-exists',
      'readme-oneliner',
      'license',
      'deployed-url',
      'documentation',
      'tests',
      'ci',
      'releases',
      'steady-work',
      'recent-pace',
      'active-team',
      'growing-team',
      'contributing',
      'issue-forms',
    ],
    expected: [
      'community-channel',
      'test-suite',
      'readme-start',
      'readme-demo',
      'security',
      'traction-evidence',
      'monetization-clarity',
      'hosted-offer',
      'audience-customer',
    ],
    bonus: ['architecture', 'market-evidence', 'contact-route', 'roadmap', 'pricing-power', 'recession-resilience', 'tech-enabled-margins', 'contingency-depth'],
  },
  grant: {
    label: 'Grant',
    checkSize: 'varies',
    description:
      'Programs want an open license, a clear public benefit, and a credible plan to do the work and keep it going.',
    required: ['readme-exists', 'readme-oneliner', 'open-license', 'audience-customer'],
    expected: ['roadmap', 'steady-work', 'tests', 'ci', 'security', 'documentation', 'contributing', 'readme-start'],
    bonus: ['traction-evidence', 'active-team', 'community-channel', 'releases', 'issue-forms', 'architecture', 'contingency-depth'],
  },
  unknown: {
    label: 'General',
    checkSize: 'unknown',
    description: 'No funding round inferred. Showing what most companies had before they raised.',
    required: ['readme-exists', 'readme-oneliner', 'license', 'steady-work'],
    expected: [
      'recent-pace',
      'active-team',
      'deployed-url',
      'documentation',
      'readme-start',
      'readme-demo',
      'tests',
      'ci',
      'releases',
      'community-channel',
      'contributing',
    ],
    bonus: ['growing-team', 'test-suite', 'issue-forms', 'security', 'roadmap', 'audience-customer', 'contact-route', 'hosted-offer', 'monetization-clarity'],
  },
};

/**
 * Build a round-specific gap analysis report.
 * @param {string} round - the inferred funding round
 * @param {object} checkResults - { artifacts: [...checks], momentum: [...checks], business: [...checks] }
 * @returns {object} lens report
 */
function buildLensReport(round, checkResults) {
  const checklist = ROUND_CHECKLISTS[round] || ROUND_CHECKLISTS['unknown'];

  // Build a map of check id → pass status
  const allChecks = [
    ...(checkResults.artifacts || []),
    ...(checkResults.momentum || []),
    ...(checkResults.business || []),
  ];
  const checkMap = {};
  for (const c of allChecks) {
    checkMap[c.id] = c;
  }

  // Evaluate each category
  const evaluateCategory = (ids) =>
    ids.filter(id => checkMap[id]?.status !== 'not_applicable' && checkMap[id]?.weight !== 0).map(id => ({ id, pass: checkMap[id]?.pass === true, present: checkMap[id]?.pass === true, status: checkMap[id]?.status || 'missing' }));

  const requiredResults = evaluateCategory(checklist.required);
  const expectedResults = evaluateCategory(checklist.expected);
  const bonusResults = evaluateCategory(checklist.bonus);

  const requiredPassed = requiredResults.filter((r) => r.pass).length;
  const expectedPassed = expectedResults.filter((r) => r.pass).length;
  const bonusPassed = bonusResults.filter((r) => r.pass).length;

  // Round-specific score: required = 60%, expected = 30%, bonus = 10%
  const requiredScore =
    requiredResults.length > 0
      ? (requiredPassed / requiredResults.length) * 60
      : 0;
  const expectedScore =
    expectedResults.length > 0
      ? (expectedPassed / expectedResults.length) * 30
      : 0;
  const bonusScore =
    bonusResults.length > 0
      ? (bonusPassed / bonusResults.length) * 10
      : 0;

  const roundScore =
    Math.round((requiredScore + expectedScore + bonusScore) * 100) / 100;

  // Missing items (sorted: required first, then expected, then bonus)
  const missing = [
    ...requiredResults
      .filter((r) => !r.pass)
      .map((r) => ({ ...r, category: 'required' })),
    ...expectedResults
      .filter((r) => !r.pass)
      .map((r) => ({ ...r, category: 'expected' })),
    ...bonusResults
      .filter((r) => !r.pass)
      .map((r) => ({ ...r, category: 'bonus' })),
  ];

  return {
    round: checklist.label,
    roundKey: round,
    checkSize: checklist.checkSize,
    requiredComplete: requiredPassed === requiredResults.length,
    description: checklist.description,
    roundScore,
    required: {
      total: requiredResults.length,
      passed: requiredPassed,
      items: requiredResults,
    },
    expected: {
      total: expectedResults.length,
      passed: expectedPassed,
      items: expectedResults,
    },
    bonus: {
      total: bonusResults.length,
      passed: bonusPassed,
      items: bonusResults,
    },
    missing,
  };
}

module.exports = { buildLensReport, ROUND_CHECKLISTS };
