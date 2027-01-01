# Fundscore MCP Server

> Lighthouse for repos — deterministic investor-readiness scoring via MCP. 3 tools that score any GitHub repository 0-100, generate fix plans, and scaffold missing docs.

Fundscore is a deterministic scoring engine that evaluates a repository's investor readiness on three parts: product and trust (README, live site, docs, tests, CI, security, license), team and momentum (steady work, people, community) and business (pricing, users, audience). The checks and weights come from published sources and from companies scored as they stood before they raised ([docs/TUNING.md](docs/TUNING.md)). It exposes 3 MCP tools so AI agents (Claude Code, Cursor, Windsurf) can score repos, get fix plans, and scaffold missing docs without leaving the editor.

## Install

```bash
npx fundscore mcp
```

Or add to your MCP client config:

```json
{
  "mcpServers": {
    "fundscore": {
      "command": "npx",
      "args": ["fundscore", "mcp"]
    }
  }
}
```

**No API key required.** All tools run locally against the repo on disk. `verify: true` also opens the links the repo gives as proof.

## The 3 MCP Tools

| # | Tool | What it does | Write? |
|---|------|-------------|--------|
| 1 | `score_repo` | Score a repo 0-100 for investor readiness. Returns 3 part scores (product and trust, team and momentum, business), round-specific gap analysis, top fixes with score deltas, and missing checks. Auto-saves a snapshot to `.fundscore-history/`. | Read + snapshot |
| 2 | `get_fix_plan` | Improve the score. Returns the proof each check still lacks and the points it would add, biggest gain first, and the list of template files that would be created (ROADMAP.md, SECURITY.md, CONTRIBUTING.md, CHANGELOG.md), which checks each fixes, and the score delta for each fix. Read-only. | Read-only |
| 3 | `apply_fixes` | Create template files for missing investor-readiness docs. Generates scaffold templates that the founder can fill in. Supports `dryRun=true` (default) to preview without writing. Never overwrites a file with text in it; `force=true` replaces empty ones. | Write (with dryRun default) |

## Tool details

### score_repo
Scores a repository on a 0-100 scale on three parts:
- **Product and trust** (40%): README, live site, docs, tests, CI, security, releases, license, roadmap
- **Team and momentum** (40%): steady weeks, recent pace, people, a place to talk, ways to contribute
- **Business** (20%): hosted version, pricing, contact, audience, alternatives, users, recurring and higher prices, self-serve start, known risks

A claim earns a third of a check, something to look at earns two thirds, and only proof earns it all. With `verify: true` it opens the site, docs, pricing page, chat, CI result and packages that the repo points to

Returns: overall score, status (pass/fail/warn), thresholds, per-part scores, funding round (pre-seed, seed, Series A or grant) when it is stated, top 10 fixes with score deltas, and missing checks. Auto-saves a snapshot to `.fundscore-history/` to build score trajectory over time.

### get_fix_plan
Read-only tool that returns the proof each check still lacks, biggest gain first, and a scaffold plan for missing docs. For each missing file, shows: file name, which checks it fixes, and the score delta for each fix. Also shows total potential gain from fixing all missing items.

### apply_fixes
Creates template files (ROADMAP.md, SECURITY.md, CONTRIBUTING.md, CHANGELOG.md) for missing investor-readiness docs. Defaults to `dryRun=true` (preview only). Set `dryRun=false` to write files. Re-scores after writing to show the score delta. Never overwrites a file with text in it; `force=true` replaces empty ones.

## Privacy

All tools run **locally**. The scoring engine reads files on disk from the repository path. Nothing is transmitted unless you pass `verify: true`. Then it requests the public pages the repo links to, and asks GitHub, Discord and the package registries about it. It contacts public addresses only and sends no credentials. Snapshots are saved to `.fundscore-history/` in the repo root (configurable via `.fundscore.yml`).

## Key Facts

| Field | Value |
|-------|-------|
| npm package | `fundscore` |
| GitHub | https://github.com/SunrisesIllNeverSee/fundscore |
| License | MIT |
| Transport | stdio |
| Platform | Cross-platform (Node.js >= 18) |
| Language | JavaScript (CommonJS) |
| Tools | 3 |
| Auth | None (all local) |
| Category | Developer Tools / Repo Health |

## Registries

- [npm](https://www.npmjs.com/package/fundscore) (live, v0.2.0)
- [Smithery](https://smithery.ai) (pending submission)
- [Glama](https://glama.ai) (pending submission)
- [MCP Registry](https://registry.modelcontextprotocol.io) (pending submission)
- [Anthropic Connectors Directory](https://claude.com/docs/connectors/building/submission) (pending submission)
