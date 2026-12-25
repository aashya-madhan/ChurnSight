from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, EmailStr, Field, model_validator

from app.models import SubscriptionStatus, SubscriptionPlan


# ── Auth ──────────────────────────────────────────────────────────────────────

class Token(BaseModel):
    access_token: str
    token_type: str


class TokenData(BaseModel):
    username: Optional[str] = None


# ── User ──────────────────────────────────────────────────────────────────────

class UserCreate(BaseModel):
    email: EmailStr
    username: str = Field(min_length=3, max_length=50)
    password: str = Field(min_length=6)
    full_name: Optional[str] = None


class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    email: Optional[EmailStr] = None


class UserOut(BaseModel):
    id: int
    email: str
    username: str
    full_name: Optional[str]
    is_active: bool
    is_admin: bool
    created_at: datetime

    class Config:
        from_attributes = True


# ── Subscription ──────────────────────────────────────────────────────────────

class SubscriptionCreate(BaseModel):
    plan: SubscriptionPlan
    monthly_price: float = Field(ge=0)
    auto_renew: bool = True
    trial_end_date: Optional[datetime] = None


class SubscriptionUpdate(BaseModel):
    plan: Optional[SubscriptionPlan] = None
    status: Optional[SubscriptionStatus] = None
    auto_renew: Optional[bool] = None
    cancellation_reason: Optional[str] = None


class SubscriptionOut(BaseModel):
    id: int
    user_id: int
    plan: SubscriptionPlan
    status: SubscriptionStatus
    start_date: datetime
    end_date: Optional[datetime]
    cancelled_at: Optional[datetime]
    cancellation_reason: Optional[str]
    monthly_price: float
    trial_end_date: Optional[datetime]
    auto_renew: bool
    created_at: datetime

    @model_validator(mode="after")
    def normalize_cancelled_renewal(self):
        if self.status == SubscriptionStatus.cancelled:
            self.auto_renew = False
        return self

    class Config:
        from_attributes = True


# ── Engagement ────────────────────────────────────────────────────────────────

class EngagementEventCreate(BaseModel):
    event_type: str = Field(max_length=100)
    content_id: Optional[str] = None
    content_title: Optional[str] = None
    content_genre: Optional[str] = None
    duration_seconds: Optional[int] = Field(default=None, ge=0)
    device_type: Optional[str] = None
    session_id: Optional[str] = None
    timestamp: Optional[datetime] = None


class EngagementEventOut(BaseModel):
    id: int
    user_id: int
    event_type: str
    content_id: Optional[str]
    content_title: Optional[str]
    content_genre: Optional[str]
    duration_seconds: Optional[int]
    device_type: Optional[str]
    session_id: Optional[str]
    timestamp: datetime

    class Config:
        from_attributes = True


# ── Churn Prediction ──────────────────────────────────────────────────────────

class ChurnPredictionOut(BaseModel):
    # Existing fields — do not remove; frontend depends on all four.
    user_id: int
    churn_probability: float
    risk_level: str
    predicted_at: datetime

    # New fields added in Phase 1 — all optional for backward compatibility.
    assessment_eligible: Optional[bool] = None
    scoring_method: Optional[str] = None
    assessed_at: Optional[datetime] = None
    is_cancelled: Optional[bool] = None
    has_subscription: Optional[bool] = None
    risk_factors: Optional[list] = None
    retention_recommendations: Optional[list] = None

    class Config:
        from_attributes = True


# ── Analytics ────────────────────────────────────────────────────────────────

class EngagementSummary(BaseModel):
    user_id: int
    total_watch_time_seconds: int
    total_events: int
    unique_content_count: int
    favorite_genre: Optional[str]
    most_used_device: Optional[str]
    avg_session_duration_seconds: float
    last_active: Optional[datetime]


class ChurnOverviewStats(BaseModel):
    total_users: int
    active_subscriptions: int
    cancelled_subscriptions: int
    # Legacy field — kept for backward compatibility. Same calculation as cancellation_share_percent.
    churn_rate_percent: float
    # cancellation_share_percent: cancelled / (active + cancelled) * 100
    # This is a cancellation share, not a period-based churn rate.
    cancellation_share_percent: float
    high_risk_users: int
    medium_risk_users: int
    low_risk_users: int
    # Users with active subscriptions but no ChurnPrediction record yet.
    unassessed_users: int


class PlanDistribution(BaseModel):
    plan: str
    count: int
    percentage: float


class GenreEngagement(BaseModel):
    genre: str
    total_watch_time_seconds: int
    event_count: int
