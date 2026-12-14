# Proposal

## Why

`POST /api/auth/forgot-password` returns the raw reset token in its response body (`reset_token`), a leftover "dev bootstrap". The forgot-password screen also prints it. Anyone who knows an email address can therefore take over that account without access to the mailbox. The endpoint also answers differently depending on whether the account exists, which reveals registered emails. Both are critical and must be fixed before the UI redesign, independently of it.

## What Changes

- **BREAKING (API):** `POST /api/auth/forgot-password` no longer returns `reset_token`. It always answers with the same HTTP 200 and the same neutral message, whether or not the email exists.
- The backend emails the reset link (`{FRONTEND_URL}/reset-password?token=…`) to the account address through a new **system SMTP** configured with environment variables. This is separate from the per-warehouse SMTP, because recovery has no warehouse.
- If system SMTP is not configured, or delivery fails, the token is still stored but nothing is sent. The backend logs a warning without the token or the email address, and the response stays the same.
- A new request invalidates any earlier unused reset tokens for that user. Tokens keep their 1-hour expiry and single use.
- The forgot-password screen removes the "Token dev" output and shows the neutral confirmation text. The reset page keeps reading `?token=` from the link.
- New optional `SYSTEM_SMTP_*` settings are added to `.env.example`, `docker-compose.yml` and the Kubernetes manifests. The password is an optional key of the existing Secret; the other values live in the ConfigMap. Missing keys leave system SMTP disabled.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `identity-and-profile`: Account recovery must deliver the token only by email and give an identical answer for existing and unknown emails.
- `runtime-and-release`: Sensitive configuration adds the optional system SMTP password, which must never be stored in source code.

## Impact

- Backend:
  - `auth.py` `forgot_password`.
  - `ForgotPasswordResponse` schema.
  - `smtp_mailer.py`: generalised so it accepts a system configuration as well as `SMTPSetting`.
  - `core/config.py`.
  - Tests in `test_auth_warehouses.py`: the existing flow test reads `reset_token` from the response and must capture the email instead.
- Frontend: `forgot-password.component.ts` and its spec, plus the `auth.service.ts` return type.
- Configuration: `.env.example`, `docker-compose.yml`, `deploy/k8s/configmap.yaml`, `deploy/k8s/backend.yaml`. `SYSTEM_SMTP_PASSWORD` is an optional Secret key; the operator adds it to their gitignored `secret.yaml`.
- No database migration.
- Any client that relied on `reset_token` in the response stops working. That is intended, and only the bundled frontend used it.
- Out of scope: rate limiting of auth endpoints, a UI for system SMTP, and the Secure/HTTPS cookie hardening. Those are other audit findings.
