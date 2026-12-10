# intent-diff

Local pre-push review tool that compares branch changes against the merge target and generates a serverless single-file HTML brief with AI review comments to verify intent alignment and reduce cognitive debt.

## Requirements

- Node.js `>= 22.0.0`
- Git

## Setup

```sh
npm install
npm run check
```

After building (`npm run build`), the CLI entrypoint is `./dist/cli/main.js` (or `intent-diff` when linked globally via `npm link`).

## CLI Commands

1. **Extract a deterministic diff packet** (`merge-base(<base>, HEAD)..HEAD` by default):

```sh
node dist/cli/main.js extract --out /tmp/packet.json
# Include uncommitted tracked changes:
node dist/cli/main.js extract --working-tree --out /tmp/packet.json
# Specify merge target explicitly:
node dist/cli/main.js extract --base main --out /tmp/packet.json
```

2. **Inspect the review JSON Schema**:

```sh
node dist/cli/main.js schema
```

3. **Validate a review JSON against the packet**:

```sh
node dist/cli/main.js validate --packet /tmp/packet.json --review /tmp/review.json
```

4. **Validate and build a self-contained single-file HTML report**:

```sh
node dist/cli/main.js build --packet /tmp/packet.json --review /tmp/review.json --out /tmp/report.html
```

Open `/tmp/report.html` directly in any browser (`file://`, no server required). Review states and line notes persist locally per `packetHash` in `localStorage`, and **Copy Feedback for Agent** formats flagged intents and line notes into Markdown for pasting back into your coding agent.

## Bundled Agent Skill

See [skills/intent-diff/SKILL.md](skills/intent-diff/SKILL.md) for the model-agnostic 4-pass review generation workflow that pairs with the CLI validation gate.
