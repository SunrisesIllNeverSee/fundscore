'use strict';

const { visibleLines } = require('./evidence');
const { runChecks, pass, fail, fromRow } = require('./checks');
const { history } = require('./git');
const { findDocument, thinReason } = require('./substance');

/**
 * Team and momentum: is this alive, and is anyone else in it?
 * In the test set this part separated companies that raised from projects that
 * did not better than every document put together. See docs/TUNING.md.
 */

const WEEKS = 8;
const COMMITS = 50;
const TEAM = 5;

const fromHistory = (test) => (ctx) => {
  const h = history(ctx);
  return h.available ? test(h, ctx) : fail(h.reason, { status: 'unavailable' });
};
// One founder building alone is a choice, not a fault in the repo.
const unlessSolo = (test) => (ctx) =>
  ctx.lens?.teamMode === 'solo'
    ? fail('Solo founder; more people are not required.', { status: 'not_applicable' })
    : fromHistory(test)(ctx);

const MOMENTUM_CHECKS = [
  {
    id: 'steady-work',
    label: `Worked on most weeks (${WEEKS}+ of the last 13)`,
    weight: 6,
    check: fromHistory((h) =>
      h.activeWeeks >= WEEKS
        ? pass(`${h.activeWeeks} of the last 13 weeks`, `Commits in ${h.activeWeeks} of the last 13 weeks.`)
        : fail(`Commits in ${h.activeWeeks} of the last 13 weeks.`),
    ),
  },
  {
    id: 'recent-pace',
    label: `${COMMITS}+ commits in the last 13 weeks`,
    weight: 5,
    check: fromHistory((h) =>
      h.recentCommits >= COMMITS
        ? pass(`${h.recentCommits} commits`, `${h.recentCommits} commits in the last 13 weeks. More than ${COMMITS} earns nothing extra.`)
        : fail(`${h.recentCommits} commits in the last 13 weeks.`),
    ),
  },
  {
    id: 'active-team',
    label: 'More than one person working on it now',
    weight: 5,
    check: unlessSolo((h) =>
      h.recentPeople >= 2
        ? pass(`${h.recentPeople} people`, `${h.recentPeople} people committed in the last 13 weeks; bots and coding agents not counted.`)
        : fail(`${h.recentPeople} person(s) committed in the last 13 weeks; bots and coding agents not counted.`),
    ),
  },
  {
    id: 'growing-team',
    label: `${TEAM}+ people working on it now`,
    weight: 6,
    check: unlessSolo((h) =>
      h.recentPeople >= TEAM
        ? pass(`${h.recentPeople} people`, `${h.recentPeople} people committed in the last 13 weeks.`)
        : fail(`${h.recentPeople} person(s) committed in the last 13 weeks.`),
    ),
  },
  {
    id: 'community-channel',
    label: 'Somewhere for users to talk (chat or forum)',
    weight: 6,
    check(ctx) {
      const row = visibleLines(ctx).find(
        (r) =>
          !r.fenced &&
          /https?:\/\/(?!(?:www\.)?github\.com\/(?:discord|slack|chat|community|forum)\b|img\.shields\.io)(?:www\.)?(?:discord\.(?:gg|com\/invite)\/|discordapp\.com\/invite|[\w.-]*slack\.[\w.-]+|(?:join-?)?(?:discord|slack|chat|community|forum|discuss|discourse)\.[\w-]+\.\w+|gitter\.im\/|matrix\.to\/|t\.me\/|[\w.-]*zulipchat\.com|discourse\.|github\.com\/[\w.-]+\/[\w.-]+\/discussions|[\w.-]+\/(?:discord|slack|chat|community|forum)(?=[)\s"'/?#]|$))/i.test(r.text),
      );
      return row ? fromRow(row, 'Community channel linked; not opened.') : fail('No chat, forum or discussions link in the README.');
    },
  },
  {
    id: 'contributing',
    label: 'Tells others how to contribute',
    weight: 5,
    check(ctx) {
      const { found, thin } = findDocument(ctx, ['CONTRIBUTING.md', '.github/CONTRIBUTING.md', 'docs/CONTRIBUTING.md', 'CONTRIBUTING.rst']);
      return found ? pass(found, `Found ${found}.`) : fail(thin ? thinReason(thin) : 'No CONTRIBUTING.md found.');
    },
  },
  {
    id: 'issue-forms',
    label: 'Issue or pull request templates',
    weight: 4,
    check(ctx) {
      const file = ctx.files.find(
        (f) => /^\.github[\\/](?:ISSUE_TEMPLATE(?:[\\/].+|\.\w+)|PULL_REQUEST_TEMPLATE(?:[\\/].+|\.\w+))$/i.test(f) && /\w/.test(ctx.readFile(f) || ''),
      );
      return file ? pass(file, 'Templates for incoming issues or pull requests.') : fail('No issue or pull request template.');
    },
  },
];

function computeMomentum(ctx, overrides = {}) {
  return runChecks(MOMENTUM_CHECKS, ctx, overrides.weights || {}, overrides.required || {});
}

module.exports = { computeMomentum, MOMENTUM_CHECKS };
