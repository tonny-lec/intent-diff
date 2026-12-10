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
