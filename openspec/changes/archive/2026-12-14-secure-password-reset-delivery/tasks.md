# Tasks

## 1. Mailer and system SMTP settings

- [x] 1.1 Add the optional `system_smtp_*` settings to `backend/app/core/config.py`, with a helper that reports whether system SMTP is configured (host and from address set). Verify with a unit test for the configured and unconfigured cases.
- [x] 1.2 Introduce `SMTPConfig`, make `send_smtp_message` accept it or an `SMTPSetting` (converted with `smtp_config_from_setting`, which decrypts the password), and add `system_smtp_config()`. Existing call sites stay as they are. Verify that `test_smtp_mailer.py`, `test_slice6_settings_llm_smtp.py`, the invite delivery tests and the new builder tests pass.

## 2. Forgot-password endpoint

- [x] 2.1 Remove `reset_token` from `ForgotPasswordResponse` and return one constant neutral message in both branches. Stop logging the raw email address. Verify with a test that the responses for a known and an unknown email have the same status and an identical body with no token.
- [x] 2.2 In the transaction that creates the new token, mark the user's earlier unused tokens as used. Verify with a test that an earlier token is rejected by `/reset-password` and the newest one succeeds.
- [x] 2.3 Schedule the reset email in a background task after commit, with the `{frontend_url}/reset-password?token=…` link, the Spanish subject and body, and a `WARNING` log without the token or email when SMTP is missing or fails. Verify with tests:
  - a captured fake mailer receives the link;
  - nothing is sent for an unknown email;
  - an SMTP failure still returns the neutral response;
  - `caplog` contains no token.
- [x] 2.4 Rewrite `test_forgot_reset_and_change_password_flow` so it takes the token from the captured email instead of the response body. Verify that the full backend suite passes with PostgreSQL and Ruff is clean.

## 3. Frontend

- [x] 3.1 Remove `devToken` and the «Token dev» line from `forgot-password.component.ts`, narrow `AuthService.forgotPassword()` to `{ message: string }`, and show the neutral Spanish confirmation. Verify that the updated component and service specs pass, including an assertion that no token is rendered.

## 4. Configuration and documentation

- [x] 4.1 Add the commented `SYSTEM_SMTP_*` variables to `.env.example`, pass them through the backend env in `docker-compose.yml` with safe defaults, add the non-secret placeholders to `deploy/k8s/configmap.yaml`, and wire them in `deploy/k8s/backend.yaml` as optional references, with `SYSTEM_SMTP_PASSWORD` an optional `secretKeyRef`. `deploy/k8s/secret.yaml` is gitignored and operator-owned, so it is documented in the README and not edited. Verify that `docker compose config` renders without SMTP values set, the manifests parse, and empty values leave system SMTP disabled.
- [x] 4.2 Document system SMTP and the recovery flow in the README. Verify that the documented variable names match the settings.

## 5. Integration verification

- [x] 5.1 Run the backend suite, the frontend suite, the frontend build, Ruff, `openspec validate --all --strict` and `git diff --check`, then review the full diff for unrelated changes.
- [x] 5.2 Do a manual end-to-end check against a local SMTP catcher: request recovery, open the received link, reset the password and log in. Confirm the network response and the screen never show the token.

## Workflow follow-up

- Operator adds the real `SYSTEM_SMTP_*` values to the cluster Secret and ConfigMap at deploy time. This change does not apply them.
- Archive this change after the implementation and scenarios are verified.
