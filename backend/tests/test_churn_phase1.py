"""
Phase 1 churn prediction tests.

All tests use an in-memory SQLite database via the conftest fixtures.
The production database (churnsight.db) is never read or written.
"""
import json
from datetime import datetime, timedelta

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from app.models import (
    User, Subscription, EngagementEvent, ChurnPrediction,
    SubscriptionStatus, SubscriptionPlan,
)
from app.services.churn_predictor import (
    compute_user_features,
    predict_churn_score,
    run_churn_prediction,
)
from tests.conftest import (
    create_test_user,
    create_subscription,
    create_engagement_events,
    get_admin_token,
    get_user_token,
)

pytestmark = pytest.mark.asyncio


# ── 1. High engagement active customer ───────────────────────────────────────

async def test_high_engagement_active_customer(db: AsyncSession, client: AsyncClient):
    user = await create_test_user(db, username="active_user", email="active@example.com")
    await create_subscription(db, user.id, status=SubscriptionStatus.active, plan=SubscriptionPlan.premium)
    # 20 watch events in last 30 days, 2 hours each
    await create_engagement_events(db, user.id, count=20, days_ago=5, duration_seconds=3600)
    await db.commit()

    result = await run_churn_prediction(user.id, db)

    assert result.churn_probability < 0.5, f"Expected < 0.5, got {result.churn_probability}"
    assert result.risk_level in ("low", "medium"), f"Expected low/medium, got {result.risk_level}"


# ── 2. Inactive customer with low engagement ─────────────────────────────────

async def test_inactive_customer_low_engagement(db: AsyncSession, client: AsyncClient):
    user = await create_test_user(db, username="inactive_user", email="inactive@example.com")
    await create_subscription(db, user.id, status=SubscriptionStatus.active)
    # No engagement events at all
    await db.commit()

    result = await run_churn_prediction(user.id, db)

    assert result.churn_probability > 0.5, f"Expected > 0.5, got {result.churn_probability}"
    assert result.risk_level == "high", f"Expected high, got {result.risk_level}"


# ── 3. Already cancelled customer ────────────────────────────────────────────

async def test_cancelled_customer(db: AsyncSession, client: AsyncClient):
    user = await create_test_user(db, username="cancelled_user", email="cancelled@example.com")
    await create_subscription(db, user.id, status=SubscriptionStatus.cancelled)
    await db.commit()

    result = await run_churn_prediction(user.id, db)

    assert result.churn_probability == 1.0, f"Expected 1.0, got {result.churn_probability}"
    assert result.is_cancelled is True, f"Expected is_cancelled=True, got {result.is_cancelled}"


# ── 4. Customer with no subscription ─────────────────────────────────────────

async def test_customer_no_subscription(db: AsyncSession, client: AsyncClient):
    user = await create_test_user(db, username="nosub_user", email="nosub@example.com")
    # No subscription record
    await db.commit()

    # Should not raise
    result = await run_churn_prediction(user.id, db)

    assert result is not None
    assert 0.0 <= result.churn_probability <= 1.0
    assert result.has_subscription is False


# ── 5. Customer with no engagement events ────────────────────────────────────

async def test_customer_no_engagement(db: AsyncSession, client: AsyncClient):
    user = await create_test_user(db, username="noevents_user", email="noevents@example.com")
    await create_subscription(db, user.id, status=SubscriptionStatus.active)
    # No engagement events
    await db.commit()

    result = await run_churn_prediction(user.id, db)

    assert result is not None
    assert 0.0 <= result.churn_probability <= 1.0


# ── 6. Score boundary check ───────────────────────────────────────────────────

async def test_score_boundaries(db: AsyncSession, client: AsyncClient):
    users_data = [
        ("boundary_a", "ba@example.com", SubscriptionStatus.active, 0, 0),
        ("boundary_b", "bb@example.com", SubscriptionStatus.active, 10, 5),
        ("boundary_c", "bc@example.com", SubscriptionStatus.cancelled, 0, 0),
    ]
    for username, email, status, event_count, days_ago in users_data:
        u = await create_test_user(db, username=username, email=email)
        await create_subscription(db, u.id, status=status)
        if event_count > 0:
            await create_engagement_events(db, u.id, count=event_count, days_ago=days_ago)
        await db.commit()

        result = await run_churn_prediction(u.id, db)
        assert 0.0 <= result.churn_probability <= 1.0, (
            f"Score out of bounds for {username}: {result.churn_probability}"
        )


# ── 7. Risk factor contributions ─────────────────────────────────────────────

async def test_risk_factor_contributions(db: AsyncSession, client: AsyncClient):
    """User with no events and 35 days of inactivity should have specific factors."""
    user = await create_test_user(db, username="risky_user", email="risky@example.com")
    await create_subscription(db, user.id, status=SubscriptionStatus.active, plan=SubscriptionPlan.free)
    # No engagement events → days_since_active = 999, event_count_30d = 0
    await db.commit()

    features = await compute_user_features(user.id, db)
    score, risk_factors = predict_churn_score(features)

    factor_names = {rf["factor"] for rf in risk_factors}
    assert "low_engagement_30d" in factor_names, f"Expected low_engagement_30d, got {factor_names}"
    assert "inactivity_recency" in factor_names, f"Expected inactivity_recency, got {factor_names}"
    assert "free_plan" in factor_names, f"Expected free_plan, got {factor_names}"

    # Verify contribution values match the documented weights
    low_eng = next(rf for rf in risk_factors if rf["factor"] == "low_engagement_30d")
    assert low_eng["contribution"] == 0.4, f"Expected 0.4, got {low_eng['contribution']}"

    inactivity = next(rf for rf in risk_factors if rf["factor"] == "inactivity_recency")
    assert inactivity["contribution"] == 0.35, f"Expected 0.35, got {inactivity['contribution']}"

    free = next(rf for rf in risk_factors if rf["factor"] == "free_plan")
    assert free["contribution"] == 0.10, f"Expected 0.10, got {free['contribution']}"


# ── 8. Zero denominator in overview ─────────────────────────────────────────

async def test_zero_denominator_analytics(db: AsyncSession, client: AsyncClient):
    """Overview endpoint must return 200 with churn_rate_percent=0.0 when no subscriptions exist."""
    admin_token = await get_admin_token(client, db)
    # admin user is committed and token is valid; no subscriptions exist

    resp = await client.get(
        "/api/analytics/churn/overview",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["churn_rate_percent"] == 0.0
    assert data["cancellation_share_percent"] == 0.0


# ── 9. No duplicate predictions ─────────────────────────────────────────────

async def test_no_duplicate_predictions(db: AsyncSession, client: AsyncClient):
    user = await create_test_user(db, username="dedup_user", email="dedup@example.com")
    await create_subscription(db, user.id, status=SubscriptionStatus.active)
    await db.commit()

    # Run prediction twice
    await run_churn_prediction(user.id, db)
    await db.commit()
    await run_churn_prediction(user.id, db)
    await db.commit()

    count_result = await db.execute(
        select(func.count(ChurnPrediction.id)).where(ChurnPrediction.user_id == user.id)
    )
    count = count_result.scalar()
    assert count == 1, f"Expected 1 record, found {count}"


# ── 10. Unauthorized admin access ────────────────────────────────────────────

async def test_unauthorized_admin_access(db: AsyncSession, client: AsyncClient):
    """Overview endpoint requires authentication."""
    # Create tables and commit so the app doesn't error on table absence
    await db.commit()

    resp = await client.get("/api/analytics/churn/overview")
    assert resp.status_code in (401, 403), f"Expected 401/403, got {resp.status_code}"


# ── 11. Cross-user analytics ─────────────────────────────────────────────────

async def test_cross_user_analytics(db: AsyncSession, client: AsyncClient):
    """Regular user A should not access user B's engagement summary."""
    user_a = await create_test_user(db, username="user_a", email="usera@example.com")
    user_b = await create_test_user(db, username="user_b", email="userb@example.com")
    # Commit so the app can see both users during authentication
    await db.commit()

    token_a = await get_user_token(client, "user_a")

    resp = await client.get(
        f"/api/analytics/engagement/{user_b.id}",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert resp.status_code == 403, f"Expected 403, got {resp.status_code}"


# ── 12. Nonexistent user prediction returns 404 ──────────────────────────────

async def test_nonexistent_user_prediction(db: AsyncSession, client: AsyncClient):
    admin_token = await get_admin_token(client, db)
    # admin is committed; user 99999 does not exist

    resp = await client.post(
        "/api/analytics/churn/predict/99999",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert resp.status_code == 404, f"Expected 404, got {resp.status_code}: {resp.text}"
