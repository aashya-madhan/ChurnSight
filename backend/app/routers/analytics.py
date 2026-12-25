from datetime import datetime
from typing import List
import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from app.database import get_db
from app.models import User, Subscription, EngagementEvent, ChurnPrediction, SubscriptionStatus
from app.schemas import (
    EngagementSummary, ChurnOverviewStats,
    PlanDistribution, GenreEngagement, ChurnPredictionOut,
)
from app.security import get_current_active_user, get_admin_user
from app.services.churn_predictor import active_customer_subscription, run_churn_prediction

router = APIRouter(prefix="/api/analytics", tags=["analytics"])
logger = logging.getLogger(__name__)


# ── Per-user engagement summary ───────────────────────────────────────────────

@router.get("/engagement/me", response_model=EngagementSummary)
async def my_engagement_summary(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    return await _build_engagement_summary(current_user.id, db)


@router.get("/engagement/{user_id}", response_model=EngagementSummary)
async def user_engagement_summary(
    user_id: int,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    if not current_user.is_admin and current_user.id != user_id:
        raise HTTPException(status_code=403, detail="Not allowed")
    return await _build_engagement_summary(user_id, db)


async def _build_engagement_summary(user_id: int, db: AsyncSession) -> EngagementSummary:
    # Total watch time
    wt = await db.execute(
        select(func.sum(EngagementEvent.duration_seconds)).where(
            EngagementEvent.user_id == user_id,
            EngagementEvent.event_type == "watch",
        )
    )
    total_watch_time = wt.scalar() or 0

    # Total events
    te = await db.execute(
        select(func.count(EngagementEvent.id)).where(EngagementEvent.user_id == user_id)
    )
    total_events = te.scalar() or 0

    # Unique content
    uc = await db.execute(
        select(func.count(func.distinct(EngagementEvent.content_id))).where(
            EngagementEvent.user_id == user_id,
            EngagementEvent.content_id.isnot(None),
        )
    )
    unique_content = uc.scalar() or 0

    # Favourite genre
    genre_q = await db.execute(
        select(EngagementEvent.content_genre, func.count(EngagementEvent.id).label("cnt"))
        .where(
            EngagementEvent.user_id == user_id,
            EngagementEvent.content_genre.isnot(None),
        )
        .group_by(EngagementEvent.content_genre)
        .order_by(func.count(EngagementEvent.id).desc())
        .limit(1)
    )
    top_genre_row = genre_q.first()
    favorite_genre = top_genre_row[0] if top_genre_row else None

    # Most used device
    dev_q = await db.execute(
        select(EngagementEvent.device_type, func.count(EngagementEvent.id).label("cnt"))
        .where(
            EngagementEvent.user_id == user_id,
            EngagementEvent.device_type.isnot(None),
        )
        .group_by(EngagementEvent.device_type)
        .order_by(func.count(EngagementEvent.id).desc())
        .limit(1)
    )
    top_dev_row = dev_q.first()
    most_used_device = top_dev_row[0] if top_dev_row else None

    # Average duration per engagement event.
    # NOTE: avg_session_duration_seconds measures the mean duration_seconds of
    # individual engagement events, NOT the duration of a browsing session.
    # Sessions are not tracked in this schema; rename or redefine if true session
    # duration becomes available.
    avg_q = await db.execute(
        select(func.avg(EngagementEvent.duration_seconds)).where(
            EngagementEvent.user_id == user_id,
            EngagementEvent.duration_seconds.isnot(None),
        )
    )
    avg_duration = avg_q.scalar() or 0.0

    # Last active
    la_q = await db.execute(
        select(func.max(EngagementEvent.timestamp)).where(
            EngagementEvent.user_id == user_id, EngagementEvent.timestamp <= datetime.utcnow()
        )
    )
    last_active = la_q.scalar()

    return EngagementSummary(
        user_id=user_id,
        total_watch_time_seconds=int(total_watch_time),
        total_events=int(total_events),
        unique_content_count=int(unique_content),
        favorite_genre=favorite_genre,
        most_used_device=most_used_device,
        avg_session_duration_seconds=round(float(avg_duration), 2),
        last_active=last_active,
    )


# ── Churn prediction ──────────────────────────────────────────────────────────

@router.post("/churn/predict/me", response_model=ChurnPredictionOut)
async def predict_my_churn(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    # current_user is already authenticated and confirmed active; no existence check needed.
    try:
        prediction = await run_churn_prediction(current_user.id, db)
    except Exception:
        logger.exception("Prediction failed for user_id=%s", current_user.id)
        raise HTTPException(status_code=500, detail="Prediction failed")
    return prediction


@router.post("/churn/predict/{user_id}", response_model=ChurnPredictionOut)
async def predict_user_churn(
    user_id: int,
    _admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    # Verify the target user exists before attempting prediction.
    user_check = await db.execute(select(User).where(User.id == user_id))
    if user_check.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="User not found")

    try:
        prediction = await run_churn_prediction(user_id, db)
    except Exception:
        logger.exception("Prediction failed for user_id=%s", user_id)
        raise HTTPException(status_code=500, detail="Prediction failed")
    return prediction


@router.post("/churn/predict-all", response_model=List[ChurnPredictionOut])
async def predict_all_churn(
    _admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    user_ids = (await db.scalars(
        select(User.id).where(
            User.is_active.is_(True), User.is_admin.is_(False), active_customer_subscription()
        )
    )).all()
    results = []
    for user_id in user_ids:
        try:
            async with db.begin_nested():
                pred = await run_churn_prediction(user_id, db)
            if pred.assessment_eligible:
                results.append(pred)
        except Exception:
            logger.exception("Batch assessment failed for user_id=%s", user_id)
    return results


def current_assessment():
    latest_active_update = (
        select(func.max(func.coalesce(Subscription.updated_at, Subscription.created_at)))
        .where(Subscription.user_id == User.id, Subscription.status == SubscriptionStatus.active)
        .correlate(User)
        .scalar_subquery()
    )
    return ChurnPrediction.predicted_at >= latest_active_update


@router.get("/churn/overview", response_model=ChurnOverviewStats)
async def churn_overview(
    _admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    total_users = await db.scalar(select(func.count(User.id)).where(User.is_admin.is_(False)))
    counts = dict((await db.execute(
        select(Subscription.status, func.count(Subscription.id))
        .join(User, User.id == Subscription.user_id)
        .where(User.is_admin.is_(False))
        .group_by(Subscription.status)
    )).all())
    active_subs = counts.get(SubscriptionStatus.active, 0)
    cancelled_subs = counts.get(SubscriptionStatus.cancelled, 0)
    total_subs = active_subs + cancelled_subs
    cancellation_share = round(cancelled_subs / total_subs * 100, 2) if total_subs else 0.0

    risk_counts = dict((await db.execute(
        select(ChurnPrediction.risk_level, func.count(User.id))
        .outerjoin(ChurnPrediction, (ChurnPrediction.user_id == User.id) & current_assessment())
        .where(User.is_admin.is_(False), User.is_active.is_(True), active_customer_subscription())
        .group_by(ChurnPrediction.risk_level)
    )).all())

    return ChurnOverviewStats(
        total_users=total_users,
        active_subscriptions=active_subs,
        cancelled_subscriptions=cancelled_subs,
        churn_rate_percent=cancellation_share,  # legacy field — same value, old name
        cancellation_share_percent=cancellation_share,
        high_risk_users=risk_counts.get("high", 0),
        medium_risk_users=risk_counts.get("medium", 0),
        low_risk_users=risk_counts.get("low", 0),
        unassessed_users=risk_counts.get(None, 0),
    )


@router.get("/churn/all-predictions", response_model=List[ChurnPredictionOut])
async def all_predictions(
    _admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(ChurnPrediction, (User.is_active.is_(True) & current_assessment()).label("eligible"))
        .join(User, User.id == ChurnPrediction.user_id)
        .where(User.is_admin.is_(False))
        .order_by(ChurnPrediction.churn_probability.desc())
    )
    orm_rows = result.all()
    # Build Pydantic responses; new Phase 1 fields will be None for legacy records
    # that have no enriched snapshot.
    import json as _json
    out = []
    for row, eligible in orm_rows:
        snapshot = {}
        if row.features_snapshot:
            try:
                snapshot = _json.loads(row.features_snapshot)
            except Exception:
                snapshot = {}
        from datetime import datetime as _dt
        assessed_raw = snapshot.get("assessed_at")
        assessed_at = None
        if assessed_raw:
            try:
                assessed_at = _dt.fromisoformat(assessed_raw)
            except Exception:
                assessed_at = None
        out.append(
            ChurnPredictionOut(
                user_id=row.user_id,
                churn_probability=row.churn_probability,
                risk_level=row.risk_level,
                predicted_at=row.predicted_at,
                assessment_eligible=bool(eligible),
                scoring_method=snapshot.get("scoring_method"),
                assessed_at=assessed_at,
                # Normalise to bool — legacy snapshots may store 0/1 as int.
                is_cancelled=bool(snapshot["is_cancelled"]) if "is_cancelled" in snapshot else None,
                has_subscription=bool(snapshot["has_subscription"]) if "has_subscription" in snapshot else None,
                risk_factors=snapshot.get("risk_factors"),
                retention_recommendations=snapshot.get("recommendations"),
            )
        )
    return out


# ── Platform-wide genre engagement ───────────────────────────────────────────

@router.get("/genres", response_model=List[GenreEngagement])
async def genre_engagement(
    _admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    rows = await db.execute(
        select(
            EngagementEvent.content_genre,
            # Watch-time sum restricted to watch events only
            func.sum(
                EngagementEvent.duration_seconds
            ).filter(EngagementEvent.event_type == "watch").label("total_watch"),
            # Event count covers all event types for this genre
            func.count(EngagementEvent.id).label("event_count"),
        )
        .join(User, User.id == EngagementEvent.user_id)
        .where(EngagementEvent.content_genre.isnot(None), User.is_admin.is_(False))
        .group_by(EngagementEvent.content_genre)
        .order_by(
            func.sum(EngagementEvent.duration_seconds)
            .filter(EngagementEvent.event_type == "watch")
            .desc()
        )
    )
    return [
        GenreEngagement(
            genre=row[0],
            total_watch_time_seconds=int(row[1] or 0),
            event_count=int(row[2]),
        )
        for row in rows.all()
    ]


# ── Plan distribution ─────────────────────────────────────────────────────────

@router.get("/plans", response_model=List[PlanDistribution])
async def plan_distribution(
    _admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    rows = await db.execute(
        select(
            Subscription.plan,
            func.count(Subscription.id).label("cnt"),
        )
        .join(User, User.id == Subscription.user_id)
        .where(Subscription.status == SubscriptionStatus.active, User.is_admin.is_(False))
        .group_by(Subscription.plan)
    )
    data = rows.all()
    total = sum(r[1] for r in data)
    return [
        PlanDistribution(
            plan=row[0].value,
            count=row[1],
            percentage=round(row[1] / total * 100, 2) if total else 0.0,
        )
        for row in data
    ]
