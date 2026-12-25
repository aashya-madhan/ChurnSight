from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, outerjoin

from app.database import get_db
from app.models import User, Subscription, EngagementEvent, ChurnPrediction, SubscriptionStatus
from app.schemas import (
    EngagementSummary, ChurnOverviewStats,
    PlanDistribution, GenreEngagement, ChurnPredictionOut,
)
from app.security import get_current_active_user, get_admin_user
from app.services.churn_predictor import run_churn_prediction

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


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
        select(func.max(EngagementEvent.timestamp)).where(EngagementEvent.user_id == user_id)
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
        raise HTTPException(status_code=500, detail="Prediction failed")
    return prediction


@router.post("/churn/predict-all", response_model=List[ChurnPredictionOut])
async def predict_all_churn(
    _admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    users = await db.execute(select(User).where(User.is_active == True))
    all_users = users.scalars().all()
    results = []
    for user in all_users:
        try:
            pred = await run_churn_prediction(user.id, db)
            results.append(pred)
        except Exception:
            # Skip individual failures; do not abort the whole batch.
            continue
    return results


@router.get("/churn/overview", response_model=ChurnOverviewStats)
async def churn_overview(
    _admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    total_users = (await db.execute(select(func.count(User.id)))).scalar() or 0
    active_subs = (
        await db.execute(
            select(func.count(Subscription.id)).where(
                Subscription.status == SubscriptionStatus.active
            )
        )
    ).scalar() or 0
    cancelled_subs = (
        await db.execute(
            select(func.count(Subscription.id)).where(
                Subscription.status == SubscriptionStatus.cancelled
            )
        )
    ).scalar() or 0

    # cancellation_share_percent: cancelled / (active + cancelled) * 100
    # This is a cancellation share, not a period-based churn rate.
    total_subs = active_subs + cancelled_subs
    cancellation_share = round(cancelled_subs / total_subs * 100, 2) if total_subs > 0 else 0.0

    # Risk counts — active-subscription users only (excludes already-cancelled customers
    # from actionable retention metrics).
    active_user_ids_q = await db.execute(
        select(Subscription.user_id).where(
            Subscription.status == SubscriptionStatus.active
        )
    )
    active_user_ids = {row[0] for row in active_user_ids_q.all()}

    high = 0
    medium = 0
    low = 0
    assessed_active_user_ids = set()

    if active_user_ids:
        risk_rows = await db.execute(
            select(ChurnPrediction.user_id, ChurnPrediction.risk_level).where(
                ChurnPrediction.user_id.in_(active_user_ids)
            )
        )
        for uid, level in risk_rows.all():
            assessed_active_user_ids.add(uid)
            if level == "high":
                high += 1
            elif level == "medium":
                medium += 1
            elif level == "low":
                low += 1

    unassessed = len(active_user_ids - assessed_active_user_ids)

    return ChurnOverviewStats(
        total_users=total_users,
        active_subscriptions=active_subs,
        cancelled_subscriptions=cancelled_subs,
        churn_rate_percent=cancellation_share,  # legacy field — same value, old name
        cancellation_share_percent=cancellation_share,
        high_risk_users=high,
        medium_risk_users=medium,
        low_risk_users=low,
        unassessed_users=unassessed,
    )


@router.get("/churn/all-predictions", response_model=List[ChurnPredictionOut])
async def all_predictions(
    _admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(ChurnPrediction).order_by(ChurnPrediction.churn_probability.desc())
    )
    orm_rows = result.scalars().all()
    # Build Pydantic responses; new Phase 1 fields will be None for legacy records
    # that have no enriched snapshot.
    import json as _json
    out = []
    for row in orm_rows:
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
                scoring_method=snapshot.get("scoring_method"),
                assessed_at=assessed_at,
                is_cancelled=snapshot.get("is_cancelled"),
                has_subscription=snapshot.get("has_subscription"),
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
        .where(EngagementEvent.content_genre.isnot(None))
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
        .where(Subscription.status == SubscriptionStatus.active)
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
