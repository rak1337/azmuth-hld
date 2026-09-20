# Security planning

**Status:** living policy.

Data classes: public knowledge, user profile, project metadata, source code, derived architecture, telemetry, billing and secrets. Define access, storage, retention, deletion and log redaction per class before collecting it. Tenant scope belongs at every data boundary. Never put secrets in frontend env or review artifacts. Untrusted graph/content/repository input requires bounded parsing and no execution. External integration and production claims need actual verification. No security controls for an application are claimed operational at preparation stage.
