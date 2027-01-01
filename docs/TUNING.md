# How the scoring was tuned

Every check, weight and round list in scoring model v3 comes from one of two
places: a published source that says what investors or grant programs look at,
or a measurement on companies that raised. This page lists both, and what they
cannot show.

## Result

We scored 324 repositories as they stood on a date in the past: 120 companies
shortly before they raised, and 204 projects of the same age on the same dates
for which no raise could be found. Checks and weights were set on 185 of them.
The other 139 were held back and scored once, after everything was fixed.

On the 139 held back:

| | Model v2 | Model v3 |
| --- | --- | --- |
| Chance that a company that raised scores above a project that did not | 74% | **89%** (95% range 83 to 94) |
| The same, comparing only projects with a similar number of commits | 72% | **86%** |
| Median score, raised | 45 | **70** |
| Median score, no raise found | 38 | **39** |
| Raised that pass | 7 of 51 (at 50) | **37 of 51** (at 60) |
| No raise found that pass | 2 of 88 (at 50) | **9 of 88** (at 60) |

A coin flip would give 50% on the first line. After the run, two small bugs
were fixed (a badge image counted as a chat link, and a Markdown file could
count as a test). The numbers above are from the fixed code; no weight changed.

## What investors and programs say they look at

| Factor | What the source says | What a repo can show | Checks |
| --- | --- | --- | --- |
| Team | Important to 96% of early-stage venture firms, most important to 53% [1]. In a field experiment it was the one thing the average investor reacted to [2]. | How many people work on it now | `active-team`, `growing-team` |
| Activity and community | Across 160,065 US startups, GitHub activity speeds up in the 12 months before the first round [3], and engaging with communities raises the chance of funding [4]. | Commits every week, a place to talk, a way to contribute | `steady-work`, `recent-pace`, `community-channel`, `contributing`, `issue-forms` |
| A working product | Important to 81% of early-stage firms [1]. | A live site, a way to start, docs, a picture of it | `deployed-url`, `readme-start`, `readme-demo`, `documentation` |
| A plain first sentence | Y Combinator asks for what you do "right in the first sentence" [5]. | The top of the README | `readme-exists`, `readme-oneliner` |
| Market and competitors | The market is important to 74% of early-stage firms [1]. | Who it is for, what it replaces | `audience-customer`, `market-evidence` |
| Business model | Important to 83% of firms [1]. | Prices, a hosted or paid version, a way to get in touch | `monetization-clarity`, `hosted-offer`, `contact-route` |
| Adoption | Series A investors in open source look for 10 to 50 production users [6], and for adoption before revenue [7]. | Named users, numbers | `traction-evidence` |
| Code that survives an audit | License, tests, security and architecture are on the due diligence checklist [8]. | The files themselves | `license`, `tests`, `test-suite`, `ci`, `security`, `releases`, `architecture` |
| Open license, and a plan to keep it going | An open license is required by NLnet [9], the Sovereign Tech Fund [10] and NSF [11]. NSF also asks how roadmap decisions are made. | The license, a roadmap | `open-license`, `roadmap` |

Sources:

1. Gompers, Gornall, Kaplan and Strebulaev, [How Do Venture Capitalists Make Decisions?](https://leeds-faculty.colorado.edu/bhagat/vc-decisions.pdf), table 5
2. Bernstein, Korteweg and Laws, [Attracting Early Stage Investors: Evidence from a Randomized Field Experiment](https://ideas.repec.org/p/ecl/stabus/3006.html)
3. Conti, Peukert and Roche, [Beefing IT Up for Your Investor? Open Sourcing and Startup Funding](https://www.hks.harvard.edu/centers/mrcbg/programs/growthpolicy/beefing-it-your-investor-open-sourcing-and-startup-funding)
4. The same authors, [later version](https://www.ie.edu/publications/beefing-it-up-your-investor-engagement-open-source-communities-innovation-startup-funding-evidence-github/)
5. Y Combinator, [How to Apply](https://www.ycombinator.com/howtoapply.html)
6. Cowboy Ventures, [Can my open source company raise a Series A?](https://cowboy.vc/news/can-my-open-source-company-raise-series-a)
7. Unusual Ventures, [Series A fundraising for an open source company](https://unusual.vc/articles/series-a-fundraising-for-an-open-source-company)
8. TechCrunch, [A prep checklist for technical due diligence](https://techcrunch.com/2022/10/26/a-prep-checklist-for-startups-about-to-undergo-technical-due-diligence/)
9. NLnet, [Guide for applicants](https://nlnet.nl/core/guideforapplicants/)
10. Sovereign Tech Fund, [program page](https://sovereign.tech/programs/fund)
11. NSF, [Pathways to Enable Secure Open-Source Ecosystems, 26-506](https://www.nsf.gov/funding/opportunities/pesose-pathways-enable-secure-open-source-ecosystems/nsf26-506/solicitation)

Investors also weigh things no check here reads. GitHub stars are outside the
repository and [can be bought](https://arxiv.org/html/2412.13459v2). Who the
founders are is not in the files.

## The test set

**Raised (120).** 54 companies from Y Combinator's own lists, scored at the
start of their batch, and 66 rounds with a dated public announcement (6
pre-seed, 44 seed, 16 Series A), scored 60 days before the announcement.

**No raise found (204).** Public projects with their own website, matched to a
raise by date and age, never by score. Each was looked up on the web, one by one;
57 of the 291 looked at had in fact raised and were dropped. We do not publish
the list. Not raising is not a fault, and many projects never try to.

Every score comes from the files and history as they were on that date
(check out an old commit and run `fundscore --as-of <date>` to do the same).

## Weights

A check's weight is ten times the gap between the share of companies that
raised and the share of other projects that pass it, on the 185 tuning
repositories, with a floor of 2. So the largest weights go to the largest
differences. `open-license` and `architecture` weigh 1: they matter for grants
and later rounds only. `readme-start` sits on the line between 2 and 3 and has 3.

Share that pass, all 324 repositories:

| Check | Weight | Raised | No raise found |
| --- | --- | --- | --- |
| `steady-work` | 6 | 92% | 39% |
| `growing-team` | 6 | 80% | 18% |
| `community-channel` | 6 | 78% | 25% |
| `recent-pace` | 5 | 90% | 42% |
| `active-team` | 5 | 95% | 48% |
| `contributing` | 5 | 70% | 30% |
| `issue-forms` | 4 | 68% | 33% |
| `deployed-url` | 4 | 88% | 55% |
| `documentation` | 4 | 87% | 47% |
| `test-suite` | 4 | 70% | 35% |
| `tests` | 3 | 90% | 65% |
| `security` | 3 | 42% | 20% |
| `readme-start` | 3 | 69% | 51% |
| `ci` | 2 | 91% | 73% |
| `releases` | 2 | 87% | 69% |
| `license` | 2 | 97% | 90% |
| `readme-demo` | 2 | 76% | 71% |
| `readme-oneliner` | 2 | 93% | 96% |
| `readme-exists` | 2 | 98% | 98% |
| `roadmap` | 2 | 22% | 11% |
| `hosted-offer` | 2 | 34% | 16% |
| `contact-route` | 2 | 31% | 11% |
| `audience-customer` | 2 | 29% | 14% |
| `monetization-clarity` | 2 | 11% | 4% |
| `market-evidence` | 2 | 6% | 9% |
| `traction-evidence` | 2 | 4% | 6% |
| `open-license` | 1 | 85% | 87% |
| `architecture` | 1 | 14% | 7% |

The three parts weigh 40, 40 and 20. Those are round numbers, not fitted ones:
other splits did about as well on the tuning set.

## What was dropped, and why

| Dropped in v3 | Reason |
| --- | --- |
| The quality part (reading ease, length, consistency and so on) | Reading ease and consistency did no better than a coin flip (48% and 49%). |
| `recession-resilience`, `pricing-power`, `tech-enabled-margins`, `contingency-depth` | None of the 120 companies that raised passed one, and no source we found asks for them. |
| `risks-honest`, and the FUNDING.md, RISKS.md and COMPARABLES.md templates | 2% of companies that raised had a risks document, 2% a funding or roadmap file, none a market document. |
| `git-activity` (one commit in 90 days) | Every company that raised passed, and so did 85% of the others. `steady-work` and `recent-pace` ask more. |
| `contributor-count` (two email addresses, ever) | 98% against 89%. One person with two addresses passed. `active-team` counts people, now, without bots and coding agents. |

## What this cannot tell you

- **It is a pattern, not a cause.** Adding an issue template does not raise
  money. Companies with a team and users tend to have one.
- **Companies that raised are also better known.** GitHub stars today separate
  the two groups better than this score does (92%), though many of those stars
  came after the raise. GitHub did not let us read stars as of the day.
  Comparing only projects with about the same number of stars today, the score
  is still right 76% to 85% of the time, against 65% to 74% for v2.
- **Money often lands before it is announced.** Some of what we measured 60 days
  before the news may already have been paid for by the round. The Y Combinator
  group, scored at the start of the batch, is the cleaner test: there the score
  is right 80% of the time, against 63% for v2 (22 companies).
- **"No raise found" is not "never raised".** Small and private rounds leave no trace.
- **Later rounds are thin.** 16 Series A companies in all, 4 of them held back.
- **Grants were not tested.** That list rests on what the programs publish.
- **`market-evidence` could not be tested fairly**, because one of the searches
  used to find projects looked for the words "alternative to". It stays at the
  lowest weight on the strength of its sources.
- **Only open-source companies are in here.** Most companies raise with a
  private repository, or with none.
- **Solo founders score lower on this set** because most companies that raised
  had several people committing. Set `lens.teamMode: solo` and the two people
  checks no longer apply to you.
