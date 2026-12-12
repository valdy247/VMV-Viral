# VMV Viral — commercial beta preparation
Feature branch only. Public landing, documentation, help center (searchable FAQs and copyable support draft), and account placeholder. No public MCP connection, sign-in, ticket submission or billing enabled yet. Legacy private studio preserved at /admin, disabled by default; VMV_LEGACY_STUDIO_ENABLED=true only in a private environment. Existing API routes remain private token-gated legacy endpoints and require review before public deployment. Never expose the owner token to customers. Do not deploy this branch over production before separate staging security tests.
## Next
- Verified customer auth and consent using audited identity provider; connect commercial MCP and web ticket threads, account/library, membership, multiple social destinations and deletion/export.
- Paddle sandbox checkout and customer portal on web only; verified webhooks. Proposed 4.99 USD/month + prepaid credits; no real billing before pricing, policy and security approval.
- Private storage, signed downloads, real ticket submission/staff replies, privacy/terms/support contact, accessibility and end-to-end tests.
- Independent social beta gates. No guaranteed publication, no unattended bulk posting.
