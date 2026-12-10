# intent-diff

Local pre-push review tool that compares branch changes against the merge target and generates a serverless single-file HTML brief with AI review comments to verify intent alignment and reduce cognitive debt.

## Requirements

- Node.js `>= 22.0.0`
- Git

## Install

### 1. Agent Skill (Recommended — 1 command, includes bundled CLI)

`skills/intent-diff/` bundles a zero-dependency standalone CLI at `scripts/intent-diff.mjs`, so installing the skill gives your coding agent both the workflow and the CLI immediately:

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

1. **Extract a deterministic diff packet** (`merge-base(<base>, HEAD)..HEAD` by default):

```sh
intent-diff extract --out /tmp/packet.json
# Include uncommitted tracked changes:
intent-diff extract --working-tree --out /tmp/packet.json
# Specify merge target explicitly:
intent-diff extract --base main --out /tmp/packet.json
```

2. **Inspect the review JSON Schema**:

```sh
intent-diff schema
```

3. **Validate a review JSON against the packet**:

```sh
intent-diff validate --packet /tmp/packet.json --review /tmp/review.json
```

4. **Validate and build a self-contained single-file HTML report**:

```sh
intent-diff build --packet /tmp/packet.json --review /tmp/review.json --out /tmp/report.html
```

Open `/tmp/report.html` directly in any browser (`file://`, no server required). Review states, file collapse states, and line notes persist locally per `packetHash` in `localStorage`, and **Copy Feedback for Agent** formats flagged intents and line notes into Markdown for pasting back into your coding agent.

## Development

```sh
npm install
npm run check         # lint + typecheck + test + build
npm run bundle:skill  # rebuild skills/intent-diff/scripts/intent-diff.mjs
```

See [skills/intent-diff/SKILL.md](skills/intent-diff/SKILL.md) for the model-agnostic 4-pass review generation workflow.
