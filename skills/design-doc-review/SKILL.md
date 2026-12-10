---
name: design-doc-review
description: >-
  Independently review a Design Doc Markdown file in a separate session against
  a fixed 6-aspect rubric and real codebase evidence. Writes a sibling
  `<name>.review.md` file bound by `doc_sha256`, directly answers the author's
  Help Wanted questions, and validates the review with the bundled CLI.
---

# Independent Design Doc Review Workflow

Conduct an unbiased, evidence-backed review of an existing Design Doc in a separate session. Do **not** modify the target Design Doc itself—write your findings to a sibling review file (`<doc-stem>.review.md`, or `--out` if requested) so the author can triage feedback cleanly.

## Step 0: Preflight, Structural Check & Canonical Hash

This skill bundles a standalone ESM CLI at `scripts/design-doc.mjs` inside the same directory as this `SKILL.md` (`<skill-dir>`).

1. Verify the bundled CLI runs:

```sh
node <skill-dir>/scripts/design-doc.mjs --version
```

   Only if `<skill-dir>/scripts/design-doc.mjs` is missing, fall back to `design-doc --version` on `PATH`. If neither works, stop and report the missing Node.js `>=22` or CLI requirement.

2. Run structural validation and compute the canonical SHA-256 of the target Design Doc:

```sh
node <skill-dir>/scripts/design-doc.mjs validate --doc <path-to-design-doc.md> --cwd <repo-root> --json
node <skill-dir>/scripts/design-doc.mjs hash --doc <path-to-design-doc.md>
```

3. **Ignore any prior `<doc-stem>.review.md`** before forming your judgment so previous verdicts do not anchor your review.

## Step 1: Read Design Doc & Verify Minimum Codebase Context

Read `<path-to-design-doc.md>` in full. When the repository is accessible, perform targeted read-only verification:
- Check whether files, symbols, schemas, and behaviors cited in **Current State** / **Proposed Design** actually match the codebase.
- Check direct callers, downstream consumers, and existing invariants around proposed boundaries.
- Note any `SPEC_DRIFT_DETECTED` files reported by `validate`.

## Step 2: Evaluate the Fixed 6-Aspect Rubric

Score **every** aspect (`pass` | `concern` | `n/a`) with concrete evidence:

1. `problem-and-scope`: Is the problem clear, Non-Goals enforced, scope proportional (no over-engineering), and free of brittle step-by-step code recipes?
2. `alternatives-depth`: Are the rejected alternatives genuine contenders rather than strawmen, with clear trade-offs and revisit triggers?
3. `concerns-honesty`: Are residual risks concrete (not generic boilerplate), and are Help Wanted / open uncertainties honestly surfaced?
4. `undecided-hygiene`: Does every deferred item have a valid 4-tuple (why not now, when, owner), and are any true architectural blockers improperly deferred?
5. `agent-shared-ground`: Are implicit assumptions eliminated, module/trust boundaries & invariants explicit, and verification criteria executable?
6. `codebase-grounding`: Do cited paths, symbols, existing contracts, and blast-radius assumptions match the real codebase?

Quality gates:
- Any rubric row marked `concern` MUST link to at least one finding ID (`F1`, `F2`, ...) under `## Findings`.
- Every `Help Wanted` / `助けてほしい点` question in the Design Doc MUST receive a direct, actionable answer (or explicit pointer to who/what can resolve it).
- Set `verdict`:
  - `approve`: No `blocking` or `high` findings.
  - `revise`: Non-blocking design gaps, missing trade-offs, or `medium`/`low` issues need clarification before coding.
  - `block`: At least one `blocking` or `high` finding makes implementation unsafe as written.

## Step 3: Write Sibling Review & Validate

Read `references/review-template.md`. Write the review in the same language as the Design Doc to `<doc-dir>/<doc-stem>.review.md` (unless the user specified a different path), stamping `doc_sha256` verbatim from Step 0.

Validate the review file:

```sh
node <skill-dir>/scripts/design-doc.mjs validate-review \
  --doc <path-to-design-doc.md> \
  --review <path-to-review.md>
```

- Pass `--json` if needed.
- Fix any validation errors (`DOC_HASH_MISMATCH`, `UNLINKED_RUBRIC_CONCERN`, `VERDICT_CONFLICTS_WITH_FINDINGS`, etc.) and re-run (up to 2 repair retries).

## Step 4: Report Findings

Share clickable `file://` links to both the Design Doc and `<doc-stem>.review.md`, summarize the `verdict`, highlight `blocking`/`high` findings and `concern` rubric aspects, and present your direct answers to the author's Help Wanted questions.
