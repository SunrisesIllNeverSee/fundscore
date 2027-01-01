# How the scoring was tuned

Every check, weight and round list comes from one of two places: a published
source that says what investors or grant programs look at, or a measurement on
companies that raised. This page lists both, and what they cannot show.

## Result

We scored 471 repositories as they stood on a date in the past: 175 companies
shortly before they raised, and 296 projects on the same dates for which no
raise could be found. Checks, weights and credits were set on 185 of them. Two
groups were kept apart:

- **Held back (139).** Used once to test model v3, so for v4 this is a second look.
- **New (147).** Collected after v3 was finished: 55 companies, 92 projects.
  No version had been run on them before.

| | New, v3 | New, v4 | Held back, v2 | Held back, v3 | Held back, v4 |
| --- | --- | --- | --- | --- | --- |
| Chance that a company that raised scores above a project that did not | 95% | **96%** (range 92 to 99) | 74% | 89% | **89%** (range 83 to 95) |
| The same, comparing only projects with a similar number of commits | 92% | **92%** | 72% | 86% | **87%** |
| Median score, raised and not raised | 73 and 30 | **69 and 30** | 45 and 38 | 70 and 39 | **67 and 41** |
| Raised that pass | 46 of 55 | **46 of 55** | 7 of 51 (at 50) | 37 of 51 | **37 of 51** |
| No raise found that pass | 5 of 92 | **2 of 92** | 2 of 88 (at 50) | 9 of 88 | **9 of 88** |

A coin flip would give 50% on the first line.

**The new group is the easier one.** Its companies had far more commits than its
other projects (a median of 1,558 against 170). Pairing each company with the
project closest to it in size and age leaves 28 pairs, and there v4 is right 86%
of the time, v3 85%. Read 86% to 89% as the fair number, and 96% as what
happens on a mixed pile of repositories.

Those results are for scoring without `--verify`. Outside proof could not be
tested this way; see [Proof](#proof-what-each-level-earns).

After the first run, four matching mistakes were fixed (a performance badge read
as a hosted app, a picture missing from the repo counted as shown, and words in
tables and code read as claims). The numbers above are from the fixed code; no
weight or credit changed.

## Proof: what each level earns

Model v3 gave a check all of its points or none, and gave them all for a link
nobody had opened. Model v4 pays for evidence:

| Level | What it means | Earns |
| --- | --- | --- |
| Said | The repo says so, and shows nothing for it | a third |
| Shown | There is something to look at, such as a link or a price, but nobody has looked | two thirds |
| Part way | Proven, but less of it than earns everything (4 of 10 test files) | the square of the share: half way earns a quarter |
| Proven | The proof was seen, in the repo or outside it | everything |

Where those come from, on the 185 tuning repositories:

- **Said: measured.** Across the 15 checks with enough repositories to compare,
  a bare claim sat 34% of the way from "nothing there" to "there it is".
- **Part way: measured.** Repositories part of the way sat 22% of the way, with
  a mean share of about 0.45. Squaring the share lands there without a jump at
  the finish line.
- **Shown: a choice.** In the files, a link and the thing itself separated the
  two groups equally well. The last third is held back on principle: a link is
  not proof until it opens. On the tuning set this rule costs about half a point of
  accuracy (92.9% against 93.5%) and lets a good repo be told apart from one
  that only says it is good. Paying for bare claims costs about the same again.

### Where the proof is

For most checks the repo itself is the proof, so a file or a commit earns
everything: README, license, tests, security policy, docs pages, roadmap,
design, contributing guide, templates, version tags, commits and people.

For the rest the proof is outside. Without `--verify` they stop at two thirds:

| Check | `--verify` counts it as proven when |
| --- | --- |
| `deployed-url`, `documentation` | The page opens and names this project |
| `readme-demo`, `roadmap`, `hosted-offer`, `market-evidence` | The linked page opens |
| `ci` | The latest finished run on the main branch passed (public GitHub Actions only) |
| `releases` | GitHub or the package registry shows three or more versions |
| `community-channel` | The chat or forum opens; for Discord, the invite still works |
| `contact-route` | The mail domain accepts mail, or the booking page opens |
| `monetization-clarity` | The pricing page shows a price |
| `recession-resilience` | The pricing page shows a price per month or year |
| `pricing-power` | The pricing page shows two or more prices |
| `tech-enabled-margins` | A package on npm, PyPI or crates.io points back to this repo |
| `traction-evidence` | 1,000 downloads in a month, or 100 GitHub stars |

A page that turns out to be gone leaves only the claim: a third. A page that
cannot be reached, or cannot be read, changes nothing. Neither does a network
that is slow or missing: a domain counts as gone only when two well-known names
can be found in the same run. The two thresholds for
`traction-evidence` are our pick, not a measurement, and both can be inflated.

**No accuracy is claimed for `--verify`.** A page that opens today says nothing
about the day a company raised, so old repositories cannot test it.

### What --verify does, and does not do

It is off unless asked for. It contacts public web addresses on the normal
ports only, and checks the address actually used, on every redirect, so a repo
cannot point it at your own network. It sends no cookie, token or file, makes at
most 40 requests, reads at most 1 MB of each, and gives a slow one a second try.
It stops asking after 90 seconds. What a page says
is measured and never repeated in a report.

## What investors and programs say they look at

| Factor | What the source says | What a repo can show | Checks |
| --- | --- | --- | --- |
| Team | Important to 96% of early-stage venture firms, most important to 53% [1]. In a field experiment it was the one thing the average investor reacted to [2]. | How many people work on it now | `active-team`, `growing-team` |
| Activity and community | Across 160,065 US startups, GitHub activity speeds up in the 12 months before the first round [3], and engaging with communities raises the chance of funding [4]. | Commits every week, a place to talk, a way to contribute | `steady-work`, `recent-pace`, `community-channel`, `contributing`, `issue-forms` |
| A working product | Important to 81% of early-stage firms [1]. | A live site, a way to start, docs, a picture of it | `deployed-url`, `readme-start`, `readme-demo`, `documentation` |
| A plain first sentence | Y Combinator asks for what you do "right in the first sentence" [5]. | The top of the README | `readme-exists`, `readme-oneliner` |
| Market and competitors | The market is important to 74% of early-stage firms [1]. | Who it is for, what it replaces | `audience-customer`, `market-evidence` |
| Business model | Important to 83% of firms [1]. | Prices, a hosted or paid version, a way to get in touch | `monetization-clarity`, `hosted-offer`, `contact-route`, `recession-resilience`, `pricing-power` |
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

**Raised, first group (120).** 54 companies from Y Combinator's own lists, scored at the
start of their batch, and 66 rounds with a dated public announcement (6
pre-seed, 44 seed, 16 Series A), scored 60 days before the announcement.

**No raise found, first group (204).** Public projects with their own website, matched to a
raise by date and age, never by score. Each was looked up on the web, one by one;
57 of the 291 looked at had in fact raised and were dropped. We do not publish
the list. Not raising is not a fault, and many projects never try to.

**New group (147).** 55 more dated rounds (43 seed, 10 Series A, 2 pre-seed) and
92 projects out of 132 looked up, chosen and matched in the same way. A few of
the 55 were not the company's first money.

Every score comes from the files and history as they were on that date
(check out an old commit and run `fundscore --as-of <date>` to do the same).

## Weights

A check's weight is ten times the gap between the share of companies that
raised and the share of other projects that pass it, on the 185 tuning
repositories, with a floor of 2. So the largest weights go to the largest
differences. `open-license` and `architecture` weigh 1: they matter for grants
and later rounds only. `readme-start` sits on the line between 2 and 3 and has 3.

Share that have it, proven or with something to look at, all 471 repositories:

| Check | Weight | Raised | No raise found |
| --- | --- | --- | --- |
| `steady-work` | 6 | 92% | 30% |
| `growing-team` | 6 | 83% | 14% |
| `community-channel` | 6 | 79% | 27% |
| `recent-pace` | 5 | 89% | 32% |
| `active-team` | 5 | 96% | 41% |
| `contributing` | 5 | 70% | 29% |
| `deployed-url` | 4 | 89% | 55% |
| `documentation` | 4 | 87% | 47% |
| `test-suite` | 4 | 71% | 33% |
| `issue-forms` | 4 | 67% | 31% |
| `readme-start` | 3 | 70% | 54% |
| `tests` | 3 | 90% | 62% |
| `security` | 3 | 42% | 21% |
| `readme-exists` | 2 | 99% | 99% |
| `readme-oneliner` | 2 | 94% | 96% |
| `readme-demo` | 2 | 79% | 71% |
| `license` | 2 | 97% | 89% |
| `ci` | 2 | 92% | 73% |
| `releases` | 2 | 87% | 67% |
| `roadmap` | 2 | 24% | 11% |
| `hosted-offer` | 2 | 34% | 14% |
| `monetization-clarity` | 2 | 11% | 3% |
| `contact-route` | 2 | 32% | 12% |
| `audience-customer` | 2 | 29% | 12% |
| `market-evidence` | 2 | 7% | 8% |
| `traction-evidence` | 2 | 5% | 6% |
| `readme-writing` | 1 | 51% | 40% |
| `open-license` | 1 | 88% | 85% |
| `architecture` | 1 | 12% | 6% |
| `recession-resilience` | 1 | 7% | 2% |
| `pricing-power` | 1 | 6% | 2% |
| `tech-enabled-margins` | 1 | 80% | 51% |
| `contingency-depth` | 1 | 0% | 0% |

`tech-enabled-margins` came back at the lowest weight and then separated the two
groups better than that. It is a candidate for more next time; raising it now
would be tuning on the test.

The three parts weigh 40, 40 and 20. Those are round numbers, not fitted ones:
other splits did about as well on the tuning set.

## What came back in v4, and how much it counts

| Check | Weight | What we found |
| --- | --- | --- |
| `readme-writing` | 1 | Length, sections, lists, short sentences and numbers. Companies that raised do slightly better (51% against 40% meet all five), no more than that: on its own it is right 58% of the time. Giving it more weight made the whole score worse at every step, from 93.0% at zero to 92.4% at eight. It judges shape, not style or truth. |
| `recession-resilience` | 1 | Asked as: do people pay again and again? Rare in a README (7% against 2%). |
| `pricing-power` | 1 | Asked as: is there a higher price to grow into? Rare as well (6% against 2%). |
| `tech-enabled-margins` | 1 | Asked as: can new users start without you? 80% against 51%. |
| `contingency-depth` | 1 | Asked as: does it name what could go wrong, and what then? Nobody in the set does both, so the data cannot say whether it matters. |

The v2 versions of the last four looked for words such as "moat" and "upsell",
and no company that raised passed one. These ask for something a reader can check.

## What stays out, and why

| Left out | Reason |
| --- | --- |
| Reading ease and consistency as scores of their own | They did no better than a coin flip (48% and 49%). |
| The FUNDING.md, RISKS.md and COMPARABLES.md templates | 2% of companies that raised had a risks document, 2% a funding or roadmap file, none a market document. |
| `git-activity` (one commit in 90 days) | Every company that raised passed, and so did 85% of the others. `steady-work` and `recent-pace` ask more. |
| `contributor-count` (two email addresses, ever) | 98% against 89%. One person with two addresses passed. `active-team` counts people, now, without bots and coding agents. |

## What this cannot tell you

- **It is a pattern, not a cause.** Adding an issue template does not raise
  money. Companies with a team and users tend to have one.
- **Companies that raised are also better known.** GitHub stars today separate
  the two groups of the first set better than v3 did (92%), though many of those stars
  came after the raise. GitHub did not let us read stars as of the day.
  Comparing only projects with about the same number of stars today, v3
  was still right 76% to 85% of the time, against 65% to 74% for v2.
- **Money often lands before it is announced.** Some of what we measured 60 days
  before the news may already have been paid for by the round. The Y Combinator
  group, scored at the start of the batch, is the cleaner test: there the score
  is right 80% of the time, against 63% for v2 (22 companies).
- **"No raise found" is not "never raised".** Small and private rounds leave no trace.
- **Later rounds are thin.** 26 Series A companies in all.
- **Grants were not tested.** That list rests on what the programs publish.
- **`market-evidence` could not be tested fairly**, because one of the searches
  used to find projects looked for the words "alternative to". It stays at the
  lowest weight on the strength of its sources.
- **Only open-source companies are in here.** Most companies raise with a
  private repository, or with none.
- **Solo founders score lower on this set** because most companies that raised
  had several people committing. Set `lens.teamMode: solo` and the two people
  checks no longer apply to you.
