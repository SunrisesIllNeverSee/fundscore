# fundscore — Lighthouse for repos

**Deterministic investor-readiness scoring for GitHub repositories.** A no-LLM CLI tool and GitHub Action that scores your repo 0-100 on three parts (product and trust, team and momentum, business) and tells you exactly what to fix and by how much.

**Tuned on real raises.** We scored 175 companies as their repos stood before they raised, and 296 projects with no raise found. On 147 repos it had never seen, a company that raised scored above one that did not **96% of the time**; on the harder set held back earlier, **89%**. [Method, sources and limits](docs/TUNING.md).

**Pays for proof, not for claims.** Saying it earns a third of the points, something to look at earns two thirds, and proof earns them all. `--verify` goes and looks, and `fundscore improve` lists what is missing.

> ⚠️ **Asterisk:** The score is a snapshot of repo-readiness signals, not a business valuation. It reflects what your repo _communicates_, not what your business _is_. The value compounds over time — score history is a track record that can't be backdated.

<div align="center">

[![license](https://img.shields.io/badge/license-MIT-green.svg?style=flat-square)](./LICENSE)
[![platform](https://img.shields.io/badge/platform-node-grey.svg?style=flat-square)](https://nodejs.org)
[![npm](https://img.shields.io/npm/v/fundscore.svg?style=flat-square&color=gold)](https://www.npmjs.com/package/fundscore)
[![MCP](https://img.shields.io/badge/MCP-server-purple.svg?style=flat-square)](https://modelcontextprotocol.io)

</div>

---

## What it does

```
fundscore ✅ PASS
  Overall  : 60.24/100
  Product  : 85.1/100  (11 proven, 3 in part, 2 missing)
  Momentum : 54.0/100  (4 proven, 0 in part, 3 missing)
  Business : 22.9/100  (0 proven, 6 in part, 4 missing)
  Round    : General → 87.88/100  (typical round: unknown)
  Outside  : Nothing outside the repo was opened. 4 check(s) point to proof there; --verify goes and looks.

  Improve my score (`fundscore improve` lists everything):
    +6.5 pts  Somewhere for users to talk (chat or forum): Open a chat, forum or GitHub Discussions, and link it in the README.
    +2.5 pts  How it makes money is stated (prices, paid or enterprise version): Link a pricing page that shows a price.
    +2.5 pts  A way to reach the people behind it (their own email or a booking link): Give an email at a working domain, or a booking or contact page that opens.
    +2.1 pts  Says where it is going (roadmap): Write down what comes next, in ROADMAP.md or a README section.
    +1.7 pts  A version people can sign up for (hosted, cloud or app): Link the page where people sign up or start using it, and make sure it opens.
```

Three parts, scored 0-100:

| Part | What it measures | Weight |
| --- | --- | --- |
| **Product and trust** | Can people use it, and does the code hold up? (16 checks: README, live site, docs, tests, CI, security, releases, license, roadmap) | 40% |
| **Team and momentum** | Is it alive, and is anyone else in it? (7 checks: steady weeks, pace, people, a place to talk, ways to contribute) | 40% |
| **Business** | Does the repo say who it is for, who uses it and how it makes money? (10 checks) | 20% |

60 or more is a pass. Below 40 is a fail. Of the companies that raised, about three in four pass.

Plus a **Round-Specific Report**: infers the funding round only from an explicit fundraising statement (or configuration). Unknown is a valid result. It shows checklist coverage, not fundraising likelihood.

---

## Table of Contents

- [What it does](#what-it-does)
- [The SigRank ecosystem](#the-sigrank-ecosystem)
- [Quick start](#quick-start)
- [Levels of evidence](#levels-of-evidence)
- [Improve your score](#improve-your-score)
- [The three parts](#the-three-parts)
- [Round-Specific Reports](#round-specific-reports)
- [`--fix` mode](#--fix-mode)
- [Score history](#score-history-the-moat)
- [Badge](#badge)
- [Configuration](#configuration--fundscoreyml)
- [MCP server](#mcp-server-ai-agent-integration)
- [GitHub Action](#github-action)
- [Design principles](#design-principles)
- [Contributing](#contributing)
- [License](#license)

---

## The SigRank ecosystem

| Repo | What it is | Install |
|------|-----------|---------|
| **[fundscore](https://github.com/SunrisesIllNeverSee/fundscore)** (this repo) | The repo scorer — investor-readiness scoring for GitHub repos. CLI + MCP server. | `npx fundscore` |
| **[sigrank-app](https://github.com/SunrisesIllNeverSee/sigrank-app)** | The leaderboard — signalaf.com. Privacy-preserving operator profiles, class tiers, board rankings. | [signalaf.com](https://signalaf.com) |
| **[sigarena](https://github.com/SunrisesIllNeverSee/sigarena)** | The satellite — public LLM operator evals at sigeconomy.com. Read-only leaderboard, SEO/AEO surface. | [sigeconomy.com](https://sigeconomy.com) |
| **[sigrank-mcp](https://github.com/SunrisesIllNeverSee/sigrank-mcp)** | The instrument — extracts 4 token pillars, computes the cascade, submits to the leaderboard. MCP server + TUI dashboard. | `npx sigrank` |
| **[sigrank-vscode](https://github.com/SunrisesIllNeverSee/sigrank-vscode)** | The IDE extension — see your cascade metrics inline in VS Code. | `code --install-extension sigrank.sigrank` |

### Also in the MO§ES™ suite

| Site | What it is |
| ---- | ---------- |
| **[SIGNOMY](https://signomy.xyz)** | Governed AI agent marketplace where ranked agents form teams, fill slots, run missions, and earn revenue under constitutional protocol. Agents are free. Operators pay. |
| **[MO§ES](https://mos2es.com)** | The governance framework that underpins SigRank, SIGNOMY, and all governed agent operations. Structural accountability for agentic systems. |

## Quick start

```bash
# Clone
git clone https://github.com/SunrisesIllNeverSee/fundscore.git
cd fundscore

# Install
npm install -g .

# Score your repo
fundscore

# Full markdown report
fundscore --md

# JSON output (for CI / programmatic use)
fundscore --json

# Score a specific repo
fundscore /path/to/repo

# Fail CI if score below threshold
fundscore --fail-below 60
```

> **Prerequisites:** Node.js ≥ 18

### Commands

```bash
fundscore                    # Score current repo (summary output)
fundscore --md               # Full markdown report
fundscore --json             # JSON output
fundscore --fail-below 60    # Exit 1 if score < 60
fundscore --as-of 2026-06-01 # Count activity back from that day
fundscore --verify           # Also open the proof the repo points to

fundscore improve            # What proof is missing, biggest gain first
fundscore improve --verify   # The same, after looking outside the repo

fundscore fix                # Show scaffold plan for missing docs
fundscore fix --apply        # Create missing doc templates
fundscore fix --apply --force  # Replace existing docs that are empty

fundscore history            # Show score over time
fundscore history --save     # Save current score as a snapshot

fundscore badge              # Output SVG badge
fundscore badge --embed      # Output markdown badge snippet
fundscore badge --save       # Save SVG badge to repo

fundscore mcp                # Start MCP server (stdio) for AI agent integration
```

---

## Levels of evidence

| Level | What it means | Earns |
| --- | --- | --- |
| 💬 Said | The repo says so, and shows nothing for it | a third |
| 🔎 Shown | There is something to look at, such as a link or a price | two thirds |
| 🟡 Part way | Proven, but less of it than earns everything | part |
| ✅ Proven | The proof was seen | everything |

For most checks the repo is the proof: a test file is a test file. For others the
proof is outside: a live site, a pricing page, a chat, a package, a green build.
Those stop at two thirds until you run `--verify`, which opens them.

`--verify` is off by default, so a normal run opens no connection and gives the
same answer every time. When it is on, it contacts public addresses only, sends
no credentials, and the report says what was proven, what did not hold up and
what could not be confirmed.

## Improve your score

```
$ fundscore improve

fundscore improve: 60.24/100 now
  Nothing outside the repo was opened. 4 check(s) point to proof there; --verify goes and looks.

  Missing proof, biggest gain first

  + 6.5  Somewhere for users to talk (chat or forum)
         now: No chat, forum or discussions link in the README.
         do:  Open a chat, forum or GitHub Discussions, and link it in the README.
  + 2.5  How it makes money is stated (prices, paid or enterprise version)
         now: Nothing found.
         do:  Link a pricing page that shows a price.
  + 2.5  A way to reach the people behind it (their own email or a booking link)
         now: Nothing found.
         do:  Give an email at a working domain, or a booking or contact page that opens.
  ...
```

Each line says what is there now, what would prove it, and what that is worth.
The points are for the real thing. An empty document, a dead link or somebody
else's package earns nothing extra.

---

## The three parts

Each check has a weight. A part's score is the share of its weight that is earned, × 100.
Weights follow how much more often companies that raised had the thing than
similar projects that did not. The numbers behind each one are in [docs/TUNING.md](docs/TUNING.md).

### 1. Product and trust (16 checks)

| Check | Full points when | Weight |
| --- | --- | --- |
| `deployed-url` | Its own live site or app opens 🌐 | 4 |
| `documentation` | Three real pages in docs/, or a documentation site that opens 🌐 | 4 |
| `test-suite` | 10 or more test files | 4 |
| `readme-start` | The README shows how to get started, with a command | 3 |
| `tests` | At least one file with a test in it | 3 |
| `security` | SECURITY.md, or dependency scanning is set up | 3 |
| `readme-exists` | There is a README | 2 |
| `readme-oneliner` | The first lines say what it is | 2 |
| `readme-demo` | The README shows a picture from the repo, or a demo that opens 🌐 | 2 |
| `license` | There is a license file | 2 |
| `ci` | Checks run automatically, and the latest run passed 🌐 | 2 |
| `releases` | 3 or more version tags, or published versions 🌐 | 2 |
| `roadmap` | A roadmap says where it is going | 2 |
| `open-license` | The license is an open-source one (grants require it) | 1 |
| `architecture` | The technical design is written down | 1 |
| `readme-writing` | The README has sections, lists, short sentences and numbers | 1 |

🌐 The proof can be outside the repo: full points need `--verify`.

### 2. Team and momentum (7 checks)

| Check | Full points when | Weight |
| --- | --- | --- |
| `steady-work` | Commits in 8 or more of the last 13 weeks | 6 |
| `growing-team` | 5 or more people committed in the last 13 weeks | 6 |
| `community-channel` | The chat, forum or discussions that the README links opens 🌐 | 6 |
| `recent-pace` | 50 or more commits in the last 13 weeks (more earns nothing) | 5 |
| `active-team` | 2 or more people committed in the last 13 weeks | 5 |
| `contributing` | A contributing guide says something | 5 |
| `issue-forms` | Issue or pull request templates | 4 |

Building alone? Set `lens.teamMode: solo` and the two people checks no longer apply.
One person with several names or addresses counts once. Bots and coding agents do not count.

### 3. Business (10 checks)

| Check | Full points when | Weight |
| --- | --- | --- |
| `hosted-offer` | The page where people sign up opens 🌐 | 2 |
| `monetization-clarity` | The pricing page shows a price 🌐 | 2 |
| `contact-route` | The email domain works, or the booking page opens 🌐 | 2 |
| `audience-customer` | It says who it is for | 2 |
| `market-evidence` | It names what it replaces, with a source that opens 🌐 | 2 |
| `traction-evidence` | 1,000 package downloads in a month, or 100 GitHub stars 🌐 | 2 |
| `recession-resilience` | The pricing page shows a price per month or year 🌐 | 1 |
| `pricing-power` | The pricing page shows two or more prices 🌐 | 1 |
| `tech-enabled-margins` | New users can start without you: a published package 🌐 | 1 |
| `contingency-depth` | It names what could go wrong, and what is done about it | 1 |

---

## Evidence integrity — scoring model v4

- Every check has a level: **missing**, **said**, **partial**, **shown** or **proven**. Without `--verify`, nothing outside the repo is opened, and the report says how many checks that leaves open.
- Scoring instructions, examples, fenced code, generic Markdown tables, and common negation/target language are conservatively excluded. This intentionally favors precision over recall; legitimate claims in those formats may need an explicit prose statement or a future evidence adapter.
- A document has to say something. A file that is empty, only headings, or an unedited `fundscore fix` scaffold does not pass its check (fewer than 15 written words), and a test file has to contain a test.
- A repo has to contain something. With no source code outside tests, and fewer than five documents of real content, the report fails and the overall score is capped at 25, however complete the paperwork looks.
- Evidence points to actual files and lines. Artifact checks report that content is present, not that it is good. A page that opens is not proof that the product behind it works.
- Shallow or unavailable Git history is labeled unavailable, is not treated as a passing check, and the report says how many points it hides.
- A slow, filtered or missing network never costs points. A domain counts as gone only when other names can be looked up in the same run. People are counted from Git history, which is not a headcount.
- Recommended gains use the normalized weights of the three parts and assume other checks remain fixed. Required checks affect report status; score thresholds are not proof of investment readiness.
- Scores from model v4 are not comparable with v1, v2 or v3. The history command labels model versions and suppresses cross-version trajectory calculations.

- A `.fundscore.yml` that names a check or weight that no longer exists gets a notice in the report.

See [the evidence integrity audit](docs/EVIDENCE-INTEGRITY-AUDIT.md) for the audit scope, regression coverage and remaining work.

## Round-Specific Reports

fundscore infers your funding round from an explicit fundraising statement or uses an override. It does not infer a round size from the repo.

| Round | Typical size | What companies had, or programs ask for |
| --- | --- | --- |
| **Pre-Seed** | $125k-$500k | A clear first sentence, a working product, someone building it every week |
| **Seed** | $1M-$5.6M | A live product, docs, tests, releases, several people committing |
| **Series A** | $7M-$25M | Adoption, a growing team, code that survives an audit |
| **Grant** | varies | An open license, public benefit, a credible plan |

The lists for pre-seed, seed and Series A come from companies scored shortly before they raised. The grant list comes from what NLnet, the Sovereign Tech Fund and NSF publish. Each round has **required** (60% of round score), **expected** (30%) and **bonus** (10%) checks. They show what was common, not what will get you funded.

---

## `--fix` mode

```bash
$ fundscore fix
fundscore fix — scaffold plan (dry run)

  ROADMAP.md (fixes: roadmap)
  SECURITY.md (fixes: security)
  CHANGELOG.md (fixes: releases)
  CONTRIBUTING.md (fixes: contributing)

  Run `fundscore fix --apply` to create these files.
```

Generates template files for missing docs. Replace placeholders with truthful, project-specific information and re-run fundscore. A scaffold alone is not business evidence.

---

## Score history (the moat)

```bash
$ fundscore history --save   # Save a snapshot
$ fundscore history          # Show trajectory

fundscore history

  Date                     Score    Product    Momentum  Business  Round
  ───────────────────────────────────────────────────────────────────────────
  2026-07-07T11:26:21       41.9       52.6       40.5       23.0   pre-seed
  2026-07-08T09:15:03       51.3       61.2       54.1       26.0   pre-seed
  2026-07-15T14:22:10       60.1       72.4       62.2       31.0   seed

  Trajectory: ↑ +18.2 pts over 3 snapshots
```

Score history records changes in repository documentation under the same scoring model. Historical reports without a model version are v1; current reports are v4. Do not interpret changes across model versions as improved or deteriorating business performance.

---

## Badge

```bash
$ fundscore badge --embed
[![fundscore](https://img.shields.io/badge/fundscore-82%2F100-4c1)](https://github.com/SunrisesIllNeverSee/fundscore)
```

Embed in your README. The badge signals investor-readiness, same way a Lighthouse badge signals web quality.

---

## Configuration — `.fundscore.yml`

```yaml
# Override the auto-inferred Investor Lens
lens:
  round: seed
  checkSize: "$1.5M"
  teamMode: solo
  naics: "511210"

# Override check weights (product and trust, team and momentum)
weights:
  documentation: 6
  community-channel: 8

# Override business check weights
businessWeights:
  monetization-clarity: 4
  traction-evidence: 4

# Mark checks as required
required:
  readme-exists: true
  tests: true

# Weights of the three parts (must sum to a positive number)
scoring:
  artifactsWeight: 0.4   # product and trust
  momentumWeight: 0.4
  businessWeight: 0.2

# Score thresholds (0-100 scale)
thresholds:
  warn: 60   # below this is a warning
  fail: 40   # below this is a fail
```

---

## MCP server (AI agent integration)

fundscore includes a built-in MCP server that exposes the scoring engine as tools for AI agents (Claude Code, Cursor, Windsurf, etc.). This puts fundscore inside the agent workflow — the agent can check your score, suggest fixes, and scaffold missing docs without you leaving the editor.

### Setup

Add to your MCP client config:

```json
{
  "mcpServers": {
    "fundscore": {
      "command": "npx",
      "args": ["-y", "fundscore", "mcp"]
    }
  }
}
```

Or run directly:

```bash
fundscore mcp    # starts stdio MCP server
```

### Tools

| Tool           | What it does                                                                                                                                                                             |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `score_repo`   | Score a repo, return agent-optimized report (parts, round analysis, top fixes, missing checks). Auto-saves a snapshot to `.fundscore-history/` to build score trajectory passively. |
| `get_fix_plan` | Improve the score (read-only). Returns the proof each check lacks and what it is worth, and which files to create.                                                                   |
| `apply_fixes`  | Create template files for missing docs. `dryRun=true` (default) previews without writing. `dryRun=false` writes files. `force=true` replaces empty ones.                                |

`score_repo` and `get_fix_plan` take `verify: true` to open the proof a repo points to. It is off by default.

### How agents use it

The agent can:

1. **Check your score** after changes — "Your fundscore went from 52 to 61. Here's what's still missing."
2. **Suggest fixes proactively** — "Your repo has no contributing guide. Writing one is worth 5 points. Want me to scaffold it?"
3. **Track trajectory** — every `score_repo` call auto-saves a snapshot, building the score history passively.
4. **Give round-specific guidance** — "Most companies linked a live product before their seed round. Your README doesn't."

### The deterministic advantage

An AI agent calling an LLM-powered scoring tool is circular — the agent is asking an LLM whether the repo looks good to an LLM. An AI agent calling fundscore is asking a **deterministic audit tool** for a reproducible score. The agent trusts the score because it's the same number every time.

### Disable auto-save

```yaml
# .fundscore.yml
history:
  autoSave: false
```

---

## GitHub Action

The included workflow (`.github/workflows/fundscore.yml`) runs on every push and PR:

- **Pull requests:** Posts a comment with the full markdown report
- **Pushes:** Looks outside the repo (`--verify`), writes the missing proof to the job summary, and uploads `fundscore-report.json` as a build artifact (30-day retention)

Uses only `GITHUB_TOKEN` — no additional secrets required.

To run it in your own repo, check out the full history. By default GitHub Actions
fetches only the last commit, and then steady work and team cannot be counted.

```yaml
- uses: actions/checkout@v7
  with:
    fetch-depth: 0
- run: npx -y fundscore --md >> "$GITHUB_STEP_SUMMARY"
```

With `--verify` on a shared build machine, GitHub's limit for anonymous requests may
already be used up. Those checks then read as not confirmed, and cost nothing.

---

## Design principles

- **Deterministic** — no LLM, no AI, and no connection unless you ask for one with `--verify`. Same repo, same score, every time.
- **Transparent** — every check is visible, every weight is configurable, every score delta is shown.
- **Honest** — the asterisk is prominent. The score reflects what your repo communicates, not what your business is.
- **Actionable** — `--fix` mode tells you exactly what to do, and each fix shows its score impact.
- **Alive** — score history grows with your repo. The trajectory is the product.

---

## Contributing

Contributions welcome. fundscore is built in the open.

- Report bugs via [GitHub Issues](https://github.com/SunrisesIllNeverSee/fundscore/issues)
- PRs: fork → branch → `npm test` passes → open PR against `main`
- Suggest new checks or weights via Issues, with a source or a measurement behind them

---

## License

MIT © SunrisesIllNeverSee
