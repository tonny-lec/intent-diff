---
name: intent-diff
description: >-
  Generate an Author Walkthrough HTML brief (`report.html`) from the
  implementation session comparing the current branch against its merge target.
  Explains intent, reading order, GitHub-style changed-files overview & file
  tree navigation, change-map relations, design decisions (Why & alternatives),
  inline code annotations, and verified/unverified facts without self-grading.
  Pair with `intent-diff-review` in a separate session for independent
  verification.
---

# intent-diff Author Brief Workflow

Produce a verified, line-anchored Author Walkthrough HTML (`report.html`) from a deterministic `DiffPacket` and `Worksheet`. Keep evaluation strictly separate: **never** write self-verdicts (`ready`/`block`), alignment statuses, or self-review risks here—those belong to `intent-diff-review` in a separate session.

## Step 0: Preflight & Bundled CLI Resolution

This skill bundles a standalone ESM CLI at `scripts/intent-diff.mjs` inside the same directory as this `SKILL.md` (`<skill-dir>`). Using the co-located bundle guarantees schema and CLI version parity without separate installation (requires only Node.js `>=22` and `git`).

1. Verify the bundled CLI runs:

```sh
node <skill-dir>/scripts/intent-diff.mjs --version
```

2. Only if `<skill-dir>/scripts/intent-diff.mjs` is missing, fall back to `intent-diff --version` on `PATH`.
3. If neither is runnable, stop and report the missing Node.js `>=22` or CLI requirement to the user — never fabricate an HTML report manually.

## Step 1: Extract the Deterministic Diff Packet & Worksheet

Run the CLI in the target repository (write intermediate files to `/tmp` or a scratch directory rather than polluting the repo working tree):

```sh
node <skill-dir>/scripts/intent-diff.mjs extract \
  --out /tmp/intent-diff-packet.json \
  --worksheet /tmp/intent-diff-worksheet.json
```

Useful flags:
- `--base <ref>`: override auto-detected merge target (`origin/HEAD`, `main`, `master`).
- `--working-tree`: include uncommitted tracked/staged edits alongside committed branch changes.
- `--cwd <dir>`: target repository path.

If `/tmp/intent-diff-packet.json` has zero changed files (`files: []`), stop and inform the user there is nothing to review.

## Step 2: Fill `brief.json` Using the Worksheet Scaffold

Read `/tmp/intent-diff-worksheet.json` (and `/tmp/intent-diff-packet.json` for diff lines). Start from `worksheet.skeleton` and follow the checklist below so output quality stays consistent regardless of model size:

1. **Summary (`summary`)**:
   - Write a concise `headline` and 1–3 sentence `overview` describing what changed and where to focus.
2. **Stated Intents (`intents`)**:
   - List each explicit user goal from the conversation (`I1`, `I2`, ...). If none were stated in the conversation, ask the user briefly for the intended goal(s) before drafting `brief.json`.
   - Include `authorSummary` (how the implementation addresses it) and `evidence` anchors (`{ path, side, line }` or `{ path }`).
3. **Reading-Order Groups (`groups`) & Change Map (`relations`)**:
   - Assign **every** file in `worksheet.files` (all non-mechanical files, including 0-hunk mode/empty changes) to at least one group numbered strictly `1..N` (core behavior / highest complexity first, tests and docs after).
   - Omit `worksheet.omittedMechanicalFiles`; the renderer collapses them automatically.
   - Add concise `relations` edges (`{ from, to, label }`, e.g. `validates`, `calls`, `tests`) between groups to generate the Change Map SVG (`from !== to`).
4. **Design Decisions (`decisions` or `noDecisionsReason`)**:
   - For each non-trivial choice, record `id`, `title`, `choice`, `reason` (Why), `alternatives` (what was rejected and why), and `evidence`.
   - If the change is purely mechanical/trivial with no design choices, leave `decisions: []` and provide a concrete `noDecisionsReason` (>= 10 characters).
5. **Verification Facts (`verification`)**:
   - List only checks/commands actually executed and observed in `verification.verified`.
   - Explicitly list untested paths, environment assumptions, or skipped checks in `verification.unverified`.
6. **GitHub-Style Inline Code Annotations (`annotations`)**:
   - Copy `packetHash`, `path`, `hunkId`, `side`, and `line` integers **verbatim** from `worksheet.files` (`validOldLines` / `validNewLines`) — never count diff lines manually.
   - Use `kind`: `why` (design intent), `tradeoff` (pros/cons), `walkthrough` (control flow), or `assumption` (runtime premise).
   - **Quality Gate**: Every substantive code file (`requiresExplanation: true` in `worksheet.files`) must have at least 1 inline annotation (or a non-empty `note` on its `groups[].files[]` ref).

Run `node <skill-dir>/scripts/intent-diff.mjs schema --kind brief` at any time to inspect the full JSON Schema, or `validate-brief --packet ... --brief ...` to check without rendering HTML.

### Minimal Valid `brief.json` Example

```json
{
  "schemaVersion": "2.0",
  "packetHash": "<exact 64-hex packetHash from packet.json>",
  "summary": {
    "headline": "Add empty-username guard on login",
    "overview": "Rejects empty usernames early in login before hitting session lookup."
  },
  "intents": [
    {
      "id": "I1",
      "statement": "Reject empty username on login",
      "authorSummary": "Added an explicit falsy check at the start of login().",
      "evidence": [{ "path": "src/auth.ts", "side": "new", "line": 2 }]
    }
  ],
  "groups": [
    {
      "id": "G1",
      "order": 1,
      "title": "Login validation guard",
      "summary": "Core authentication input guard.",
      "files": [{ "path": "src/auth.ts" }]
    }
  ],
  "relations": [],
  "decisions": [
    {
      "id": "D1",
      "title": "Return boolean instead of throwing",
      "choice": "Return false on empty username",
      "reason": "Matches existing login() return contract without breaking callers.",
      "alternatives": "Throwing ValidationError would require updating all route handlers.",
      "evidence": [{ "path": "src/auth.ts", "side": "new", "line": 2 }]
    }
  ],
  "verification": {
    "verified": ["npm test -- test/auth.test.ts: 3 passed"],
    "unverified": ["Production middleware caller behavior under whitespace-only strings"]
  },
  "annotations": [
    {
      "id": "A1",
      "path": "src/auth.ts",
      "side": "new",
      "line": 2,
      "kind": "why",
      "body": "Enforces I1 early so empty usernames never reach session lookup."
    }
  ]
}
```

## Step 3: Validate and Build the Author Brief HTML

Write `brief.json` (e.g., `/tmp/intent-diff-brief.json`) and run:

```sh
node <skill-dir>/scripts/intent-diff.mjs build \
  --packet /tmp/intent-diff-packet.json \
  --brief /tmp/intent-diff-brief.json \
  --out /tmp/intent-diff-report.html
```

- `build` validates schema, `packetHash`, file/hunk/line anchors, group relations, explanation coverage, and decisions/verification gates before writing HTML atomically.
- If validation fails, read the `[CODE]` and `hint` fields (e.g., `Valid new lines: ...`, `MISSING_FILE_EXPLANATION`), repair `brief.json`, and re-run (up to 2 repair retries).

## Step 4: Deliver the Brief & Hand Off to Separate Review

Share a clickable `file://` link to the generated HTML report (e.g., `[intent-diff-report.html](file:///tmp/intent-diff-report.html)`), and include:
1. A concise **Changed Files** summary derived from `/tmp/intent-diff-packet.json` (total files, `added` / `modified` / `deleted` / `renamed` counts, `+additions -deletions`, and a compact status list of key files).
2. A brief summary of the stated intents and `verification.unverified` gaps.
3. Next steps for independent review:
   - Run `intent-diff-review` in a **separate session** pointing at that HTML file path to perform an independent review.
   - Once `intent-diff-review` completes, simply **reload the browser tab** to see the merged review findings, and use **Copy Feedback** to paste accepted fixes back into this implementation session.
