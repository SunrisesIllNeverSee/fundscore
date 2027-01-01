# Changelog

## 0.4.1 (2027-01-01)

Scores without `--verify` are the same as in 0.4.0.

### Fixed

- `--verify` on a machine where name lookup does not work no longer reads every
  site as gone. A domain counts as gone only when two well-known names can be
  found in the same run. The same goes for mail domains.
- A public name that leads to a private address on this network is still not
  opened, but no longer counts against the repo.
- A slow answer gets a second, longer try, and a host with several addresses
  gets more time for each.

### Added

- A shallow clone says so in every report, with the points it hides and how to
  get them back. The README shows a GitHub Actions step with full history.

## 0.4.0 (2027-01-01)

Scoring model v4. Scores are not comparable with earlier versions, and the
history command does not compare across them.

### Added

- Levels of evidence. A claim earns a third of a check, something to look at
  earns two thirds, and only proof earns it all. Countable things such as test
  files and active weeks earn part of the points on the way.
- `--verify` opens the proof a repo points to: its live site, docs, pricing page
  and chat, its latest CI run, its packages and their downloads. Off by default.
  It contacts public addresses only, sends no credentials, and repeats nothing a
  page says.
- `fundscore improve` lists the proof each check still lacks and the points it
  would add, biggest gain first. The same list is in the Markdown report and in
  the `get_fix_plan` MCP tool.
- `recession-resilience`, `pricing-power`, `tech-enabled-margins` and
  `contingency-depth` are back, each asking for something a reader can check.
- `readme-writing`: is the README easy to take in?
- `verify` on the `score_repo` and `get_fix_plan` MCP tools.

### Changed

- On 147 repositories no version had seen, a company that raised scores above
  one that did not 96% of the time; on the repositories held back earlier, 89%,
  as before. Pairs of the same size and age: 86%. See [docs/TUNING.md](docs/TUNING.md).
- In the JSON report every check has `level`, `credit` and, when points are
  missing, `proof`. Business checks no longer use the status `documented`.
- `callTool` for the two reading MCP tools returns a promise.
- A license named only in the README, without a license file, is a claim.
- A picture in the README has to exist in the repo or be a link.

## 0.3.0 (2027-01-01)

Scoring model v3. Scores are not comparable with earlier versions, and the
history command does not compare across them.

### Changed

- Every check, weight, threshold and round list now rests on a published source
  or on a measurement: 120 companies scored as they stood before they raised,
  against 204 similar projects with no raise found. On repositories held back
  from the tuning, a company that raised scores above one that did not 89% of
  the time, up from 74%. Method, sources and limits: [docs/TUNING.md](docs/TUNING.md).
- The three parts are now product and trust (40%), team and momentum (40%) and
  business (20%).
- A pass is 60 or more (was 50). Below 40 is a fail (was 30).
- The README is found as `.md`, `.rst`, `.mdx`, `.txt` or without an extension,
  and in `docs/` and `.github/`.
- People are counted once however many names and email addresses they commit
  with. Bots and coding agents are not counted.
- A folder inside another repository no longer borrows its history.

### Added

- Team and momentum: `steady-work`, `recent-pace`, `active-team`,
  `growing-team`, `community-channel`, `contributing`, `issue-forms`.
- `readme-start`, `documentation`, `open-license`, `test-suite`, `hosted-offer`,
  `contact-route`.
- `fundscore --as-of <date>` counts activity back from that day instead of today.
- A notice when `.fundscore.yml` names a check or weight that no longer exists.

### Removed

- The quality part and `scoring.qualityWeight`. Use `momentumWeight`.
- `readme-cta`, `funding-or-roadmap`, `market-comps`, `risks-honest`,
  `contact-team`, `git-activity`, `contributor-count`, `recession-resilience`,
  `pricing-power`, `tech-enabled-margins`, `contingency-depth`.
- The FUNDING.md, RISKS.md and COMPARABLES.md templates.

## Between 0.2.0 and 0.3.0 (December 2026, on GitHub only)

- Scoring model v2: claims need explicit evidence, documents need content, and a
  repo with no product cannot pass.

## 0.2.0 (2026-07-07)

- MCP server, score history, badges, round reports and fix mode.
