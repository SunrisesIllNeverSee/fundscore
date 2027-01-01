# Changelog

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
