import logging
import secrets
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Body,
    Depends,
    HTTPException,
    Request,
    Response,
    status,
)
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.db.session import get_db
from app.models.membership import Membership
from app.models.password_reset_token import PasswordResetToken
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.schemas.auth import (
    ChangePasswordRequest,
    DefaultWarehouseUpdateRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    RefreshRequest,
    ResetPasswordRequest,
    SignupRequest,
    TokenResponse,
    UserResponse,
    UserUpdateRequest,
)
from app.schemas.common import MessageResponse
from app.services.security import (
    build_access_token,
    build_refresh_token,
    decode_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.services.smtp_mailer import (
    SMTPConfigurationError,
    SMTPDeliveryError,
    send_smtp_message,
    system_smtp_config,
)
from app.utils.datetime import ensure_utc, utcnow

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)

def _refresh_days(remember_me: bool) -> int:
    return settings.persistent_login_days if remember_me else settings.refresh_token_days


def _persistent_token_expires_at() -> datetime:
    return datetime.max.replace(tzinfo=UTC)


def _refresh_cookie_path() -> str:
    return f"{settings.api_prefix}/auth"


def _set_refresh_cookie(response: Response, refresh_token: str, remember_me: bool) -> None:
    max_age = _refresh_days(remember_me) * 24 * 60 * 60
    response.set_cookie(
        key=settings.auth_cookie_name,
        value=refresh_token,
        max_age=max_age,
        expires=max_age,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite,
        path=_refresh_cookie_path(),
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.auth_cookie_name,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite,
        path=_refresh_cookie_path(),
    )


def _issue_token_pair(db: Session, user_id: str, remember_me: bool) -> TokenResponse:
    access_token = build_access_token(user_id, remember_me=remember_me)
    refresh_token = build_refresh_token(user_id, expires_in_days=_refresh_days(remember_me))
    if remember_me:
        db.add(
            RefreshToken(
                user_id=user_id,
                token_hash=hash_token(access_token),
                expires_at=_persistent_token_expires_at(),
            )
        )
    db.add(
        RefreshToken(
            user_id=user_id,
            token_hash=hash_token(refresh_token),
            expires_at=utcnow() + timedelta(days=_refresh_days(remember_me)),
        )
    )
    return TokenResponse(access_token=access_token, refresh_token=refresh_token)


def _extract_bearer_token(request: Request) -> str | None:
    authorization = request.headers.get("authorization", "").strip()
    if not authorization.lower().startswith("bearer "):
        return None
    return authorization[7:].strip() or None


def _revoke_token_values(db: Session, token_values: set[str]) -> None:
    if not token_values:
        return
    token_hashes = [hash_token(token) for token in token_values]
    db.execute(update(RefreshToken).where(RefreshToken.token_hash.in_(token_hashes)).values(revoked=True))


def _resolve_refresh_token(request: Request, payload: RefreshRequest | None) -> tuple[str | None, bool]:
    cookie_token = request.cookies.get(settings.auth_cookie_name)
    body_token = payload.refresh_token if payload else None
    remember_me = bool(cookie_token or (payload and payload.remember_me))
    return cookie_token or body_token, remember_me


@router.post("/signup", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def signup(payload: SignupRequest, db: Session = Depends(get_db)) -> UserResponse:
    normalized_email = payload.email.lower()
    logger.debug("Signup requested email=%s", normalized_email)
    exists = db.scalar(select(User).where(User.email == normalized_email))
    if exists:
        logger.error("Signup rejected: email already exists email=%s", normalized_email)
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already exists")

    user = User(
        email=normalized_email,
        password_hash=hash_password(payload.password),
        display_name=payload.display_name,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    logger.info("User signup completed user_id=%s email=%s", user.id, user.email)
    return UserResponse.model_validate(user)


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, response: Response, db: Session = Depends(get_db)) -> TokenResponse:
    normalized_email = payload.email.lower()
    logger.debug("Login requested email=%s", normalized_email)
    user = db.scalar(select(User).where(User.email == normalized_email))
    if user is None or not verify_password(payload.password, user.password_hash):
        logger.error("Login rejected for email=%s", normalized_email)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

    tokens = _issue_token_pair(db, user.id, payload.remember_me)
    db.commit()
    if payload.remember_me:
        _set_refresh_cookie(response, tokens.refresh_token, remember_me=True)
    else:
        _clear_refresh_cookie(response)
    logger.info("Login successful user_id=%s", user.id)
    return tokens


@router.post("/refresh", response_model=TokenResponse)
def refresh(
    request: Request,
    response: Response,
    payload: RefreshRequest | None = Body(default=None),
    db: Session = Depends(get_db),
) -> TokenResponse:
    logger.debug("Refresh token requested")
    refresh_token_value, remember_me = _resolve_refresh_token(request, payload)
    if not refresh_token_value:
        logger.error("Refresh rejected: no refresh token provided")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token required")

    try:
        token_payload = decode_token(refresh_token_value)
    except Exception as exc:
        logger.error("Refresh rejected: token decode failed")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token") from exc

    if token_payload.get("type") != "refresh":
        logger.error("Refresh rejected: invalid token type type=%s", token_payload.get("type"))
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token type")

    token_hash_value = hash_token(refresh_token_value)
    stored = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash_value))
    if stored is None or stored.revoked or ensure_utc(stored.expires_at) < utcnow():
        logger.error("Refresh rejected: token expired/revoked")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired")

    _revoke_token_values(
        db,
        {
            refresh_token_value,
            *([token] if (token := _extract_bearer_token(request)) else []),
        },
    )
    tokens = _issue_token_pair(db, stored.user_id, remember_me)
    db.commit()
    if remember_me:
        _set_refresh_cookie(response, tokens.refresh_token, remember_me=True)
    else:
        _clear_refresh_cookie(response)
    logger.info("Refresh successful user_id=%s", stored.user_id)
    return tokens


@router.post("/logout", response_model=MessageResponse)
def logout(
    request: Request,
    response: Response,
    payload: RefreshRequest | None = Body(default=None),
    db: Session = Depends(get_db),
) -> MessageResponse:
    token_values = {
        token
        for token in (
            payload.refresh_token if payload else None,
            request.cookies.get(settings.auth_cookie_name),
            _extract_bearer_token(request),
        )
        if token
    }
    _revoke_token_values(db, token_values)
    db.commit()
    _clear_refresh_cookie(response)
    logger.info("Logout completed: refresh token revoked")
    return MessageResponse(message="Logged out")


FORGOT_PASSWORD_MESSAGE = "If the email exists, reset instructions have been sent"
RESET_TOKEN_TTL = timedelta(hours=1)


def _send_password_reset_email(user_id: str, to_email: str, reset_url: str) -> None:
    config = system_smtp_config()
    if config is None:
        logger.warning("Password reset email not sent: system SMTP is not configured user_id=%s", user_id)
        return
    try:
        send_smtp_message(
            config,
            to_email=to_email,
            subject="Restablece tu contraseña de My Warehouse",
            body=(
                "Hemos recibido una solicitud para restablecer la contraseña de tu cuenta.\n\n"
                f"Elige una contraseña nueva desde este enlace, válido durante 1 hora:\n{reset_url}\n\n"
                "Si no lo has pedido tú, puedes ignorar este mensaje: tu contraseña no cambiará."
            ),
        )
    except SMTPConfigurationError:
        logger.warning("Password reset email not sent: invalid system SMTP configuration user_id=%s", user_id)
    except SMTPDeliveryError as exc:
        logger.warning("Password reset email delivery failed user_id=%s failure=%s", user_id, exc.code)
    else:
        logger.info("Password reset email sent user_id=%s", user_id)


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
def forgot_password(
    payload: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
) -> ForgotPasswordResponse:
    normalized_email = payload.email.lower()
    user = db.scalar(select(User).where(User.email == normalized_email))
    if user is None:
        logger.info("Forgot-password requested for an unknown email")
        return ForgotPasswordResponse(message=FORGOT_PASSWORD_MESSAGE)

    raw_token = secrets.token_urlsafe(32)
    db.execute(
        update(PasswordResetToken)
        .where(PasswordResetToken.user_id == user.id, PasswordResetToken.used.is_(False))
        .values(used=True)
    )
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            expires_at=utcnow() + RESET_TOKEN_TTL,
        )
    )
    db.commit()
    logger.info("Forgot-password token issued user_id=%s", user.id)

    reset_url = f"{settings.frontend_url.rstrip('/')}/reset-password?{urlencode({'token': raw_token})}"
    background_tasks.add_task(_send_password_reset_email, user.id, user.email, reset_url)
    return ForgotPasswordResponse(message=FORGOT_PASSWORD_MESSAGE)


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)) -> MessageResponse:
    token_hash_value = hash_token(payload.token)
    reset_token = db.scalar(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash_value)
    )

    if reset_token is None or reset_token.used or ensure_utc(reset_token.expires_at) < utcnow():
        logger.error("Reset-password rejected: invalid or expired token")
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired token")

    user = db.scalar(select(User).where(User.id == reset_token.user_id))
    if user is None:
        logger.error("Reset-password rejected: user not found user_id=%s", reset_token.user_id)
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    user.password_hash = hash_password(payload.new_password)
    reset_token.used = True
    db.execute(update(RefreshToken).where(RefreshToken.user_id == user.id).values(revoked=True))
    db.commit()
    logger.info("Password reset completed user_id=%s", user.id)
    return MessageResponse(message="Password reset successfully")


@router.post("/change-password", response_model=MessageResponse)
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    logger.debug("Change-password requested user_id=%s", current_user.id)
    if not verify_password(payload.current_password, current_user.password_hash):
        logger.error("Change-password rejected: current password mismatch user_id=%s", current_user.id)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")

    current_user.password_hash = hash_password(payload.new_password)
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == current_user.id)
        .values(revoked=True)
    )
    db.commit()
    logger.info("Password changed user_id=%s", current_user.id)
    return MessageResponse(message="Password changed")


@router.get("/me", response_model=UserResponse)
def me(current_user: User = Depends(get_current_user)) -> UserResponse:
    logger.debug("User profile requested user_id=%s", current_user.id)
    return UserResponse.model_validate(current_user)


@router.patch("/me", response_model=UserResponse)
def update_me(
    payload: UserUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    display_name = payload.display_name.strip() if payload.display_name else None
    current_user.display_name = display_name or None
    db.commit()
    db.refresh(current_user)
    logger.info("User profile updated user_id=%s", current_user.id)
    return UserResponse.model_validate(current_user)


@router.put("/me/default-warehouse", response_model=UserResponse)
def update_default_warehouse(
    payload: DefaultWarehouseUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    membership = db.scalar(
        select(Membership).where(
            Membership.user_id == current_user.id,
            Membership.warehouse_id == payload.warehouse_id,
        )
    )
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Warehouse membership required",
        )
    current_user.default_warehouse_id = payload.warehouse_id
    db.commit()
    db.refresh(current_user)
    logger.info(
        "Default warehouse updated user_id=%s warehouse_id=%s",
        current_user.id,
        payload.warehouse_id,
    )
    return UserResponse.model_validate(current_user)
