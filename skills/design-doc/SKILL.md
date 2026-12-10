---
name: design-doc
description: >-
  Collaboratively author a grounded, concise Design Doc Markdown before
  implementing non-trivial features, API/schema changes, or architectural
  refactors. Inspects the codebase first, classifies scope (Skip / light /
  standard), interviews the user only on unresolved uncertainties and
  trade-offs, and validates structure, repo links, and line budgets with the
  bundled CLI. Do NOT use for trivial bug fixes, copy edits, or purely
  mechanical changes.
---

# Design Doc Authoring Workflow

Produce a concise, repo-grounded Design Doc that both human reviewers and future coding agents can rely on as a **Shared Ground**. Keep evaluation independent: **never** write self-review verdicts (`approve` / `revise` / `block`) or rubber-stamp your own design—leave evaluation to `design-doc-review` in a separate session.

## Step 0: Preflight, Codebase Read & Scope Gate

This skill bundles a standalone ESM CLI at `scripts/design-doc.mjs` inside the same directory as this `SKILL.md` (`<skill-dir>`).

1. Verify the bundled CLI runs:

```sh
node <skill-dir>/scripts/design-doc.mjs --version
```

   Only if `<skill-dir>/scripts/design-doc.mjs` is missing, fall back to `design-doc --version` on `PATH`. If neither works, stop and report the missing Node.js `>=22` or CLI requirement.

2. **Inspect the repository first (read-only)**:
   Read relevant existing source files, directory layout, glossaries, ADRs, or tests before asking any questions. Never ask the user about facts visible in the repo.

3. **Run the Scope Gate**:
   - **Skip**: If the task is a trivial bug fix, copy/style tweak, or single-file mechanical edit with no non-obvious boundary or trade-off, tell the user a Design Doc is unnecessary overhead and recommend proceeding directly.
   - **`light`** (target <= 150 lines, warn > 180, hard cap 300): Scoped feature or behavior change within 1–2 modules with a clear boundary.
   - **`standard`** (target <= 350 lines, warn > 400, hard cap 650): Multi-module, cross-boundary, schema/API contract, migration, or scale-sensitive change.

## Step 1: Adaptive Interview (2–5 Targeted Questions)

Ask **only** what cannot be verified from the codebase, in 1–2 concise batches (2–5 questions total, with a clear recommended default for each):

1. **Horizon & Scale**: Expected traffic, data volume, or lifespan ("how long must this design hold?").
2. **Non-Goals**: What looks tempting or adjacent that we explicitly exclude now?
3. **Real Alternatives**: Which competing approaches are genuinely viable here, and which trade-off axis matters most?
4. **Concerns & Help Wanted**: Where do genuine uncertainties remain where human/reviewer input is needed?
5. **Undecided / Deferrable**: What can safely be deferred until implementation, and who/when decides it?

Skip any question already answered in the user's prompt or codebase.

## Step 2: Detect Safe Output Path & Base Commit

Run `detect-path` to find existing design doc folders, check for public doc-site leak risks (VitePress, Docusaurus, MkDocs, Sphinx, etc.), and capture the current `HEAD` commit:

```sh
node <skill-dir>/scripts/design-doc.mjs detect-path \
  --slug <kebab-case-slug> \
  --cwd <repo-root> \
  --json
```

Optional flag: `--date <YYYY-MM-DD>`.
- If `warning` is non-empty (e.g., `docs/` is built by a public doc generator), surface it to the user and use the recommended safe directory (such as `.design-docs/`) unless the user confirms otherwise.

## Step 3: Draft the Design Doc

Read the quality bar and the matching template before writing:
- Always read `references/quality-principles.md`.
- Read `references/template-light.md` for `light` mode, or `references/template-standard.md` for `standard` mode.

Draft rules:
- **Language**: Write the Design Doc in the user's conversation language (English or Japanese). Keep canonical headings from the template so validation succeeds cleanly.
- **Real Alternatives**: Never invent strawman options. State concrete trade-offs, rejection reasons, and the condition under which the choice should be revisited.
- **Honest Concerns**: Separate **Residual Risks** from **Help Wanted** (questions where you genuinely want reviewer judgment).
- **Undecided 4-Tuple**: Every deferred item MUST have a Markdown table row with `Item | Why Not Now | When | Owner` (no empty cells or `TBD` placeholders), or an explicit explanation of why nothing is deferred.
- **Shared Ground, Not Code Script**: Define invariants, interface boundaries, failure handling, and executable verification criteria. Do **not** include step-by-step file edit recipes or >35-line code dumps.
- **Mark Planned Files**: Mark newly proposed file paths with `(new)` or `（新規）` on the same line so grounding checks distinguish them from existing files.

## Step 4: Validate & Hand Off

Write the Design Doc to the chosen path and run the validator:

```sh
node <skill-dir>/scripts/design-doc.mjs validate \
  --doc <path-to-design-doc.md> \
  --cwd <repo-root>
```

- Pass `--json` if structured output is needed.
- Fix any `[ERROR]` issues (and address warnings where practical) and re-run `validate` (up to 2 repair retries).
- Report: clickable `file://` link to the Design Doc, selected `mode`, line count vs budget, any remaining warnings, and recommend running `design-doc-review` in a **separate session** for independent review before implementation.
