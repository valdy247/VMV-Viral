# VMV Viral — commercial beta preparation
Feature branch only. Public landing, documentation and account placeholder; no public MCP connection, sign-in or billing enabled yet. The legacy private studio is preserved at /admin and hidden by default (VMV_LEGACY_STUDIO_ENABLED=true is for a private environment only). Existing API routes remain private token-gated legacy endpoints and require review before public deployment. Never expose the owner token to customers. Do not deploy this branch over production before separate staging security tests.
## Next
- Add verified customer auth, session revocation, consent and per-user data access.
- Connect the isolated commercial backend and signed downloads; no legacy endpoints in public workflow.
- Add Stripe test-mode checkout and verified webhooks; no real billing until pricing and audit.
- Publish verified install documentation only after approval.
- Validate mobile/desktop, accessibility, privacy, terms and support.
