# Design Doc Quality Principles

This skill combines two complementary philosophies:
1. **Surface uncertainty before coding** (pospome): Design Docs exist to expose real trade-offs, honest blind spots, and intentionally deferred decisions so expensive rework is avoided.
2. **Shared Ground for humans and coding agents** (KiKi@AI / Harness Engineering): Design Docs act as an explicit, repo-grounded contract—eliminating implicit conventions, setting hard invariants, and defining machine-checkable acceptance criteria without becoming a brittle implementation script.

---

## 1. Alternatives Considered: Reject Strawmen

- **Bad (Strawman)**: "Alternative A: Store everything in a giant JSON file in `/tmp` — rejected because it doesn't scale." (Nobody would seriously consider this.)
- **Good**: "Alternative A: Add a `status` column to the existing `orders` table instead of creating `order_events`. Rejected because audit history requires multiple state transitions per order; re-evaluating if writes stay < 10/s and audit retention is dropped."

Include for every alternative:
- Why a competent engineer would consider it.
- The concrete trade-off or bottleneck that ruled it out.
- The **revisit trigger** (data volume, team scale, or product change) that would flip the decision.

## 2. Concerns & Risks: Separate Residual Risks from Help Wanted

- **Bad (Generic boilerplate)**: "Performance might degrade under high load. We will monitor it."
- **Good (Residual Risk)**: "Backfilling 2M rows during deploy could lock `invoices` for >5s if batched poorly; mitigated by keyset pagination at 1,000 rows/tx with 50ms pause."
- **Good (Help Wanted)**: "Uncertain whether downstream webhook consumers tolerate out-of-order `invoice.updated` delivery during migration—asking @payments-team for confirmation before coding."

Admitting "I am unsure here and want reviewer input" is a strength, not a weakness.

## 3. Undecided / TBD: Discipline Over Perfectionism

Trying to decide every detail upfront creates "waterfall in disguise" and stalls lead time. Leaving things vague creates forgotten tasks. Resolve both with the 4-tuple:

| Item | Why Not Now | When | Owner |
| :--- | :--- | :--- | :--- |
| Retry backoff cap | Depends on observed rate-limit headers from sandbox tests | Before Stage 2 rollout | Implementation owner |

If an undecided item actually blocks choosing the architecture or schema, **do not defer it**—resolve it before approving the Design Doc.

## 4. Shared Ground for Humans & Coding Agents

To prevent context drift across sessions:
- **Ground every existing file/symbol claim** in real repository paths verified during Step 0.
- **State Non-Goals explicitly** so agents do not "helpfully" refactor adjacent modules.
- **State Invariants & Agent Working Boundaries** (trust boundaries, idempotency, forbidden shortcuts).
- **Keep code out of Design Docs**: Use short type signatures or state diagrams if essential, never >35-line code dumps or `Step 1: Edit file X` scripts. Code changes fast; boundaries endure.
- **Keep total length lean**: Target <= 150 lines (`light`) or <= 350 lines (`standard`). Every unnecessary paragraph increases review fatigue and context rot.
