# Fundscore evidence integrity audit — 2026-12-21

## Scope

Review of the 79.83/100 self-score reported on PR #25 and the scoring engine,
CLI, MCP report and GitHub workflow. This is a repository-documentation audit,
not investment diligence or a valuation.

## Findings and corrections

| Finding | Correction in scoring model v2 |
| --- | --- |
| Generic terms and the scorer's own documentation satisfied business checks. | Explicit qualifying claims are required; mere mentions earn no credit. |
| Demo/deployment checks could accept arbitrary links or badges. | Require a contextual product/demo reference; exclude common repository and registry links. |
| Fixed document names caused false negatives. | Recognize phase-based PLAN.md, competitive RESEARCH.md and semantic version tags. |
| Shallow CI checkout yielded one commit and one contributor. | Full checkout; incomplete Git history is unavailable, not proof of inactivity. |
| Solo founder was penalized for lacking multiple contributors. | Solo-founder configuration makes contributor-count not applicable. |
| Fix deltas mixed check weights across dimensions. | Compute isolated marginal gains using normalized dimension weights and applicable checks. |
| Funding language and dollar amounts were over-interpreted. | Require explicit round context and separate check-size language; retain unknowns. |
| Malformed config silently fell back to defaults. | Reject malformed mappings, invalid weights and invalid thresholds. |
| Required flags had limited effect. | A missing applicable required check fails report status. |
| Reports hid evidence provenance and could conceal CLI failures. | Include status and file/line references, named round checks, model version and fail-visible CI. |
| History could falsely compare scores from unlike models. | Label model versions and suppress cross-version trajectory. |

## Validation

The regression suite exercises false-positive claims, references, document
discovery, Git history, configuration, weights, funding inference, and
applicability. It includes a real shallow clone and a full clone. The CLI and
MCP use the same scoring engine.

## Remaining scope / limitations

- Documentation is not independent verification. A documented number might be
  false, stale, misleading, or belong to another company.
- Conservative Markdown extraction can miss valid table-only claims or
  natural-language paraphrases. Artifact existence is distinct from quality.
- Scoring model v2 retains the original dimensions and default weights; these
  are design assumptions, not empirically calibrated investor preferences.
- Expand the rubric separately with business-model applicability, financial
  statements, unit economics, runway, financing ask/use of funds, governance,
  founder and customer validation, retention and market research provenance.
- Future evidence adapters should record source, timestamp, scope and confidence,
  with independent verification kept separate from documentation coverage.
- Release/publishing and external corpus calibration are outside this patch.
