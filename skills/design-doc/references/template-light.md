# Light Design Doc Template (Target <= 150 lines)

Use this template for `mode: light`. Write prose in the user's conversation language. Keep canonical H2 headings (either the English or Japanese form below).

## Frontmatter

```yaml
---
title: "<Short descriptive title>"
mode: light
status: draft
updated: YYYY-MM-DD
base_commit: <12-char SHA from detect-path, omit if not a git repo>
grounded_paths:
  - <existing/repo/path.ts>
---
```

## Required Sections (English / Japanese Headings)

```markdown
## Goal & Context <!-- or: ## 目的 / ## 背景と目的 -->
- **Problem**: What concrete problem or gap this change solves and why now.
- **Success Horizon**: Expected usage, scale, or lifespan (e.g., 1–2 years, ~X req/s).

## Non-Goals <!-- or: ## 非ゴール / ## スコープ外 -->
- Explicitly list adjacent features or refactors out of scope for this change.

## Proposed Design <!-- or: ## 設計方針 / ## 提案設計 -->
- **Boundary & Ownership**: Which module owns the new behavior and what crosses trust/module boundaries.
- **Contract / Data Flow**: Concise interface shapes, error boundaries, and state transitions (no step-by-step edit scripts).
- **Touched Files**:
  - `src/existing/file.ts` — role of change
  - `src/new/module.ts` (new) — planned file (mark `(new)` or `（新規）`)

## Alternatives Considered <!-- or: ## 代替案 / ## 検討した代替案 -->
### Alternative A: <Name of realistic competing option>
- **Pros / Why considered**: Concrete strength in this repo.
- **Trade-off / Why rejected**: Concrete cost, complexity, or scaling limit.
- **Revisit trigger**: Condition under which we would reconsider this option.

## Concerns & Risks <!-- or: ## 懸念点 / ## 懸念点とリスク -->
### Residual Risks <!-- or: ### 残存リスク -->
- Concrete failure mode or operational risk that remains even with the chosen design, plus mitigation.

### Help Wanted <!-- or: ### 助けてほしい点 -->
- Specific open judgment call or blind spot where reviewer input is requested (or state explicitly if none remain).

## Undecided / TBD <!-- or: ## 未決定事項 -->
| Item | Why Not Now | When | Owner |
| :--- | :--- | :--- | :--- |
| <Decision topic> | <Why deferring shortens lead time safely> | <Exact trigger/milestone> | <Role or person> |

*(Japanese headers: `| 項目 | 今決めない理由 | いつ決めるか | 誰が決めるか |`)*
*(If nothing is deferred, write an explicit 1–2 sentence statement explaining why all decisions are settled, e.g. `No undecided items — all interface and migration choices are resolved above.` / `未決定事項はなし — インターフェースと移行方針はすべて上記で確定済み。`)*

## Verification & Acceptance <!-- or: ## 検証基準 / ## 完了条件と検証 -->
- Executable checks that prove the design works (unit/integration tests, CLI checks, invariants).
- Explicit failure/edge cases that must be tested.
```
