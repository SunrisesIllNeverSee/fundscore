'use strict';

const { execFileSync } = require('child_process');

const DAY = 86400;

// Automation commits on its own schedule, and a coding agent is a tool someone
// on the team is using. Neither is a person on the team.
const AUTOMATION =
  /\[bot\]|\bbot\b|dependabot|renovate|github-actions|semantic-release|greenkeeper|snyk|weblate|crowdin/i;
// Whole names only: people are called Devin, Jules and Claude too.
const AGENT_NAME =
  /^(?:claude(?: code| (?:opus|sonnet|haiku|fable).*)?|codex|(?:github )?copilot|cursor(?: ?agent)?|devin ai|openhands|aider|google jules|gemini(?: cli)?)$/i;
const AGENT_EMAIL = /noreply@anthropic\.com|cursoragent@|copilot@github|codex@openai|openhands@/i;

const isPerson = ({ name, email }) =>
  !AUTOMATION.test(name) && !AUTOMATION.test(email) && !AGENT_NAME.test(name) && !AGENT_EMAIL.test(email);

function git(repoRoot, args) {
  return execFileSync('git', args, {
    cwd: repoRoot,
    encoding: 'utf8',
    timeout: 20000,
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

/**
 * One person often commits under several names and addresses. Join them across
 * the whole history, then count how many of them appear in `subset`.
 */
function countPeople(commits, subset = commits) {
  const parent = new Map();
  const root = (k) => {
    while (parent.get(k) !== k) k = parent.get(k);
    return k;
  };
  const nameKey = (c) => 'n:' + c.name.toLowerCase();
  for (const c of commits) {
    const email = 'e:' + c.email.toLowerCase();
    for (const k of [nameKey(c), email]) if (!parent.has(k)) parent.set(k, k);
    parent.set(root(nameKey(c)), root(email));
  }
  return new Set(subset.map((c) => root(nameKey(c)))).size;
}

/**
 * Commits reachable from HEAD, read once per run.
 * @param {string} repoRoot
 * @param {Date} [asOf] - count windows back from this date instead of now
 * @returns {{available: boolean, reason?: string}|object}
 */
function readHistory(repoRoot, asOf) {
  const now = Math.floor((asOf ? asOf.getTime() : Date.now()) / 1000);
  let log;
  try {
    // A folder inside some other repo must not borrow that repo's history.
    if (git(repoRoot, ['rev-parse', '--show-prefix']) !== '')
      return { available: false, reason: 'Not the root of a Git repository; history unavailable.' };
    if (git(repoRoot, ['rev-parse', '--is-shallow-repository']) === 'true')
      return { available: false, reason: 'Shallow Git history; run on a full clone to count this.' };
    log = git(repoRoot, ['log', '--format=%ct%x09%ae%x09%an', 'HEAD']);
  } catch {
    return { available: false, reason: 'No readable Git history here.' };
  }
  const commits = log
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [time, email, name] = line.split('\t');
      return { time: Number(time), email: email || '', name: name || '' };
    })
    .filter((c) => c.time <= now);
  const human = commits.filter(isPerson);
  const recent = human.filter((c) => c.time > now - 91 * DAY);
  let tags = [];
  try {
    tags = git(repoRoot, ['tag', '--merged', 'HEAD'])
      .split('\n')
      .filter((t) => /(?:^|[^\d])\d+\.\d+(?:\.\d+)?(?:[-+.].*)?$/.test(t));
  } catch {
    /* no tags to read */
  }
  return {
    available: true,
    total: human.length,
    recentCommits: recent.length,
    activeWeeks: new Set(recent.map((c) => Math.floor((now - c.time) / (7 * DAY)))).size,
    recentPeople: countPeople(human, recent),
    people: countPeople(human),
    versionTags: tags,
  };
}

/** History for this run, read on first use. */
function history(ctx) {
  if (!ctx.history) ctx.history = readHistory(ctx.repoRoot, ctx.asOf);
  return ctx.history;
}

module.exports = { readHistory, history, countPeople, isPerson };
