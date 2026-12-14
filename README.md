# intent-diff

Local pre-push review toolkit that splits **Author Walkthrough** generation (`intent-diff`) from **Independent Review** (`intent-diff-review`) to minimize cognitive debt and keep review quality consistent across reasoning levels.

## Workflow

1. **Implementation Session (`intent-diff`)**:
   Extracts a deterministic `DiffPacket` + worksheet, documents stated intents, reading order, change-map relations, design decisions (`choice` / `reason` / `alternatives`), inline `why`/`tradeoff` annotations, and `verified` vs `unverified` facts—without self-grading—and builds a standalone single-file HTML brief (`report.html`) featuring a GitHub-style **Changed Files** overview (status badges `A`/`M`/`D`/`R`, 5-block diffstat bars, status filters, Path/Groups toggle) and a collapsible **Code Diff** file tree sidebar.
2. **Separate Review Session (`intent-diff-review`)**:
   Unpacks `packet`, `brief`, and a fresh review worksheet from `report.html` (stripping any prior review to prevent anchoring), evaluates a fixed 6-aspect rubric (`intent-alignment`, `correctness-edge-cases`, `blast-radius-compatibility`, `security-reliability`, `author-claim-consistency`, `verification-adequacy`), and atomically merges findings **in-place** back into `report.html`.
3. **Human Triage & Feedback Loop**:
   Reload `report.html` in any browser (`file://`, no server required), inspect the Brief & threaded Author/Reviewer Code Diff, toggle **Fix / Dismiss** on findings, and click **Copy Feedback** to paste accepted fixes and line notes back into the implementation session.

## Requirements

- Node.js `>= 22.0.0`
- Git

## Install

### 1. Agent Skills (Recommended — includes bundled CLI)

Both `skills/intent-diff/` and `skills/intent-diff-review/` bundle the zero-dependency standalone CLI at `scripts/intent-diff.mjs`:

```sh
npx skills add tonny-lec/intent-diff
```

### 2. Antigravity Plugin

Clone directly into your Antigravity plugins directory (`plugin.json` is included at the repository root):

```sh
git clone https://github.com/tonny-lec/intent-diff.git ~/.gemini/config/plugins/intent-diff
```

### 3. Standalone Global CLI

```sh
npm install -g github:tonny-lec/intent-diff
```

## Take the Helm

Use `$take-the-helm` to compare your original goal with the implementation. The first pass is read-only. It identifies what can be simplified, what would break, and what needs a decision. Approve individual changes before editing.

The [standalone skill](skills/take-the-helm/SKILL.md) includes its [decision criteria](skills/take-the-helm/references/overengineering.md) and [evaluation scenarios](skills/take-the-helm/evals/scenarios.md). Edit it here. To maintain copies in other Git checkouts, register each existing skills directory once in this checkout. The sync script uses Python 3 and Git.

```sh
git config --local --add sharedSkills.directory /absolute/path/to/skills
./scripts/sync-shared-skills.sh --check
./scripts/sync-shared-skills.sh
```

`--check` exits with status 1 on drift. Review local edits in each destination before syncing. The script copies the skill without staging, committing, or installing plugins.

## CLI Commands

1. **Extract a deterministic diff packet & Author Brief worksheet**:

```sh
intent-diff extract --out /tmp/packet.json --worksheet /tmp/worksheet.json
# Include uncommitted tracked changes:
intent-diff extract --working-tree --out /tmp/packet.json --worksheet /tmp/worksheet.json
# Specify merge target explicitly:
intent-diff extract --base main --out /tmp/packet.json
```

2. **Inspect JSON Schemas (`brief` or `review`)**:

```sh
intent-diff schema --kind brief
intent-diff schema --kind review
```

3. **Validate & build the Author Brief HTML**:

```sh
intent-diff validate-brief --packet /tmp/packet.json --brief /tmp/brief.json
intent-diff build --packet /tmp/packet.json --brief /tmp/brief.json --out /tmp/report.html
```

4. **Unpack for separate-session review, validate, and merge in-place**:

```sh
intent-diff unpack --html /tmp/report.html --out /tmp/review-ctx.json
intent-diff validate-review --html /tmp/report.html --review /tmp/review.json
intent-diff merge-review --html /tmp/report.html --review /tmp/review.json
```

## Development

```sh
npm install
npm run bundle:skill  # rebuild scripts/intent-diff.mjs in both skills
npm run check         # lint + typecheck + test + build
```

See [skills/intent-diff/SKILL.md](skills/intent-diff/SKILL.md) and [skills/intent-diff-review/SKILL.md](skills/intent-diff-review/SKILL.md) for the complete agent workflows.

---

## Standalone Design Doc Skills (`design-doc` & `design-doc-review`)

This repository also ships a standalone, uncoupled pair of skills for pre-implementation Design Docs built around two principles: surfacing real uncertainty before coding (**Alternatives Considered**, **Concerns & Help Wanted**, **Undecided 4-tuple**) and serving as a **Shared Ground** for both humans and coding agents.

### Design Doc Workflow

1. **Authoring (`design-doc`)**:
   Inspects the repository first, runs a scope gate (`Skip` / `light` / `standard`), conducts an adaptive 2–5 question interview on non-obvious tradeoffs and constraints, selects a leak-safe output path with `design-doc detect-path`, writes a concise Markdown Design Doc (in the user's conversation language), and verifies structure, line budget, and repo grounding via `design-doc validate`.
2. **Independent Review (`design-doc-review`)**:
   Evaluates a Design Doc in a separate session against a fixed 6-aspect rubric (`problem-and-scope`, `alternatives-depth`, `concerns-honesty`, `undecided-hygiene`, `agent-shared-ground`, `codebase-grounding`), answers the author's Help Wanted questions, writes a sibling `<name>.review.md` bound by `doc_sha256`, and validates the review via `design-doc validate-review`.

### Design Doc CLI Commands

```sh
design-doc detect-path --slug <slug> [--cwd <dir>] [--date <YYYY-MM-DD>] [--json]
design-doc validate --doc <path> [--cwd <dir>] [--json]
design-doc hash --doc <path>
design-doc validate-review --doc <path> --review <path> [--json]
```

See [skills/design-doc/SKILL.md](skills/design-doc/SKILL.md) and [skills/design-doc-review/SKILL.md](skills/design-doc-review/SKILL.md) for details.

---

## Single-File Code Comprehension Skill (`code-guide`)

This repository also ships `code-guide`, a standalone skill and zero-dependency CLI for reducing **Comprehension Debt**, **Cognitive Debt**, and **Intent Debt** on a single source file—especially AI-generated code or unfamiliar languages/frameworks.

### `code-guide` Workflow

1. **Extract (`code-guide extract`)**:
   Deterministically extracts line-numbered source lines, `fileSha256`, `gitCommit`, optional `--focus <symbol|start-end>`, and static import/symbol/archetype hints into `packet.json` and a starter `worksheet.json`.
2. **Ground & Author**:
   Reads immediate callers, imported types, sibling tests, and recent git log (read-only) to avoid fabricated intent, then populates the 7-section guide JSON (`overview` + flow steps, plain-language `algorithm`, 3-tier `sections` with `fact`/`idiom`/`inference` evidence tags, `boundaries`, universal ↔ language `idioms`, `watchouts`, `vocabulary` with AI prompt phrases, and a collapsible `thoughtExperiment`).
3. **Validate & Build (`code-guide validate` / `code-guide build`)**:
   Verifies schema rules, line bounds, symbol grounding, and tier budgets, then builds a self-contained offline Editorial single-column HTML guide paired with a sticky TOC rail and click-synchronized Source Code column (`<slug>-guide.html`, defaulting to `/tmp/`).

### `code-guide` CLI Commands

```sh
code-guide extract --file <path> [--cwd <dir>] [--focus <symbol|start-end>] [--lang ja|en] [--out <packet.json>] [--worksheet <worksheet.json>]
code-guide schema [--out <path>]
code-guide validate --packet <packet.json> --guide <guide.json> [--json]
code-guide build --packet <packet.json> --guide <guide.json> [--out <html-path>]
```

See [skills/code-guide/SKILL.md](skills/code-guide/SKILL.md) for details.
