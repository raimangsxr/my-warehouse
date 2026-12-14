import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formataddr
from typing import Literal

from app.core.config import Settings, settings
from app.models.smtp_setting import SMTPSetting
from app.services.secret_store import decrypt_secret

SMTP_TIMEOUT_SECONDS = 10
SMTPErrorCode = Literal["authentication", "connection", "timeout", "delivery"]


class SMTPConfigurationError(ValueError):
    """The stored SMTP settings cannot be used safely."""


class SMTPDeliveryError(RuntimeError):
    """A sanitized SMTP failure safe to map to a user-facing category."""

    def __init__(self, code: SMTPErrorCode):
        self.code = code
        super().__init__(code)


@dataclass(frozen=True)
class SMTPConfig:
    """Plain SMTP connection settings, from a warehouse or from the system environment."""

    host: str
    port: int
    username: str | None
    password: str | None
    encryption_mode: str
    from_address: str
    from_name: str | None


def smtp_config_from_setting(setting: SMTPSetting) -> SMTPConfig:
    password: str | None = None
    if setting.username:
        if not setting.password_encrypted:
            raise SMTPConfigurationError("SMTP password is required when username is configured")
        try:
            password = decrypt_secret(setting.password_encrypted)
        except Exception as exc:
            raise SMTPConfigurationError("SMTP password cannot be decrypted") from exc
    return SMTPConfig(
        host=setting.host,
        port=setting.port,
        username=setting.username,
        password=password,
        encryption_mode=setting.encryption_mode,
        from_address=setting.from_address,
        from_name=setting.from_name,
    )


def system_smtp_config(app_settings: Settings = settings) -> SMTPConfig | None:
    if not app_settings.system_smtp_configured:
        return None
    return SMTPConfig(
        host=(app_settings.system_smtp_host or "").strip(),
        port=app_settings.system_smtp_port,
        username=app_settings.system_smtp_username or None,
        password=app_settings.system_smtp_password or None,
        encryption_mode=app_settings.system_smtp_encryption,
        from_address=(app_settings.system_smtp_from_address or "").strip(),
        from_name=app_settings.system_smtp_from_name or None,
    )


def _message(
    config: SMTPConfig,
    *,
    to_email: str,
    subject: str,
    body: str,
) -> EmailMessage:
    message = EmailMessage()
    message["From"] = (
        formataddr((config.from_name, config.from_address))
        if config.from_name
        else config.from_address
    )
    message["To"] = to_email
    message["Subject"] = subject
    message.set_content(body)
    return message


def send_smtp_message(
    setting: SMTPConfig | SMTPSetting,
    *,
    to_email: str,
    subject: str,
    body: str,
) -> None:
    config = setting if isinstance(setting, SMTPConfig) else smtp_config_from_setting(setting)
    if config.encryption_mode not in {"starttls", "ssl", "none"}:
        raise SMTPConfigurationError("Unsupported SMTP encryption mode")
    if not config.host or not config.from_address:
        raise SMTPConfigurationError("SMTP settings are incomplete")
    if config.username and not config.password:
        raise SMTPConfigurationError("SMTP password is required when username is configured")

    try:
        message = _message(config, to_email=to_email, subject=subject, body=body)
    except (TypeError, ValueError) as exc:
        raise SMTPConfigurationError("SMTP message headers are invalid") from exc

    try:
        if config.encryption_mode == "ssl":
            client_context = smtplib.SMTP_SSL(
                config.host,
                config.port,
                timeout=SMTP_TIMEOUT_SECONDS,
                context=ssl.create_default_context(),
            )
        else:
            client_context = smtplib.SMTP(
                config.host,
                config.port,
                timeout=SMTP_TIMEOUT_SECONDS,
            )

        with client_context as client:
            if config.encryption_mode == "starttls":
                client.ehlo()
                client.starttls(context=ssl.create_default_context())
                client.ehlo()
            if config.username and config.password is not None:
                client.login(config.username, config.password)
            client.send_message(message)
    except smtplib.SMTPAuthenticationError as exc:
        raise SMTPDeliveryError("authentication") from exc
    except TimeoutError as exc:
        raise SMTPDeliveryError("timeout") from exc
    except (smtplib.SMTPConnectError, smtplib.SMTPServerDisconnected, OSError) as exc:
        raise SMTPDeliveryError("connection") from exc
    except smtplib.SMTPException as exc:
        raise SMTPDeliveryError("delivery") from exc
