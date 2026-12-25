"""
Churn predictor service.

Uses a manually-weighted heuristic rule-based scoring model (not a trained or
calibrated ML model). Scores are indicative churn-risk estimates, not
statistically validated probabilities. The model can be replaced with a
trained classifier (e.g. RandomForest, XGBoost) by swapping predict_churn_score().
"""
from datetime import datetime, timedelta
from typing import Dict, Any, Tuple, List
import json

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User, Subscription, EngagementEvent, ChurnPrediction, SubscriptionStatus
from app.schemas import ChurnPredictionOut


def active_customer_subscription():
    return select(Subscription.id).where(
        Subscription.user_id == User.id, Subscription.status == SubscriptionStatus.active
    ).exists()


async def current_subscription(user_id: int, db: AsyncSession) -> Subscription | None:
    return await db.scalar(
        select(Subscription).where(Subscription.user_id == user_id)
        .order_by(
            (Subscription.status == SubscriptionStatus.active).desc(),
            Subscription.created_at.desc(),
            Subscription.id.desc(),
        ).limit(1)
    )


async def compute_user_features(user_id: int, db: AsyncSession) -> Dict[str, Any]:
    """Extract features for churn prediction for a single user.

    Date windows are clamped to now so future-dated events do not inflate scores.
    If the user has no subscription, subscription fields fall back to safe defaults.
    """
    now = datetime.utcnow()
    thirty_days_ago = now - timedelta(days=30)
    seven_days_ago = now - timedelta(days=7)

    sub = await current_subscription(user_id, db)

    days_subscribed = 0
    is_cancelled = 0
    plan_score = 1  # default: basic — avoids falsely penalising no-subscription users
    if sub:
        days_subscribed = (now - sub.start_date).days
        is_cancelled = 1 if sub.status == SubscriptionStatus.cancelled else 0
        plan_map = {"free": 0, "basic": 1, "standard": 2, "premium": 3}
        plan_score = plan_map.get(sub.plan.value if sub.plan else "basic", 1)

    # Engagement in the last 30 days (clamped: timestamp <= now AND >= cutoff)
    events_30d = await db.execute(
        select(func.count(EngagementEvent.id)).where(
            EngagementEvent.user_id == user_id,
            EngagementEvent.timestamp >= thirty_days_ago,
            EngagementEvent.timestamp <= now,
        )
    )
    event_count_30d = events_30d.scalar() or 0

    # Watch time in the last 30 days (clamped)
    watch_time_result = await db.execute(
        select(func.sum(EngagementEvent.duration_seconds)).where(
            EngagementEvent.user_id == user_id,
            EngagementEvent.event_type == "watch",
            EngagementEvent.timestamp >= thirty_days_ago,
            EngagementEvent.timestamp <= now,
        )
    )
    watch_time_30d = watch_time_result.scalar() or 0

    # Events in the last 7 days (clamped)
    events_7d = await db.execute(
        select(func.count(EngagementEvent.id)).where(
            EngagementEvent.user_id == user_id,
            EngagementEvent.timestamp >= seven_days_ago,
            EngagementEvent.timestamp <= now,
        )
    )
    event_count_7d = events_7d.scalar() or 0

    # Last observed activity excludes future-dated events.
    last_event = await db.execute(
        select(func.max(EngagementEvent.timestamp)).where(
            EngagementEvent.user_id == user_id,
            EngagementEvent.timestamp <= now,
        )
    )
    last_active = last_event.scalar()
    days_since_active = (now - last_active).days if last_active else None

    return {
        "days_subscribed": days_subscribed,
        "is_cancelled": is_cancelled,
        "plan_score": plan_score,
        "event_count_30d": event_count_30d,
        "watch_time_30d_hours": round(watch_time_30d / 3600, 2),
        "event_count_7d": event_count_7d,
        "days_since_active": days_since_active,
        # Store whether a subscription record existed at all
        "has_subscription": sub is not None,
    }


def predict_churn_score(features: Dict[str, Any]) -> Tuple[float, List[Dict]]:
    """
    Heuristic churn-risk scoring (0.0 – 1.0) with per-factor breakdown.

    Returns:
        (score, risk_factors) where risk_factors is a list of dicts with keys:
            factor (str), contribution (float), description (str).
        Only factors with non-zero contribution are included.
        Weights exactly match the original predict_churn_probability() logic.
    """
    risk_factors: List[Dict] = []

    # Already cancelled — certain churn, no further scoring needed
    if features["is_cancelled"]:
        return 1.0, [
            {
                "factor": "subscription_cancelled",
                "contribution": 1.0,
                "description": "Subscription has been cancelled.",
            }
        ]

    score = 0.0

    # Low engagement in the last 30 days
    ec30 = features["event_count_30d"]
    if ec30 == 0:
        c = 0.4
        desc = "No engagement events in the last 30 days."
    elif ec30 < 5:
        c = 0.25
        desc = f"Only {ec30} engagement events in the last 30 days (< 5)."
    elif ec30 < 15:
        c = 0.10
        desc = f"{ec30} engagement events in the last 30 days (< 15)."
    else:
        c = 0.0
        desc = ""
    if c:
        score += c
        risk_factors.append(
            {"factor": "low_engagement_30d", "contribution": c, "description": desc}
        )

    # Inactivity recency
    days_idle = features["days_since_active"]
    if days_idle is None:
        c = 0.35
        desc = "No previous activity recorded"
    elif days_idle > 30:
        c = 0.35
        desc = f"Last active {days_idle} days ago (> 30 days)."
    elif days_idle > 14:
        c = 0.20
        desc = f"Last active {days_idle} days ago (> 14 days)."
    elif days_idle > 7:
        c = 0.10
        desc = f"Last active {days_idle} days ago (> 7 days)."
    else:
        c = 0.0
        desc = ""
    if c:
        score += c
        risk_factors.append(
            {"factor": "inactivity_recency", "contribution": c, "description": desc}
        )

    # Low watch time
    wt = features["watch_time_30d_hours"]
    if wt < 1:
        c = 0.15
        desc = f"Only {wt:.2f} hours of watch time in the last 30 days (< 1 h)."
    elif wt < 5:
        c = 0.05
        desc = f"{wt:.2f} hours of watch time in the last 30 days (< 5 h)."
    else:
        c = 0.0
        desc = ""
    if c:
        score += c
        risk_factors.append(
            {"factor": "low_watch_time", "contribution": c, "description": desc}
        )

    # Free plan
    if features["plan_score"] == 0:
        c = 0.10
        risk_factors.append(
            {
                "factor": "free_plan",
                "contribution": c,
                "description": "The scoring rule adds points for a free plan.",
            }
        )
        score += c

    # Recent activity — protective signal (negative contribution)
    if features["event_count_7d"] >= 5:
        c = -0.10
        risk_factors.append(
            {
                "factor": "recent_activity_bonus",
                "contribution": c,
                "description": f"{features['event_count_7d']} events in the last 7 days indicate recent engagement.",
            }
        )
        score += c

    return max(0.0, min(1.0, round(score, 3))), risk_factors


def predict_churn_probability(features: Dict[str, Any]) -> float:
    """Backward-compatible wrapper around predict_churn_score().
    Returns only the float score; call predict_churn_score() directly for factors.
    """
    score, _ = predict_churn_score(features)
    return score


def get_risk_level(probability: float) -> str:
    if probability >= 0.6:
        return "high"
    elif probability >= 0.3:
        return "medium"
    return "low"


def get_retention_recommendations(
    features: Dict[str, Any], risk_factors: List[Dict]
) -> List[str]:
    """Return 2–4 practical retention recommendations based on the active risk factors."""
    factor_names = {rf["factor"] for rf in risk_factors}
    recommendations: List[str] = []

    if "inactivity_recency" in factor_names:
        recommendations.append(
            "Send a re-engagement email with content suggestions."
        )

    if "low_engagement_30d" in factor_names:
        recommendations.append(
            "Suggest trending content in familiar genres."
        )

    if "free_plan" in factor_names:
        recommendations.append(
            "Consider an upgrade discount for the free plan."
        )

    if "low_watch_time" in factor_names and "low_engagement_30d" not in factor_names:
        # Avoid duplicate recommendations when both are present
        recommendations.append(
            "Suggest short-form content."
        )

    if "subscription_cancelled" in factor_names:
        recommendations.append(
            "Trigger a win-back campaign with a promotional offer or survey to understand the cancellation reason."
        )

    # Always include at least one general recommendation
    if not recommendations:
        recommendations.append(
            "Continue monitoring engagement."
        )

    return recommendations[:4]


async def run_churn_prediction(user_id: int, db: AsyncSession) -> ChurnPredictionOut:
    """Compute and persist a churn prediction for a user.

    Returns a ChurnPredictionOut Pydantic model (not the ORM object) so the
    router can include the new Phase 1 fields that are not stored as DB columns.
    The DB schema is unchanged; extra detail is stored in features_snapshot JSON.

    The upsert (update-or-insert) pattern here prevents duplicate ChurnPrediction
    rows: a unique constraint on user_id means at most one record per user exists.
    """
    user = await db.get(User, user_id)
    sub = await current_subscription(user_id, db)
    if not user.is_active or user.is_admin or sub is None or sub.status != SubscriptionStatus.active:
        cancelled = sub is not None and sub.status == SubscriptionStatus.cancelled
        # Keep legacy scalar fields while explicitly marking the result as ineligible.
        return ChurnPredictionOut(
            user_id=user_id,
            churn_probability=1.0 if cancelled else 0.0,
            risk_level="high" if cancelled else "low",
            predicted_at=datetime.utcnow(),
            assessment_eligible=False,
            is_cancelled=cancelled,
            has_subscription=sub is not None,
            risk_factors=[],
            retention_recommendations=[],
        )

    features = await compute_user_features(user_id, db)
    prob, risk_factors = predict_churn_score(features)
    risk = get_risk_level(prob)
    recommendations = get_retention_recommendations(features, risk_factors)

    assessed_at = datetime.utcnow()

    # Build the enriched snapshot for the JSON column
    snapshot = dict(features)
    snapshot["risk_factors"] = risk_factors
    snapshot["recommendations"] = recommendations
    snapshot["scoring_method"] = "heuristic_rule_based"
    snapshot["assessed_at"] = assessed_at.isoformat()
    # Always store both booleans explicitly so legacy-record reads never see None
    # when the value is a known false.
    snapshot["has_subscription"] = bool(features.get("has_subscription", False))
    snapshot["is_cancelled"] = bool(features["is_cancelled"])

    # Upsert — prevents duplicate rows; updates existing record if present.
    existing = await db.execute(
        select(ChurnPrediction).where(ChurnPrediction.user_id == user_id)
    )
    prediction = existing.scalar_one_or_none()
    if prediction:
        prediction.churn_probability = prob
        prediction.risk_level = risk
        prediction.predicted_at = assessed_at
        prediction.features_snapshot = json.dumps(snapshot)
    else:
        prediction = ChurnPrediction(
            user_id=user_id,
            churn_probability=prob,
            risk_level=risk,
            predicted_at=assessed_at,
            features_snapshot=json.dumps(snapshot),
        )
        db.add(prediction)

    await db.flush()
    await db.refresh(prediction)

    # Return a Pydantic model with all Phase 1 fields populated from the snapshot
    return ChurnPredictionOut(
        user_id=prediction.user_id,
        churn_probability=prediction.churn_probability,
        risk_level=prediction.risk_level,
        predicted_at=prediction.predicted_at,
        assessment_eligible=True,
        scoring_method=snapshot.get("scoring_method"),
        assessed_at=assessed_at,
        is_cancelled=bool(features["is_cancelled"]),
        has_subscription=features.get("has_subscription", False),
        risk_factors=risk_factors,
        retention_recommendations=recommendations,
    )
