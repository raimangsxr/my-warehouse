from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Warehouse(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "warehouses"

    name: Mapped[str] = mapped_column(String(120))
    created_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), index=True)

    memberships = relationship("Membership", back_populates="warehouse", cascade="all, delete-orphan")
    boxes = relationship("Box", back_populates="warehouse", cascade="all, delete-orphan")
    items = relationship("Item", back_populates="warehouse", cascade="all, delete-orphan")
    intake_batches = relationship("IntakeBatch", back_populates="warehouse", cascade="all, delete-orphan")
    invites = relationship("WarehouseInvite", cascade="all, delete-orphan")
    activity_events = relationship("ActivityEvent", cascade="all, delete-orphan")
    smtp_setting = relationship("SMTPSetting", uselist=False, cascade="all, delete-orphan")
    llm_setting = relationship("LLMSetting", uselist=False, cascade="all, delete-orphan")
    medication_boxes = relationship(
        "MedicationBox", back_populates="warehouse", cascade="all, delete-orphan"
    )
    medication_expiry_setting = relationship(
        "MedicationExpirySetting", back_populates="warehouse", uselist=False, cascade="all, delete-orphan"
    )
    medication_expiry_deliveries = relationship(
        "MedicationExpiryDelivery", back_populates="warehouse", cascade="all, delete-orphan"
    )
