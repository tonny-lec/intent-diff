---
name: intent-diff
description: >-
  Generate a pre-push local HTML review brief comparing the current branch
  against its merge target so the user can verify AI changes against their
  stated intent and copy structured feedback back into chat. Use before `git
  push`, when asked for an intent diff / pre-push review, or to inspect local
  branch changes in a standalone HTML report.
---

# intent-diff Review Workflow

Produce a verified, line-anchored pre-push review brief (`report.html`) from a deterministic `DiffPacket`. Follow the 4-pass decomposition below so every claim and comment maps verbatim to extracted diff lines.

## Step 0: Preflight & Bundled CLI Resolution

This skill bundles a standalone ESM CLI at `scripts/intent-diff.mjs` inside the same directory as this `SKILL.md` (`<skill-dir>`). Using the co-located bundle guarantees schema and CLI version parity without separate installation (requires only Node.js `>=22` and `git`).

1. Resolve `<skill-dir>` (the directory containing this `SKILL.md`) and verify the bundled CLI runs:

```sh
node <skill-dir>/scripts/intent-diff.mjs --version
```

2. Only if `<skill-dir>/scripts/intent-diff.mjs` is missing, fall back to `intent-diff --version` on `PATH`.
3. If neither is runnable, stop and report the missing Node.js `>=22` or CLI requirement to the user — never fabricate an HTML report manually.

Let `CLI="node <skill-dir>/scripts/intent-diff.mjs"` in the steps below.

## Step 1: Extract the Deterministic Diff Packet

Run the CLI in the target repository (prefer writing intermediate files to a temporary or scratch directory rather than polluting the repo working tree):

```sh
node <skill-dir>/scripts/intent-diff.mjs extract --out /tmp/intent-diff-packet.json
```

Useful flags:
- `--base <ref>`: override auto-detected merge target (`origin/HEAD`, `main`, `master`).
- `--working-tree`: include uncommitted tracked/staged edits alongside committed branch changes.
- `--cwd <dir>`: target repository path.

If the repo has zero changed files (`files: []`), stop and inform the user there is nothing to review.

## Step 2: Gather Stated User Intents

List the user's explicit goals from the conversation (e.g., `I1`, `I2`, ...).
- If an intent was not explicitly discussed, mark its status `unverified` or infer conservatively from commit messages and note that in `rationale`. Never fabricate alignment.

## Step 3: 4-Pass Structured Review Decomposition

Read `/tmp/intent-diff-packet.json` and build `review.json` in four passes. Copy `packetHash`, `path`, `hunkId`, `side`, and `line` integers **verbatim** from `packet.json` — never count diff lines manually.

1. **Pass 1 — Reading-Order Groups (`groups`)**:
   - Assign **every** file with `contentOmitted: false` (`code` and `doc`, including 0-hunk mode/empty changes) to at least one group.
   - Omit `mechanical` / binary files (`contentOmitted: true`) from `groups`; the renderer automatically places them in a collapsed section.
   - Number `order` strictly `1..N` in recommended review order (core logic / highest risk first, supporting tests and docs after).
   - If splitting a multi-hunk file across groups, specify `hunkIds` explicitly so all `hunkId` values of that file are covered across groups.
2. **Pass 2 — Intent Alignment (`intents`)**:
   - Evaluate each stated intent as `aligned`, `partial`, `drift`, or `unverified`.
   - Attach `evidence` anchors (`{ path, side, line }` or `{ path }`).
3. **Pass 3 — Risks & Unverified Assumptions (`risks`)**:
   - Record concrete regressions, missing edge cases, security/boundary concerns, or unverified runtime assumptions with `severity` (`high` | `medium` | `low`).
4. **Pass 4 — Inline Line Comments (`comments`)**:
   - Add concise comments (`intent-check` | `risk` | `question` | `note`) only where they clarify non-obvious behavior, intent alignment, or risk.
   - Use `side: "new"` with `newLine` (for `add`/`context` lines) or `side: "old"` with `oldLine` (for `delete` lines).

Run `node <skill-dir>/scripts/intent-diff.mjs schema` at any time to inspect the full JSON Schema, or `validate --packet ... --review ...` to check without building HTML.

### Minimal Valid `review.json` Example

```json
{
  "schemaVersion": "1.0",
  "packetHash": "<exact 64-hex packetHash from packet.json>",
  "summary": {
    "headline": "Short summary of the branch changes",
    "overview": "1-3 sentences explaining what changed and key review focus.",
    "verdict": "ready"
  },
  "intents": [
    {
      "id": "I1",
      "statement": "User's stated requirement",
      "status": "aligned",
      "rationale": "Implemented in src/auth.ts and covered by unit test.",
      "evidence": [{ "path": "src/auth.ts", "side": "new", "line": 12 }]
    }
  ],
  "risks": [
    {
      "id": "R1",
      "severity": "low",
      "title": "Optional risk or assumption",
      "detail": "What could break or was not exercised.",
      "evidence": [{ "path": "src/auth.ts", "side": "new", "line": 18 }]
    }
  ],
  "groups": [
    {
      "id": "G1",
      "order": 1,
      "title": "Core behavior change",
      "summary": "Why these files should be read first.",
      "risk": "medium",
      "files": [{ "path": "src/auth.ts" }]
    }
  ],
  "comments": [
    {
      "id": "C1",
      "path": "src/auth.ts",
      "side": "new",
      "line": 12,
      "kind": "intent-check",
      "body": "Enforces I1 before persisting session state."
    }
  ]
}
```

## Step 4: Validate and Build the HTML Brief

Write `review.json` (e.g., `/tmp/intent-diff-review.json`) and run:

```sh
node <skill-dir>/scripts/intent-diff.mjs build \
  --packet /tmp/intent-diff-packet.json \
  --review /tmp/intent-diff-review.json \
  --out /tmp/intent-diff-report.html
```

- `build` enforces schema, `packetHash`, file/hunk/line anchor validity, and full non-mechanical file coverage before emitting HTML.
- If validation fails, read the `[CODE]` and `hint` fields (e.g., `Valid new lines: ...`, `UNCOVERED_FILE`), fix `review.json`, and re-run (up to 2 repair retries).

## Step 5: Deliver the Report to the User

Share a clickable `file://` link to the generated HTML report (e.g., `[intent-diff-report.html](file:///tmp/intent-diff-report.html)`), briefly summarize the verdict and any `drift`/`unverified` intents or `high` risks, and remind the user they can add line notes in the browser and click **Copy Feedback for Agent** to paste structured Markdown back.
