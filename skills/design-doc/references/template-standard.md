# Standard Design Doc Template (Target <= 350 lines)

Use this template for `mode: standard` (cross-boundary, schema/API, migration, or scale-sensitive changes). Write prose in the user's conversation language. Keep canonical H2 headings (either English or Japanese).

## Frontmatter

```yaml
---
title: "<Short descriptive title>"
mode: standard
status: draft
updated: YYYY-MM-DD
base_commit: <12-char SHA from detect-path, omit if not a git repo>
grounded_paths:
  - <existing/repo/path-1.ts>
  - <existing/repo/path-2.ts>
---
```

## Required Sections (English / Japanese Headings)

```markdown
## Goal & Context <!-- or: ## 目的 / ## 背景と目的 -->
- **Problem**: Concrete problem, user/system pain, and why it must be solved now.
- **Scale & Lifespan Horizon**: Expected growth (records, tenants, QPS) and how long this design should hold.

## Non-Goals <!-- or: ## 非ゴール / ## スコープ外 -->
- Explicit exclusions so neither reviewers nor coding agents expand scope.

## Current State <!-- or: ## 現状と背景 / ## 現状 -->
- Grounded summary of existing modules, data flow, and constraints (cite real repo paths).
- Mark any planned future paths with `(new)` or `（新規）`.

## Proposed Design <!-- or: ## 設計方針 / ## 提案設計 -->
- **Architecture & Boundaries**: Module ownership, dependency direction, trust boundaries, and invariants.
- **Data / State Flow**: Schema changes, key contracts, failure modes, and idempotency/timeout behavior (avoid >35-line code dumps).
- **Affected Surface**: Existing files changed and planned files marked `(new)` / `（新規）`.

## Alternatives Considered <!-- or: ## 代替案 / ## 検討した代替案 -->
Require at least **2** real alternatives in `standard` mode:

### Alternative A: <Realistic Option 1>
- **Why considered**: Strength under current constraints.
- **Trade-off / Why rejected**: Concrete bottleneck, maintenance cost, or blast radius.
- **Revisit trigger**: Measurable condition to switch or revisit.

### Alternative B: <Realistic Option 2>
- **Why considered**: Strength under current constraints.
- **Trade-off / Why rejected**: Concrete bottleneck, maintenance cost, or blast radius.
- **Revisit trigger**: Measurable condition to switch or revisit.

## Concerns & Risks <!-- or: ## 懸念点 / ## 懸念点とリスク -->
### Residual Risks <!-- or: ### 残存リスク -->
- Specific technical, data-integrity, or operational risks accepted with the chosen design and their mitigations.

### Help Wanted <!-- or: ### 助けてほしい点 -->
- Decisions where the author lacks certainty or context and explicitly requests reviewer guidance (or state explicitly if none remain).

## Undecided / TBD <!-- or: ## 未決定事項 -->
| Item | Why Not Now | When | Owner |
| :--- | :--- | :--- | :--- |
| <Decision topic> | <Why deferring now is safe> | <Specific milestone/trigger> | <Role or person> |

*(Japanese headers: `| 項目 | 今決めない理由 | いつ決めるか | 誰が決めるか |`)*

## Scale, Migration & Operations <!-- or: ## スケール・移行・運用 -->
- **Scaling & Bottlenecks**: Growth limits and when sharding/caching/archiving becomes necessary.
- **Rollout & Rollback**: Expand/contract steps, backward compatibility, feature flags, and safe rollback path.
- **Observability**: Key metrics, logs, or alerts needed to verify health after release.

## Agent Working Boundaries <!-- or: ## エージェント作業境界 / ## 不変条件と制約 -->
- **Invariants (Must Never Break)**: Rules that implementing agents must preserve across sessions.
- **Guardrails & Forbidden Shortcuts**: Prohibited workarounds (e.g., skipping validation, weakening types, touching unrelated modules).
- **Source of Truth**: Which files/schemas govern behavior when ambiguity arises.

## Verification & Acceptance <!-- or: ## 検証基準 / ## 完了条件と検証 -->
- Concrete commands, test cases (happy path, boundary values, failure/recovery), and observable acceptance criteria.
```
