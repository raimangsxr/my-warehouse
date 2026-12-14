# Design

## Context

The motivation is in proposal.md. Today:

- `forgot_password` in `backend/app/api/v1/endpoints/auth.py` stores a SHA hash of a random token (1 h expiry) and returns the raw token.
- When the email is unknown it answers with a different message, and it logs the raw email at `ERROR`.
- SMTP exists only per warehouse (`SMTPSetting`). `send_smtp_message` takes that model, decrypts the password with `secret_store` and maps failures to sanitized `SMTPDeliveryError` codes.
- Invitations already build links from `settings.frontend_url`.
- `ResetPasswordComponent` already reads `?token=` from the query string. No new screen is needed.

## Goals / Non-Goals

**Goals:**

- Make the reset token reachable only through the account's mailbox.
- Make the endpoint's answer independent of whether the account exists and of whether delivery works.
- Reuse the existing mailer with no new dependency.

**Non-Goals:**

- Rate limiting or captcha on auth endpoints.
- A UI or database table for system SMTP.
- Changing token length, hashing or expiry.
- HTML or localized email templates beyond one Spanish plain-text body.

## Decisions

1. **System SMTP from environment, not the database.**
   - New optional settings: `system_smtp_host`, `system_smtp_port` (default 587), `system_smtp_username`, `system_smtp_password`, `system_smtp_encryption` (`starttls` | `ssl` | `none`, default `starttls`), `system_smtp_from_address` and `system_smtp_from_name`.
   - System SMTP counts as configured only when the host and from address are both set.
   - The password comes from the environment and is used as is. It is not stored encrypted, because it is never persisted.
   - Alternative rejected: reusing some warehouse's SMTP. Recovery has no warehouse, and picking one would leak which warehouses the user belongs to and depend on another admin's settings.
2. **Generalise the mailer around a plain config object.**
   - Introduce an immutable `SMTPConfig` value: host, port, username, password, encryption and from fields.
   - `send_smtp_message` accepts an `SMTPConfig` or an `SMTPSetting`. A setting is converted with `smtp_config_from_setting`, which decrypts the password, and `system_smtp_config()` builds the config from `settings`.
   - The existing invite and test-email call sites keep passing their `SMTPSetting` unchanged, so their behaviour, error categories and test fakes stay the same.
   - Alternative rejected: a second, duplicated mailer function.
3. **Send after commit in a background task.**
   - The endpoint commits the new token, then schedules the email with FastAPI `BackgroundTasks`, and returns the fixed neutral message straight away.
   - This keeps response time similar for known and unknown emails, because SMTP latency is no longer inside the request.
   - Failures inside the task are caught and logged as `WARNING` with the user id and the error category only.
   - Alternative rejected: sending synchronously. It makes timing reveal whether an account exists, and an SMTP outage would stall the request.
4. **Invalidate earlier tokens.**
   - In the same transaction that inserts the new token, mark every unused token of that user as `used`.
   - No schema change is needed.
5. **Neutral contract.**
   - `ForgotPasswordResponse` drops `reset_token`. The message is a constant, used in both branches.
   - The unknown-email branch logs at `INFO` without the email address.
   - The frontend removes `devToken` and its template line, narrows `forgotPassword()` to `{ message: string }`, and shows its own Spanish neutral copy rather than echoing the server message.
6. **Email content.**
   - Subject: «Restablece tu contraseña de My Warehouse».
   - The plain-text body contains the link `{frontend_url}/reset-password?token=<raw>`, the 1-hour validity and a line saying to ignore the email if the person did not ask for it.
   - The token appears only in the email body.

## Risks / Trade-offs

- [Deployments without system SMTP lose self-service recovery, which today works through the leaked token] → Document the variables in `.env.example` and the README, and log a startup `WARNING` when recovery is requested but SMTP is not configured. For local development, any SMTP catcher can be used through these variables.
- [Background tasks are lost if the process dies right after responding] → Accepted: the person can request again, and the newest token is the only valid one.
- [Changing the `send_smtp_message` signature could break the invite and test-email flows] → Their existing tests must keep passing unchanged, and add one test per helper.
- [K8s manifests change (ConfigMap and Secret placeholders, env wiring)] → Placeholders only. No real values are committed and nothing is applied to the cluster by this change.

## Migration Plan

1. Implement and release backend and frontend together. A frontend that still expects `reset_token` simply shows nothing extra.
2. Before or with the deploy, the operator adds the `SYSTEM_SMTP_*` values: the password goes in `my-warehouse-secrets`, the rest in `my-warehouse-config`.
3. Rollback: redeploy the previous images. No data migration was made, and tokens issued in the meantime keep working with the old flow.
