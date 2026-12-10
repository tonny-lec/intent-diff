# Independent Design Doc Review Template

Write the review in the same language as the reviewed Design Doc. Preserve the exact `doc_sha256` from `design-doc hash --doc <path>`, the 6 canonical rubric aspect IDs, and the `F1`, `F2`, ... finding IDs.

```markdown
---
doc: "<path-to-design-doc>"
doc_sha256: "<64-hex sha256 from `design-doc hash`>"
verdict: approve
reviewed: YYYY-MM-DD
---

## Summary <!-- or: ## 総評 -->
2–4 sentences summarizing overall design soundness, key risks, and readiness for implementation.

## 6-Aspect Rubric <!-- or: ## 観点別評価 -->
| Aspect | Status | Rationale | Findings |
| :--- | :--- | :--- | :--- |
| `problem-and-scope` | pass | Concrete reason grounded in the doc and repo | - |
| `alternatives-depth` | pass | Concrete reason evaluating alternatives and revisit triggers | - |
| `concerns-honesty` | pass | Concrete reason checking risk specificity and Help Wanted | - |
| `undecided-hygiene` | pass | Concrete reason checking deferral reasons and hidden blockers | - |
| `agent-shared-ground` | concern | Concrete gap in invariants, boundaries, or acceptance checks | F1 |
| `codebase-grounding` | pass | Verified cited paths and contracts against repo | - |

*(Japanese headers: `| 観点 | 評価 | 根拠 | 関連指摘 |`, Status values must stay `pass` | `concern` | `n/a` and Aspect IDs must stay exact.)*

## Findings <!-- or: ## 指摘事項 -->
### F1: [high] <Short title> <!-- severity: blocking | high | medium | low (or ブロッカー | 高 | 中 | 低) -->
- **Aspect**: `agent-shared-ground`
- **Observation**: What is missing, contradicted in the codebase, or risky for implementing agents.
- **Impact**: What breaks if implemented as written.
- **Recommendation**: Concrete fix to apply in the Design Doc.

*(If there are zero findings, state `No findings — all 6 rubric aspects passed.` / `指摘事項なし — 全6観点を満たしています。`)*

## Answers to Help Wanted <!-- or: ## 助けてほしい点への回答 -->
- Directly answer each open question raised in the Design Doc's `Help Wanted` section (or note `Author raised no open Help Wanted questions.`).

## Next Step <!-- or: ## 次のアクション -->
- Clear recommendation (`Proceed to implementation`, `Update Design Doc to address F1..FN and re-run design-doc-review`, or `Resolve blocking decision X before revising`).
```
