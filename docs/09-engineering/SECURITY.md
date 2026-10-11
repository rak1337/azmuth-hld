# Security planning

**Status:** living policy.

Data classes: public knowledge, user profile, project metadata, source code, derived architecture, telemetry, billing and secrets. Define access, storage, retention, deletion and log redaction per class before collecting it. Tenant scope belongs at every data boundary. Never put secrets in frontend env or review artifacts. Untrusted graph/content/repository input requires bounded parsing and no execution. External integration and production claims need actual verification. No security controls for an application are claimed operational at preparation stage.


## Local API admission

The API executable rejects non-loopback bind addresses. `AZMUTH_HLD_API_TOKEN` enables bearer
access; absent means local development access. Configured tokens must contain 32–256 ASCII
letters, digits or `-._~`. Empty or malformed configuration fails before listening. Missing,
incorrect or duplicate Authorization headers return 401 before graph parsing. Credential content
is compared using pinned `subtle` 2.6.1 (BSD-3-Clause) over equal-sized padded buffers, with length
comparison. Errors do not include credentials.

`AZMUTH_HLD_API_REQUESTS_PER_MINUTE` defaults to 60 and accepts 1–10000. All admitted routes
share one in-memory, mutex-protected 60-second fixed window. Exhaustion returns 429 with
`Retry-After: 60`. Health is exempt; rejected credentials do not consume the admitted budget.
Restart resets the window; boundary bursts are possible. This is a local process budget, not a
per-user, distributed or public abuse-control system. Existing body and CPU limits still apply.

For Vite development, configure the same token in the API and dev-server environments. The
proxy injects it server-side, restricts credential forwarding to loopback HTTP targets, and
never places it in `VITE_*` variables or frontend source. This proxy is a trusted local client;
any client reaching that dev server can use its API access. Keep both listeners local. Production
preview has no API proxy. No internet exposure, deployment or multi-user security is approved.

The exported unguarded `router()` remains a test/development composition primitive; the executable
uses `router_with_access`. Custom embedding must explicitly configure access policy.
