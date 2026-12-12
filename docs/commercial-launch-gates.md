# VMV Viral — commercial launch gates

Goal: 100 independent customers can register, pay, authorize VMV inside ChatGPT, generate videos and schedule publishing to their own YouTube channels and Facebook Pages. The private owner studio remains isolated. Progress numbers are planning estimates; only evidence closes a gate.

## Baseline (2026-12-12)
- Remote commercial website baseline a77821c815f1beebd93d09ecd06c057aed8d1e4d; worker baseline a636df7edd8e12acb0a9a9dac0d6695a22254aa4.
- Sandbox membership $4.99 and Starter $9.99 completed in database; 100 simulated credits, no real wallet mutation. New inline checkout purchase remains pending. No Live payments or real membership fulfillment.
- Existing renderer is private/beta; not yet a commercial multi-tenant worker. Public registration, individual ChatGPT authorization, Facebook and scale remain unverified.

## Gates (do not skip)
| Target | Acceptance evidence |
|---|---|
| 46–49 | Checkout mobile/desktop and return verified; signed webhook retries and concurrent deliveries idempotent; record payment, failure and duplicate evidence. |
| 50–59 | Sandbox lifecycle and customer portal, duplicate subscription prevention, renewal/cancel/refund/chargeback policy, reconciliation and out-of-order events; isolated live design; least-privilege credentials and verified live-account readiness. |
| 60–69 | Tenant-scoped credit reservation/capture/release and durable jobs; reuse renderer; worker auth, leases, retries, private media, cost ceilings; synthetic and consented provider tests; no shared owner credentials. |
| 70–79 | Per-customer MCP authorization, consent/revocation, account linking, tool contracts, status/media retrieval, confirmation and quota checks; test with independent accounts, public distribution approval. |
| 80–89 | Per-customer Google/Meta OAuth, encrypted tokens, refresh/revocation, consented channel/Page selection, schedule persistence with timezone and DST, cancellation, retry/deduplication, private/test publication before public approvals. |
| 90–95 | Load and soak tests for 100 registered users and defined concurrency/throughput, queue recovery, cost and margin measurement, RLS isolation, security review, backups/restore, monitoring, alerts and incident runbook. |
| 96–100 | Public onboarding with capacity limit and abuse controls, legal/privacy/terms/refunds/support, verified provider approvals, accessibility and mobile QA, staged release and rollback, evidence of 100-user capacity. Live payment and public publishing require explicit approval. |

## Operating rules
- Never expose secrets, alter private studio or main, or enable real charges/publishing without explicit approval.
- Validate exact project/branch/commit before deployments. No bypass secret or customer PII in logs or documentation.
- Each gate needs code, automated checks, applicable real integration tests, and recorded evidence; a successful build alone is not an end-to-end test.
- Track external blockers separately: Paddle Live, public ChatGPT distribution, Google OAuth/YouTube audit and quota, Meta app review and permissions, provider budget/capacity.
- A paid subscription is not a real entitlement until validated server-side. Sandbox and real balances must remain separated.

## Evidence update and administration
- New account-bound sandbox membership completed and customer portal opened successfully on 2026-12-12. Legacy mismatched membership canceled without losing history.
- Lifecycle journal is audit-only, deduplicates signed event IDs, and separates renewal transactions from initial fulfillment. Canonical API verification remains required for entitlements. Notification subscriptions and real integration verification pending.
- Include owner-only administration before public launch: audited role checks, customer and subscription management, refunds with explicit confirmation, credit adjustments with immutable ledger, publication/job oversight, costs, incident review and least-privilege access. No secrets or payment card data exposed.
