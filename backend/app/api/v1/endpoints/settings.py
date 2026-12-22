import logging
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_warehouse_administrator
from app.core.llm import DEFAULT_GEMINI_MODEL_PRIORITY, normalize_model_priority
from app.db.session import get_db
from app.models.item import Item
from app.models.llm_setting import LLMSetting
from app.models.medication_expiry_delivery import MedicationExpiryDelivery
from app.models.medication_expiry_setting import MedicationExpirySetting
from app.models.smtp_setting import SMTPSetting
from app.models.user import User
from app.models.warehouse import Warehouse
from app.schemas.common import MessageResponse
from app.schemas.setting import (
    LLMReprocessRequest,
    LLMReprocessResponse,
    LLMSettingsResponse,
    LLMSettingsUpdateRequest,
    MedicationExpirySettingsResponse,
    MedicationExpirySettingsUpdateRequest,
    SMTPSettingsResponse,
    SMTPSettingsUpdateRequest,
    SMTPTestRequest,
)
from app.services.activity import record_activity
from app.services.box_transfer_guard import assert_transfer_write_allowed
from app.services.llm_enrichment import generate_tags_and_aliases
from app.services.medication_expiry_notifications import APPLICATION_TIMEZONE
from app.services.secret_store import decrypt_secret, encrypt_secret, mask_secret
from app.services.smtp_mailer import SMTPConfigurationError, SMTPDeliveryError, send_smtp_message

router = APIRouter(prefix="/settings", tags=["settings"])
logger = logging.getLogger(__name__)


def _medication_expiry_settings_response(
    db: Session,
    warehouse_id: str,
    setting: MedicationExpirySetting | None,
    *,
    now: datetime | None = None,
) -> MedicationExpirySettingsResponse:
    smtp = db.scalar(select(SMTPSetting).where(SMTPSetting.warehouse_id == warehouse_id))
    smtp_configured = bool(
        smtp
        and smtp.host.strip()
        and smtp.from_address.strip()
        and (not smtp.username or smtp.password_encrypted)
    )
    period = (now or datetime.now(APPLICATION_TIMEZONE)).strftime("%Y-%m")
    max_attempts = setting.max_attempts if setting else 3
    exhausted_errors = db.scalars(
        select(MedicationExpiryDelivery.last_error).where(
            MedicationExpiryDelivery.warehouse_id == warehouse_id,
            MedicationExpiryDelivery.period == period,
            MedicationExpiryDelivery.status == "failed",
            MedicationExpiryDelivery.attempt_count >= max_attempts,
        )
    ).all()
    safe_categories = {
        "smtp:authentication": "authentication",
        "smtp:configuration": "configuration",
        "smtp:connection": "connection",
        "smtp:delivery": "delivery",
        "smtp:timeout": "timeout",
        "smtp:uncertain": "uncertain",
        "smtp:unexpected": "unexpected",
    }
    categories = sorted({safe_categories.get(error, "unexpected") for error in exhausted_errors})
    return MedicationExpirySettingsResponse(
        warehouse_id=warehouse_id,
        day_of_month=setting.day_of_month if setting else 1,
        hour_of_day=setting.hour_of_day if setting else 2,
        max_attempts=setting.max_attempts if setting else 3,
        exhausted_deliveries=len(exhausted_errors),
        exhausted_failure_categories=categories,
        smtp_configured=smtp_configured,
        updated_by=setting.updated_by if setting else None,
    )


@router.get("/medication-expiry", response_model=MedicationExpirySettingsResponse)
def get_medication_expiry_settings(
    warehouse_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MedicationExpirySettingsResponse:
    require_warehouse_administrator(warehouse_id, current_user=current_user, db=db)
    setting = db.get(MedicationExpirySetting, warehouse_id)
    return _medication_expiry_settings_response(db, warehouse_id, setting)


@router.put("/medication-expiry", response_model=MedicationExpirySettingsResponse)
def update_medication_expiry_settings(
    warehouse_id: str,
    payload: MedicationExpirySettingsUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MedicationExpirySettingsResponse:
    require_warehouse_administrator(warehouse_id, current_user=current_user, db=db)
    db.scalar(select(Warehouse).where(Warehouse.id == warehouse_id).with_for_update())
    setting = db.get(MedicationExpirySetting, warehouse_id)
    if setting is None:
        setting = MedicationExpirySetting(warehouse_id=warehouse_id)
        db.add(setting)
    setting.day_of_month = payload.day_of_month
    setting.hour_of_day = payload.hour_of_day
    if payload.max_attempts is not None:
        setting.max_attempts = payload.max_attempts
    setting.updated_by = current_user.id
    metadata = {"day_of_month": payload.day_of_month, "hour_of_day": payload.hour_of_day}
    if payload.max_attempts is not None:
        metadata["max_attempts"] = payload.max_attempts
    record_activity(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=current_user.id,
        event_type="settings.medication_expiry.updated",
        entity_type="medication_expiry_setting",
        entity_id=warehouse_id,
        metadata=metadata,
    )
    db.commit()
    return _medication_expiry_settings_response(db, warehouse_id, setting)

SMTP_DELIVERY_DETAILS = {
    "authentication": "El servidor SMTP rechazó las credenciales.",
    "connection": "No se pudo conectar con el servidor SMTP.",
    "timeout": "El servidor SMTP tardó demasiado en responder.",
    "delivery": "El servidor SMTP rechazó el mensaje.",
}


@router.get("/smtp", response_model=SMTPSettingsResponse)
def get_smtp_settings(
    warehouse_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SMTPSettingsResponse:
    require_warehouse_administrator(warehouse_id, current_user=current_user, db=db)
    setting = db.scalar(select(SMTPSetting).where(SMTPSetting.warehouse_id == warehouse_id))
    if setting is None:
        return SMTPSettingsResponse(warehouse_id=warehouse_id, has_password=False)

    password_masked = None
    if setting.password_encrypted:
        try:
            password_masked = mask_secret(decrypt_secret(setting.password_encrypted))
        except Exception:  # noqa: BLE001
            password_masked = "***"

    return SMTPSettingsResponse(
        warehouse_id=warehouse_id,
        host=setting.host,
        port=setting.port,
        username=setting.username,
        encryption_mode=setting.encryption_mode,
        from_address=setting.from_address,
        from_name=setting.from_name,
        has_password=bool(setting.password_encrypted),
        password_masked=password_masked,
    )


@router.put("/smtp", response_model=SMTPSettingsResponse)
def update_smtp_settings(
    warehouse_id: str,
    payload: SMTPSettingsUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SMTPSettingsResponse:
    require_warehouse_administrator(warehouse_id, current_user=current_user, db=db)
    setting = db.scalar(select(SMTPSetting).where(SMTPSetting.warehouse_id == warehouse_id))
    if setting is None:
        setting = SMTPSetting(
            warehouse_id=warehouse_id,
            host=payload.host,
            port=payload.port,
            username=payload.username,
            encryption_mode=payload.encryption_mode,
            from_address=payload.from_address,
            from_name=payload.from_name,
            updated_by=current_user.id,
        )
        db.add(setting)

    setting.host = payload.host
    setting.port = payload.port
    setting.username = payload.username
    setting.encryption_mode = payload.encryption_mode
    setting.from_address = payload.from_address
    setting.from_name = payload.from_name
    setting.updated_by = current_user.id
    if payload.password is not None:
        setting.password_encrypted = encrypt_secret(payload.password)

    record_activity(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=current_user.id,
        event_type="settings.smtp.updated",
        entity_type="smtp_setting",
        entity_id=warehouse_id,
    )
    db.commit()
    return get_smtp_settings(warehouse_id=warehouse_id, current_user=current_user, db=db)


@router.post("/smtp/test", response_model=MessageResponse)
def test_smtp_settings(
    warehouse_id: str,
    payload: SMTPTestRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    require_warehouse_administrator(warehouse_id, current_user=current_user, db=db)
    setting = db.scalar(select(SMTPSetting).where(SMTPSetting.warehouse_id == warehouse_id))
    if setting is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="SMTP settings not configured")

    try:
        send_smtp_message(
            setting,
            to_email=str(payload.to_email),
            subject="Prueba SMTP de My Warehouse",
            body="Tu configuración SMTP funciona correctamente.",
        )
    except SMTPConfigurationError:
        logger.warning("SMTP test rejected due to invalid configuration warehouse_id=%s", warehouse_id)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La configuración SMTP está incompleta o no es válida.",
        ) from None
    except SMTPDeliveryError as exc:
        logger.warning(
            "SMTP test delivery failed warehouse_id=%s failure=%s",
            warehouse_id,
            exc.code,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=SMTP_DELIVERY_DETAILS[exc.code],
        ) from None

    logger.info("SMTP test delivered warehouse_id=%s", warehouse_id)
    return MessageResponse(message=f"Correo de prueba enviado a {payload.to_email}.")


@router.get("/llm", response_model=LLMSettingsResponse)
def get_llm_settings(
    warehouse_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LLMSettingsResponse:
    require_warehouse_administrator(warehouse_id, current_user=current_user, db=db)
    setting = db.scalar(select(LLMSetting).where(LLMSetting.warehouse_id == warehouse_id))
    if setting is None:
        return LLMSettingsResponse(
            warehouse_id=warehouse_id,
            provider="gemini",
            language="es",
            model_priority=list(DEFAULT_GEMINI_MODEL_PRIORITY),
            intake_parallelism=4,
            auto_tags_enabled=True,
            auto_alias_enabled=True,
            has_api_key=False,
            api_key_value=None,
        )

    api_key_value = None
    if setting.api_key_encrypted:
        try:
            api_key_value = decrypt_secret(setting.api_key_encrypted)
        except Exception:  # noqa: BLE001
            api_key_value = None

    return LLMSettingsResponse(
        warehouse_id=warehouse_id,
        provider=setting.provider,
        language=setting.language,
        model_priority=normalize_model_priority(setting.model_priority),
        intake_parallelism=max(1, min(int(getattr(setting, "intake_parallelism", 4) or 4), 8)),
        auto_tags_enabled=setting.auto_tags_enabled,
        auto_alias_enabled=setting.auto_alias_enabled,
        has_api_key=bool(setting.api_key_encrypted),
        api_key_value=api_key_value,
    )


@router.put("/llm", response_model=LLMSettingsResponse)
def update_llm_settings(
    warehouse_id: str,
    payload: LLMSettingsUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LLMSettingsResponse:
    require_warehouse_administrator(warehouse_id, current_user=current_user, db=db)
    setting = db.scalar(select(LLMSetting).where(LLMSetting.warehouse_id == warehouse_id))
    if setting is None:
        setting = LLMSetting(
            warehouse_id=warehouse_id,
            provider=payload.provider,
            language=payload.language,
            model_priority=list(payload.model_priority),
            intake_parallelism=payload.intake_parallelism,
            auto_tags_enabled=payload.auto_tags_enabled,
            auto_alias_enabled=payload.auto_alias_enabled,
            updated_by=current_user.id,
        )
        db.add(setting)

    setting.provider = payload.provider
    setting.language = payload.language
    setting.model_priority = list(payload.model_priority)
    setting.intake_parallelism = payload.intake_parallelism
    setting.auto_tags_enabled = payload.auto_tags_enabled
    setting.auto_alias_enabled = payload.auto_alias_enabled
    setting.updated_by = current_user.id
    if payload.api_key is not None:
        setting.api_key_encrypted = encrypt_secret(payload.api_key)

    record_activity(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=current_user.id,
        event_type="settings.llm.updated",
        entity_type="llm_setting",
        entity_id=warehouse_id,
    )
    db.commit()
    return get_llm_settings(warehouse_id=warehouse_id, current_user=current_user, db=db)


@router.post("/llm/reprocess-item/{item_id}", response_model=LLMReprocessResponse)
def reprocess_llm_item(
    item_id: str,
    warehouse_id: str,
    payload: LLMReprocessRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LLMReprocessResponse:
    require_warehouse_administrator(warehouse_id, current_user=current_user, db=db)
    assert_transfer_write_allowed(db, warehouse_id=warehouse_id, item_ids=[item_id])
    item = db.scalar(
        select(Item).where(
            Item.id == item_id,
            Item.warehouse_id == warehouse_id,
            Item.deleted_at.is_(None),
        )
    )
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found")

    llm_setting = db.scalar(select(LLMSetting).where(LLMSetting.warehouse_id == warehouse_id))
    if llm_setting is None or not llm_setting.api_key_encrypted:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="LLM settings not configured")

    fields = payload.fields if payload is not None else ["tags", "aliases"]
    if not fields:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No fields selected to reprocess")
    selected_fields = set(fields)

    try:
        api_key = decrypt_secret(llm_setting.api_key_encrypted)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid LLM API key") from exc

    tags, aliases = generate_tags_and_aliases(
        item.name,
        item.description,
        api_key=api_key,
        output_language=llm_setting.language,
        model_priority=normalize_model_priority(llm_setting.model_priority),
    )
    if "tags" in selected_fields:
        item.tags = tags
    if "aliases" in selected_fields:
        item.aliases = aliases
    item.version += 1

    record_activity(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=current_user.id,
        event_type="llm.reprocess.item",
        entity_type="item",
        entity_id=item.id,
        metadata={
            "processed_fields": sorted(selected_fields),
            "tags_count": len(item.tags or []),
            "aliases_count": len(item.aliases or []),
        },
    )
    db.commit()
    return LLMReprocessResponse(
        message="Item reprocessed",
        item_id=item.id,
        processed_fields=sorted(selected_fields),
        tags=item.tags or [],
        aliases=item.aliases or [],
    )
