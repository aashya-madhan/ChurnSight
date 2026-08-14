from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Float, Boolean, DateTime,
    ForeignKey, Text, Enum as SAEnum
)
from sqlalchemy.orm import relationship
import enum

from app.database import Base


class SubscriptionStatus(str, enum.Enum):
    active = "active"
    cancelled = "cancelled"
    paused = "paused"
    trial = "trial"


class SubscriptionPlan(str, enum.Enum):
    free = "free"
    basic = "basic"
    standard = "standard"
    premium = "premium"


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    username = Column(String(100), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    full_name = Column(String(200))
    is_active = Column(Boolean, default=True)
    is_admin = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    subscriptions = relationship("Subscription", back_populates="user")
    engagement_events = relationship("EngagementEvent", back_populates="user")


class Subscription(Base):
    __tablename__ = "subscriptions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    plan = Column(SAEnum(SubscriptionPlan), default=SubscriptionPlan.basic, nullable=False)
    status = Column(SAEnum(SubscriptionStatus), default=SubscriptionStatus.active, nullable=False)
    start_date = Column(DateTime, default=datetime.utcnow, nullable=False)
    end_date = Column(DateTime, nullable=True)
    cancelled_at = Column(DateTime, nullable=True)
    cancellation_reason = Column(Text, nullable=True)
    monthly_price = Column(Float, default=0.0)
    trial_end_date = Column(DateTime, nullable=True)
    auto_renew = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User", back_populates="subscriptions")


class EngagementEvent(Base):
    __tablename__ = "engagement_events"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    event_type = Column(String(100), nullable=False)   # e.g. "watch", "search", "login", "skip"
    content_id = Column(String(200), nullable=True)
    content_title = Column(String(500), nullable=True)
    content_genre = Column(String(100), nullable=True)
    duration_seconds = Column(Integer, nullable=True)  # how long they engaged
    device_type = Column(String(50), nullable=True)    # mobile, desktop, tv, tablet
    session_id = Column(String(100), nullable=True)
    timestamp = Column(DateTime, default=datetime.utcnow, index=True)

    user = relationship("User", back_populates="engagement_events")


class ChurnPrediction(Base):
    __tablename__ = "churn_predictions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, unique=True)
    churn_probability = Column(Float, nullable=False)   # 0.0 – 1.0
    risk_level = Column(String(20), nullable=False)     # low / medium / high
    predicted_at = Column(DateTime, default=datetime.utcnow)
    features_snapshot = Column(Text, nullable=True)     # JSON of features used

    user = relationship("User")
