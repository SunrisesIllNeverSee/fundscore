'use strict';

const { visibleLines } = require('./evidence');
const { runChecks, proven, shown, said, missing, partly, at } = require('./checks');
const { history } = require('./git');
const { findDocument, hasSection, thinReason } = require('./substance');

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
  return h.available ? test(h, ctx) : missing(h.reason, { status: 'unavailable' });
};
// One founder building alone is a choice, not a fault in the repo.
const unlessSolo = (test) => (ctx) =>
  ctx.lens?.teamMode === 'solo'
    ? missing('Solo founder; more people are not required.', { status: 'not_applicable' })
    : fromHistory(test)(ctx);

const CHANNEL =
  /https?:\/\/(?!(?:www\.)?github\.com\/(?:discord|slack|chat|community|forum)\b|img\.shields\.io)(?:www\.)?(?:discord\.(?:gg|com\/invite)\/|discordapp\.com\/invite|[\w.-]*slack\.[\w.-]+|(?:join-?)?(?:discord|slack|chat|community|forum|discuss|discourse)\.[\w-]+\.\w+|gitter\.im\/|matrix\.to\/|t\.me\/|[\w.-]*zulipchat\.com|discourse\.|github\.com\/[\w.-]+\/[\w.-]+\/discussions|[\w.-]+\/(?:discord|slack|chat|community|forum)(?=[)\s"'/?#]|$))[^\s)<>"'\]`]*/i;
const INVITE = /(?:discord\.gg|discord(?:app)?\.com\/invite)\/([\w-]+)/i;

const MOMENTUM_CHECKS = [
  {
    id: 'steady-work',
    label: `Worked on most weeks (${WEEKS}+ of the last 13)`,
    weight: 6,
    proof: `Commit real work in ${WEEKS} or more of the last 13 weeks.`,
    check: fromHistory((h) =>
      partly(h.activeWeeks / WEEKS, `${h.activeWeeks} of the last 13 weeks`, `Commits in ${h.activeWeeks} of the last 13 weeks.`),
    ),
  },
  {
    id: 'recent-pace',
    label: `${COMMITS}+ commits in the last 13 weeks`,
    weight: 5,
    proof: 'Keep building. Splitting commits to reach a number shows up in the history.',
    check: fromHistory((h) =>
      partly(h.recentCommits / COMMITS, `${h.recentCommits} commits`, `${h.recentCommits} commits in the last 13 weeks. More than ${COMMITS} earns nothing extra.`),
    ),
  },
  {
    id: 'active-team',
    label: 'More than one person working on it now',
    weight: 5,
    proof: 'A second person committing. If you build alone, set lens.teamMode: solo and this no longer applies.',
    check: unlessSolo((h) => {
      const reason = `${h.recentPeople} person(s) committed in the last 13 weeks; bots and coding agents not counted.`;
      return h.recentPeople >= 2 ? proven(`${h.recentPeople} people`, reason) : missing(reason);
    }),
  },
  {
    id: 'growing-team',
    label: `${TEAM}+ people working on it now`,
    weight: 6,
    proof: `${TEAM} people committing. If you build alone, set lens.teamMode: solo and this no longer applies.`,
    // One person is not part of a team, so the count starts at the second.
    check: unlessSolo((h) =>
      partly((h.recentPeople - 1) / (TEAM - 1), `${h.recentPeople} people`, `${h.recentPeople} person(s) committed in the last 13 weeks.`),
    ),
  },
  {
    id: 'community-channel',
    label: 'Somewhere for users to talk (chat or forum)',
    weight: 6,
    proof: 'Open a chat, forum or GitHub Discussions, and link it in the README.',
    check(ctx) {
      const rows = visibleLines(ctx).filter((r) => !r.fenced);
      const row = rows.find((r) => CHANNEL.test(r.text));
      if (row) {
        const url = row.text.match(CHANNEL)[0];
        const invite = url.match(INVITE);
        return shown(row.file, 'Community channel linked; not opened.', {
          ...at({ ...row, url }),
          probes: [invite ? { type: 'discord', code: invite[1] } : { type: 'page', url, expect: 'page' }],
        });
      }
      const word = rows.find((r) => /\b(?:join (?:us|our)|our (?:community|discord|slack|forum)|discord|slack community)\b/i.test(r.text));
      return word
        ? said(word.file, 'A community is mentioned, with no link to it.', at(word))
        : missing('No chat, forum or discussions link in the README.');
    },
  },
  {
    id: 'contributing',
    label: 'Tells others how to contribute',
    weight: 5,
    proof: 'Add a CONTRIBUTING.md: how to set up, test and send a change.',
    check(ctx) {
      const { found, thin } = findDocument(ctx, ['CONTRIBUTING.md', '.github/CONTRIBUTING.md', 'docs/CONTRIBUTING.md', 'CONTRIBUTING.rst']);
      if (found) return proven(found, `Found ${found}.`);
      if (hasSection(ctx.readFile('README.md') || '', /contribut/i))
        return said('README.md', 'The README has a contributing section, but there is no guide to follow.');
      return missing(thin ? thinReason(thin) : 'No CONTRIBUTING.md found.');
    },
  },
  {
    id: 'issue-forms',
    label: 'Issue or pull request templates',
    weight: 4,
    proof: 'Add an issue or pull request template under .github/.',
    check(ctx) {
      const file = ctx.files.find(
        (f) => /^\.github[\\/](?:ISSUE_TEMPLATE(?:[\\/].+|\.\w+)|PULL_REQUEST_TEMPLATE(?:[\\/].+|\.\w+))$/i.test(f) && /\w/.test(ctx.readFile(f) || ''),
      );
      return file ? proven(file, 'Templates for incoming issues or pull requests.') : missing('No issue or pull request template.');
    },
  },
];

function computeMomentum(ctx, overrides = {}) {
  return runChecks(MOMENTUM_CHECKS, ctx, overrides.weights || {}, overrides.required || {});
}

module.exports = { computeMomentum, MOMENTUM_CHECKS };
