---
name: intent-diff-review
description: >-
  Independently review an `intent-diff` Author Brief HTML file in a separate
  session and merge the review findings in-place into the same HTML file.
  Evaluates a fixed 6-aspect rubric, cross-checks author explanations against
  actual code, and updates the HTML atomically so the user simply reloads.
---

# intent-diff-review Independent Review Workflow

Conduct an independent, unbiased review of an `intent-diff` Author Brief HTML (`report.html`), verify the author's claims against the actual diff (and read-only surrounding code when the repository is accessible), and merge your findings **in-place** into the same HTML file.

## Step 0: Preflight & Bundled CLI Resolution

This skill bundles a standalone ESM CLI at `scripts/intent-diff.mjs` inside the same directory as this `SKILL.md` (`<skill-dir>`).

1. Verify the bundled CLI runs:

```sh
node <skill-dir>/scripts/intent-diff.mjs --version
```

2. Only if `<skill-dir>/scripts/intent-diff.mjs` is missing, fall back to `intent-diff --version` on `PATH`.
3. If neither is runnable, stop and report the missing Node.js `>=22` or CLI requirement to the user.

## Step 1: Unpack the HTML Bundle & Review Worksheet

Extract `packet`, `brief`, `briefHash`, and the deterministic `worksheet` from the target HTML file (write to `/tmp` or a scratch file):

```sh
node <skill-dir>/scripts/intent-diff.mjs unpack \
  --html <path-to-report.html> \
  --out /tmp/intent-diff-review-ctx.json
```

`unpack` intentionally strips any previous `review` payload so re-reviews start completely unanchored.

## Step 2: Gather Minimal Read-Only Context (Optional Repo Check)

Read `/tmp/intent-diff-review-ctx.json`.
- Your primary source of truth is the embedded `packet` (exact diff hunks) and `brief` (author claims, decisions, annotations, verification facts).
- If the local repository is accessible in the current workspace, inspect **only the minimum necessary read-only surrounding context** (e.g., full bodies of modified files or direct callers/callees/tests of changed symbols) to catch bugs invisible in 3-line diff context.
- If no local repository is present or accessible, complete the review cleanly using the unpacked HTML bundle alone and note any uninspectable external context.

## Step 3: Evaluate the Fixed 6-Aspect Rubric & Build `review.json`

Start from `ctx.worksheet.skeleton` and copy `packetHash`, `briefHash`, `intentId`, `groupId`, and line numbers from `ctx.worksheet.fileLineRanges` **verbatim**.

Evaluate every single item below:

1. **6-Aspect Fixed Rubric (`rubric`)** — must contain all 6 aspects:
   - `intent-alignment`: Does the diff actually satisfy each stated intent?
   - `correctness-edge-cases`: Boundary values, null/`NaN`/empty inputs, error handling, state transitions.
   - `blast-radius-compatibility`: Callers, schemas, public contracts, downstream breakage.
   - `security-reliability`: Trust boundaries, auth, secrets/PII, timeouts, retries, idempotency.
   - `author-claim-consistency`: Compare `brief.annotations`, `brief.decisions`, and `brief.intents[].authorSummary` against the real code. Flag any mismatch or omission as `contradiction`!
   - `verification-adequacy`: Do `brief.verification.verified` checks actually cover the risky code paths?
   - Status is `pass`, `concern`, or `n/a` with concrete evidence in `rationale`.
   - **Quality Gate**: Every rubric entry with `status: "concern"` MUST specify `linkedFindingIds` pointing to concrete IDs in `risks` or `comments`, with at least one anchored to a diff line (`side` + `line`).
2. **Intent Judgments (`intentJudgments`)**:
   - Judge every intent in `ctx.worksheet.intentsToJudge` (`aligned` | `partial` | `drift` | `unverified`) with independent `rationale` and `evidence`.
3. **Group Risk Ratings (`groupRisks`)**:
   - Assign `high` | `medium` | `low` to every group in `ctx.worksheet.groupsToRate`.
4. **Risks (`risks`) & Inline Review Comments (`comments`)**:
   - Record concrete issues in `risks` (`high` | `medium` | `low`) and place line-anchored `comments` (`contradiction` | `risk` | `drift` | `question` | `note`) directly on the relevant diff lines (`side: "new"` or `"old"`).
   - Set overall `verdict`: `ready`, `needs-attention`, or `block`.

Run `node <skill-dir>/scripts/intent-diff.mjs schema --kind review` at any time to inspect the full JSON Schema, or `validate-review --html <report.html> --review ...` to verify before merging.

### Minimal Valid `review.json` Example

```json
{
  "schemaVersion": "2.0",
  "packetHash": "<exact 64-hex packetHash from unpacked context>",
  "briefHash": "<exact 64-hex briefHash from unpacked context>",
  "verdict": "ready",
  "overview": "Independent review verified the login guard matches stated intent and existing callers.",
  "intentJudgments": [
    {
      "intentId": "I1",
      "status": "aligned",
      "rationale": "Falsy user check rejects empty strings before session lookup.",
      "evidence": [{ "path": "src/auth.ts", "side": "new", "line": 2 }]
    }
  ],
  "rubric": [
    { "aspect": "intent-alignment", "status": "pass", "rationale": "login() enforces empty-user rejection." },
    { "aspect": "correctness-edge-cases", "status": "pass", "rationale": "Boolean return handles empty string safely." },
    { "aspect": "blast-radius-compatibility", "status": "pass", "rationale": "Signature and return type unchanged." },
    { "aspect": "security-reliability", "status": "pass", "rationale": "No secret or trust-boundary regression." },
    { "aspect": "author-claim-consistency", "status": "pass", "rationale": "Annotation A1 matches line 2 behavior." },
    { "aspect": "verification-adequacy", "status": "pass", "rationale": "Unit test covers empty username case." }
  ],
  "groupRisks": [
    { "groupId": "G1", "risk": "low" }
  ],
  "risks": [],
  "comments": []
}
```

## Step 4: Validate & Merge In-Place into the HTML Report

Write `review.json` (e.g., `/tmp/intent-diff-review.json`) and run `merge-review` (omitting `--out` atomically updates `--html` in-place):

```sh
node <skill-dir>/scripts/intent-diff.mjs merge-review \
  --html <path-to-report.html> \
  --review /tmp/intent-diff-review.json
```

- `merge-review` validates schema, `packetHash`, `briefHash`, 1:1 intent/group coverage, all 6 rubric aspects, concern-to-finding anchors, and diff line numbers before atomically overwriting the HTML file.
- If validation fails, read the `[CODE]` and `hint` fields (e.g., `UNLINKED_RUBRIC_CONCERN`, `Valid new lines: ...`), fix `review.json`, and re-run (up to 2 repair retries).

## Step 5: Report Findings & Prompt Browser Reload

Share the clickable `file://` link to the updated HTML report, summarize the `verdict`, any `concern` rubric aspects or `high`/`medium` risks, and remind the user:
- Simply **reload the browser tab** to view the integrated review alongside the author's explanations.
- Toggle **Fix / Dismiss** on reviewer findings and click **Copy Feedback** to copy accepted items back into the implementation session.
