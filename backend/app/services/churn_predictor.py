"""
Churn predictor service.

Uses a simple rule-based scoring model with scikit-learn-style logic.
Can be swapped out for a trained ML model (e.g., RandomForest, XGBoost).
"""
from datetime import datetime, timedelta
from typing import Dict, Any
import json

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User, Subscription, EngagementEvent, ChurnPrediction, SubscriptionStatus


async def compute_user_features(user_id: int, db: AsyncSession) -> Dict[str, Any]:
    """Extract features for churn prediction for a single user."""
    now = datetime.utcnow()
    thirty_days_ago = now - timedelta(days=30)
    seven_days_ago = now - timedelta(days=7)

    # Subscription info
    sub_result = await db.execute(
        select(Subscription)
        .where(Subscription.user_id == user_id)
        .order_by(Subscription.created_at.desc())
        .limit(1)
    )
    sub = sub_result.scalar_one_or_none()

    days_subscribed = 0
    is_cancelled = 0
    plan_score = 0  # free=0, basic=1, standard=2, premium=3
    if sub:
        days_subscribed = (now - sub.start_date).days
        is_cancelled = 1 if sub.status == SubscriptionStatus.cancelled else 0
        plan_map = {"free": 0, "basic": 1, "standard": 2, "premium": 3}
        plan_score = plan_map.get(sub.plan.value if sub.plan else "basic", 1)

    # Engagement in last 30 days
    events_30d = await db.execute(
        select(func.count(EngagementEvent.id)).where(
            EngagementEvent.user_id == user_id,
            EngagementEvent.timestamp >= thirty_days_ago,
        )
    )
    event_count_30d = events_30d.scalar() or 0

    # Watch time in last 30 days
    watch_time_result = await db.execute(
        select(func.sum(EngagementEvent.duration_seconds)).where(
            EngagementEvent.user_id == user_id,
            EngagementEvent.event_type == "watch",
            EngagementEvent.timestamp >= thirty_days_ago,
        )
    )
    watch_time_30d = watch_time_result.scalar() or 0

    # Events in last 7 days
    events_7d = await db.execute(
        select(func.count(EngagementEvent.id)).where(
            EngagementEvent.user_id == user_id,
            EngagementEvent.timestamp >= seven_days_ago,
        )
    )
    event_count_7d = events_7d.scalar() or 0

    # Last active
    last_event = await db.execute(
        select(func.max(EngagementEvent.timestamp)).where(
            EngagementEvent.user_id == user_id
        )
    )
    last_active = last_event.scalar()
    days_since_active = (now - last_active).days if last_active else 999

    return {
        "days_subscribed": days_subscribed,
        "is_cancelled": is_cancelled,
        "plan_score": plan_score,
        "event_count_30d": event_count_30d,
        "watch_time_30d_hours": round(watch_time_30d / 3600, 2),
        "event_count_7d": event_count_7d,
        "days_since_active": days_since_active,
    }


def predict_churn_probability(features: Dict[str, Any]) -> float:
    """
    Rule-based churn scoring (0.0 – 1.0).
    Replace this function body with a trained model's predict_proba() call.
    """
    score = 0.0

    # Already cancelled — certain churn
    if features["is_cancelled"]:
        return 1.0

    # Low engagement in the last 30 days
    if features["event_count_30d"] == 0:
        score += 0.4
    elif features["event_count_30d"] < 5:
        score += 0.25
    elif features["event_count_30d"] < 15:
        score += 0.10

    # Inactivity recency
    days_idle = features["days_since_active"]
    if days_idle > 30:
        score += 0.35
    elif days_idle > 14:
        score += 0.20
    elif days_idle > 7:
        score += 0.10

    # Low watch time
    if features["watch_time_30d_hours"] < 1:
        score += 0.15
    elif features["watch_time_30d_hours"] < 5:
        score += 0.05

    # Plan — free plan users churn more
    if features["plan_score"] == 0:
        score += 0.10

    # Recent activity is a positive signal
    if features["event_count_7d"] >= 5:
        score -= 0.10

    return max(0.0, min(1.0, round(score, 3)))


def get_risk_level(probability: float) -> str:
    if probability >= 0.6:
        return "high"
    elif probability >= 0.3:
        return "medium"
    return "low"


async def run_churn_prediction(user_id: int, db: AsyncSession) -> ChurnPrediction:
    """Compute and persist churn prediction for a user."""
    features = await compute_user_features(user_id, db)
    prob = predict_churn_probability(features)
    risk = get_risk_level(prob)

    # Upsert prediction
    existing = await db.execute(
        select(ChurnPrediction).where(ChurnPrediction.user_id == user_id)
    )
    prediction = existing.scalar_one_or_none()
    if prediction:
        prediction.churn_probability = prob
        prediction.risk_level = risk
        prediction.predicted_at = datetime.utcnow()
        prediction.features_snapshot = json.dumps(features)
    else:
        prediction = ChurnPrediction(
            user_id=user_id,
            churn_probability=prob,
            risk_level=risk,
            features_snapshot=json.dumps(features),
        )
        db.add(prediction)

    await db.flush()
    await db.refresh(prediction)
    return prediction
