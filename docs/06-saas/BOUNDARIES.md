# SaaS foundation — deferred

**Status:** living policy. Deferred area.

Accounts, workspace membership, authorization, billing and entitlements are separate domain concerns. Supabase and Razorpay remain candidate providers from the brief, not activated dependencies. Choose providers using a reviewed ADR at R8. Before multi-tenant release, test cross-workspace isolation, role changes, private storage and privileged service paths. Internal entitlements govern access; provider billing state does not directly grant it. Webhook verification/idempotency and replay tests precede billing. Pricing and credit economics require measured costs.
