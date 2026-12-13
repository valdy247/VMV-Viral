# Durable commercial video queue — closed gate
- Database migration applied to the isolated commercial project, with a subsequent alias ambiguity correction. This file contains final function definitions.
- Enqueue checks account state, current catalog price, enabled catalog, exact request fingerprint and funds. Reservation and draft insertion are atomic.
- Claim uses row locking and skip locked, one job per claim, a 15-minute lease bounded by a 1-hour deadline and a maximum of three claims. Settlement requires the matching lease. Media uses an attempt-specific path to prevent stale attempts overwriting the chosen video.
- Successful settlement requires a matching storage object; failure releases credits; repeated identical settlement is idempotent. Expiry is an explicit service RPC, not yet a scheduled process.
- Tested in a rolled-back database transaction: disabled catalog, wrong price, repeat request, changed draft, reservation accounting, exclusive active claim, missing media rejection, wrong lease rejection, repeated release, expired lease reclaim and final attempt expiry with credit return. The original account, wallet and catalog were restored. RLS and service-only privileges verified.
- Pending: a dedicated worker and admission API, semantic validation and quote approval, real MP4 upload and success capture, continuous expiry polling, concurrency and restart integration tests, orphan cleanup, per-account limits and least-privilege worker access. Catalog remains disabled; no actual credits granted.

## Worker preview configuration
- Separate Render free preview vmv-viral-queue-preview; health-only mode until credentials and controlled integration checks are complete.
- Vercel preview branch uses independent VMV_COMMERCIAL_WORKER_DB_KEY, VMV_WORKER_TOKEN, and VMV_COMMERCIAL_WORKER_ENABLED. Keep the Supabase secret on Vercel only. The Render worker gets the matching worker token and a Vercel protection bypass, never a database key.
- Render remains polling-disabled while configuring credentials. Public catalog and credit grants remain disabled. No production deployment or paid service is authorized by this test.

## Cinema paid-stage broker (disabled)
The worker endpoint recognizes only five paid stages, with a duration of 8-12 seconds for the video stage. It never accepts a price, arbitrary provider URL, or generic SQL/RPC call. `VMV_COMMERCIAL_CINEMA_ENABLED` must be explicitly true before any stage request is forwarded to the database. The database checks the active account, exact reservation, current lease, stage order, immutable budget and cumulative allowance.

The paid Render service polls the commercial queue. The authenticated Preview dashboard can submit Cinema jobs only for `VMV_COMMERCIAL_CINEMA_TEST_USER_ID`, with the API flag enabled and the catalog and database policy configured for the pilot. Render also requires `VMV_CINEMA_RENDER_ENABLED`. Downloads are signed for 90 seconds with the requesting customer's session and validated against the ready job's owner and media path. Leave the paid flags off until a provider test is approved.

A rolled-back Preview database test verified idempotent Cinema reservation, credit return on failure, and job and media isolation under two authenticated customer identities. The test created no persistent accounts, catalog entries, balances, or media. A real provider render and an external ChatGPT account test remain pending.

## Cinema storyboards and provider costs

The storyboard format uses one cast across up to seven scenes. Each scene specifies 8–12 seconds, its visible characters, camera direction, and the speaker of each line, with a 60-second total maximum. It can include scenes without dialogue. The renderer keeps the cast's original voice assignments and shares character references across clips. It checks duration and the generated dialogue before combining the clips. Visual identity and lip sync still need a viewing check.

The commercial preview requires `VMV_COMMERCIAL_CINEMA_STORY_ENABLED=true` in addition to the existing pilot settings and a database policy with `story_enabled`. The credits quoted to the pilot are the catalog's per-scene credit price multiplied by the scene count. The budget uses one allowance per actual provider operation, with two shared character references and the existing daily cap. Reserve a budget for the approved storyboard before enabling paid work.

`/admin/costs` reads the commercial Cinema ledger for verified UUIDs in `VMV_COMMERCIAL_ADMIN_USER_IDS`. It shows the provider, model, scene, meter, request ID, allowed budget, reported USD and any estimate. `VMV_CINEMA_VOICE_USD_PER_1000_CREDITS` optionally assigns an account-specific USD estimate to metered ElevenLabs credits at the time of rendering. Missing or unclear provider receipts remain pending, including for failed jobs. The reservation is not an invoice. These records describe provider operations and exclude fixed infrastructure costs.
