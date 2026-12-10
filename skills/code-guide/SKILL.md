---
name: code-guide
description: >-
  Generate an Editorial single-column HTML comprehension guide paired with a
  scroll-synchronized Source Code column for a single source file to reduce Comprehension, Cognitive, and Intent Debt. Explains plain-language
  algorithm, core mechanics with sample traces and alternatives, external
  boundaries, universal concepts vs language idioms, failure modes/AI watchouts,
  prompting vocabulary, and a collapsible thought experiment—backed by line
  grounding and deterministic CLI validation.
---

# Single-File Code Comprehension Guide (`code-guide`)

Produce a verified, offline Editorial HTML guide (`<slug>-guide.html`, pairing a boxless vertical guide and TOC rail with a scroll-synchronized Source Code column) from a deterministic `CodeGuidePacket` and `Worksheet`. Keep the subject strictly scoped to the **single target file**, never invent unverified design intent, and never copy full source code or raw HTML/Mermaid into JSON fields.

## Step 0: Preflight & Bundled CLI Resolution

This skill bundles a standalone ESM CLI at `scripts/code-guide.mjs` inside the same directory as this `SKILL.md` (`<skill-dir>`). Requires only Node.js `>=22`.

1. Verify the bundled CLI runs:

```sh
node <skill-dir>/scripts/code-guide.mjs --version
```

2. Only if `<skill-dir>/scripts/code-guide.mjs` is missing, fall back to `code-guide --version` on `PATH`.
3. If neither is runnable, stop and report the missing Node.js `>=22` or CLI requirement—never fabricate an HTML guide manually.

## Step 1: Extract the Packet & Starter Worksheet

Run `extract` targeting the single file (write intermediate files to `/tmp/` so the repository stays clean):

```sh
node <skill-dir>/scripts/code-guide.mjs extract \
  --file <path/to/target-file> \
  --lang ja \
  --out /tmp/code-guide-packet.json \
  --worksheet /tmp/code-guide-worksheet.json
```

Useful flags:
- `--lang ja|en`: match the user's conversation language (`ja` or `en`).
- `--focus <symbol|start-end>`: scope highlights on large files (> 300 lines, required > 5,000 lines) or when the user asks about a specific function/range.
- `--cwd <dir>`: repository root for relative `displayPath`.

## Step 2: Read-Only Grounding (Prevent False Intent)

Read `/tmp/code-guide-packet.json` and `/tmp/code-guide-worksheet.json`. To avoid fabricating post-hoc design reasons:
- **Keep the target file as the sole subject**, but run targeted read-only checks on:
  - immediate callers (search where exported symbols are invoked),
  - imported type/interface definitions,
  - sibling unit tests (for realistic sample values and boundary assumptions),
  - `git log -n 3 -- <file>` (only if recent commit messages explain why a non-obvious pattern exists).
- Tag every design explanation honestly using `evidence`:
  - `fact`: directly observed in this file or verified during read-only grounding.
  - `idiom`: standard language or framework convention.
  - `inference`: plausible hypothesis not directly proven in code (explain uncertainty in `evidenceNote`).

## Step 3: Author `guide.json` from `worksheet.skeleton`

Run `node <skill-dir>/scripts/code-guide.mjs schema` whenever you need the full JSON Schema. Fill `/tmp/code-guide.json` starting from `worksheet.skeleton`:

1. **Choose `archetype`**:
   - `transform`: data parsing, formatting, calculation, pure transformation (trace data shape changes).
   - `workflow`: API handlers, CLI pipelines, I/O orchestration (trace chronological execution & errors).
   - `ui`: components, hooks, state machines (trace Props → State → Render → Events → Side Effects).
   - `declarative`: type definitions, schemas, config, re-exports (keep `sections` light; `core` may be `0`).
2. **1. Overview (`overview`)**: 1-sentence role, realistic business context example, inputs/outputs/side-effects contract, verified `callers`, and `flowSteps` (`2..10` items) so the CLI draws the flow diagram safely.
3. **2. Plain-Language Algorithm (`algorithm`)**: `1..12` sequential steps (`step: 1..N`) without language syntax, each anchored with `lineRange`. For `declarative`, list the rules/contracts defined by the file.
4. **3. Core Mechanics & Tiering (`sections`)**:
   - Enforce cognitive load tiers: `core` (`1..5`, or `0..5` for `declarative`) for essential logic, `supporting` for 1–2 line summaries, `boilerplate` for plumbing/imports/types (collapsed by default in HTML).
   - Every `core` section in non-`declarative` files MUST include `alternative` (why this syntax/pattern vs another) and at least 1 `core` section MUST include `traceExample` (concrete sample data step-by-step).
   - List real identifiers from the file in `symbols` when applicable.
5. **4. External Boundaries (`boundaries`)**: separate `explicit-import` dependencies from `implicit-framework` contracts/conventions.
6. **5. Universal Concepts ↔ Language Idioms (`idioms`)**: extract only constructs genuinely present and important in this file across the 5 axes (`types-contracts`, `async-time`, `declarative-data`, `side-effects-state`, `language-framework-idiom`).
7. **6. Implicit Assumptions, Failure Modes & Watchouts (`watchouts`)**: `0..5` honest notes covering `invariant`, `failure-mode`, and `ai-watchout` (objective notes on AI-generated verbosity or fragile error handling; never praise bad code as "robust design").
8. **7. Vocabulary & Thought Experiment (`vocabulary`, `thoughtExperiment`)**:
   - `3..5` keywords, each with `universalMeaning` and a 1-line `aiPromptPhrase` usable to instruct an AI.
   - `1` `thoughtExperiment` simulating a concrete requirement change, with `answer` (`targetLines`, `approach`, `aiPromptExample`, `pitfall`) hidden behind a collapsible UI panel.

## Step 4: Validate & Build the Editorial HTML

1. Validate `/tmp/code-guide.json` against `/tmp/code-guide-packet.json`:

```sh
node <skill-dir>/scripts/code-guide.mjs validate \
  --packet /tmp/code-guide-packet.json \
  --guide /tmp/code-guide.json
```

   Fix any validation errors (up to 2 repair retries) before building.

2. Build the self-contained Editorial HTML (defaults to `/tmp/<slug>-guide.html` unless `--out` is passed):

```sh
node <skill-dir>/scripts/code-guide.mjs build \
  --packet /tmp/code-guide-packet.json \
  --guide /tmp/code-guide.json \
  --out /tmp/code-guide.html
```

3. Present the clickable `file://` link to the generated HTML along with a brief 2–3 line orientation of the file's archetype and core takeaway.
