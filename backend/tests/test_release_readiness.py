from datetime import datetime, timedelta

import secrets

import jwt

import pytest
from sqlalchemy import func, select

from app.config import settings
from app.models import ChurnPrediction, EngagementEvent, Subscription, SubscriptionStatus, User
from app.security import create_access_token, verify_password
from app.services.churn_predictor import run_churn_prediction
from seed import initialize_admin, seed_demo
from tests.conftest import (
    create_engagement_events,
    create_subscription,
    create_test_user,
    get_admin_token,
    get_user_token,
)

pytestmark = pytest.mark.asyncio


def auth(token):
    return {"Authorization": f"Bearer {token}"}


async def test_customer_retention_metrics_exclude_administrators(client, db):
    admin_headers = auth(await get_admin_token(client, db))
    admin = await db.scalar(select(User).where(User.is_admin.is_(True)))
    customer = await create_test_user(db)
    inactive = await create_test_user(db, username="inactive", email="inactive@example.com")
    inactive.is_active = False
    for account in (admin, customer, inactive):
        await create_subscription(db, account.id)
    await create_subscription(db, admin.id, status=SubscriptionStatus.cancelled)
    await create_engagement_events(db, admin.id, 2, duration_seconds=3600)
    await create_engagement_events(db, customer.id, 1, duration_seconds=45)
    await create_engagement_events(db, customer.id, 1, event_type="search", duration_seconds=600)
    db.add(ChurnPrediction(user_id=admin.id, churn_probability=0.99, risk_level="high"))
    await db.commit()

    batch = await client.post("/api/analytics/churn/predict-all", headers=admin_headers)
    assert batch.status_code == 200, batch.text
    assert [row["user_id"] for row in batch.json()] == [customer.id]
    assert batch.json()[0]["assessment_eligible"] is True

    overview = (await client.get("/api/analytics/churn/overview", headers=admin_headers)).json()
    assert overview == dict(total_users=2, active_subscriptions=2, cancelled_subscriptions=0,
                           churn_rate_percent=0.0, cancellation_share_percent=0.0, high_risk_users=0,
                           medium_risk_users=1, low_risk_users=0, unassessed_users=0)
    stored = (await client.get("/api/analytics/churn/all-predictions", headers=admin_headers)).json()
    assert [row["user_id"] for row in stored] == [customer.id]
    directory = (await client.get("/api/users/", headers=admin_headers)).json()
    assert any(row["id"] == admin.id and row["is_admin"] for row in directory)
    genres = (await client.get("/api/analytics/genres", headers=admin_headers)).json()
    assert genres == [{"genre": "Drama", "total_watch_time_seconds": 45, "event_count": 2}]
    plans = (await client.get("/api/analytics/plans", headers=admin_headers)).json()
    assert plans == [{"plan": "basic", "count": 2, "percentage": 100.0}]


@pytest.mark.parametrize("status", [None, SubscriptionStatus.trial, SubscriptionStatus.paused, SubscriptionStatus.cancelled])
async def test_ineligible_customer_receives_status_without_assessment(client, db, status):
    customer = await create_test_user(db)
    if status:
        await create_subscription(db, customer.id, status=status)
    await db.commit()
    response = await client.post("/api/analytics/churn/predict/me", headers=auth(await get_user_token(client, customer.username)))
    assert response.status_code == 200
    data = response.json()
    assert data["assessment_eligible"] is False
    assert data["has_subscription"] is (status is not None)
    assert data["is_cancelled"] is (status == SubscriptionStatus.cancelled)
    assert data["assessed_at"] is None
    assert data["risk_factors"] == []
    assert await db.scalar(select(func.count(ChurnPrediction.id))) == 0


async def test_previous_assessment_is_stale_after_resubscription(client, db):
    customer = await create_test_user(db)
    old = await create_subscription(db, customer.id)
    db.add(ChurnPrediction(
        user_id=customer.id, churn_probability=0.9, risk_level="high",
        predicted_at=datetime.utcnow() - timedelta(days=1),
    ))
    old.status = SubscriptionStatus.cancelled
    await create_subscription(db, customer.id)
    await db.commit()
    headers = auth(await get_admin_token(client, db))
    overview = (await client.get("/api/analytics/churn/overview", headers=headers)).json()
    assert overview["unassessed_users"] == 1
    assert overview["high_risk_users"] == 0
    assert overview["cancellation_share_percent"] == 50.0
    predictions = (await client.get("/api/analytics/churn/all-predictions", headers=headers)).json()
    assert predictions[0]["assessment_eligible"] is False
    historical = (await client.get("/api/subscriptions/?status_filter=cancelled", headers=headers)).json()
    assert [record["id"] for record in historical] == [old.id]


async def test_cancellation_disables_renewal_and_preserves_history(client, db):
    customer = await create_test_user(db)
    old = await create_subscription(db, customer.id)
    await db.commit()
    headers = auth(await get_user_token(client, customer.username))
    created = await client.post("/api/subscriptions/", headers=headers, json={"plan": "premium", "monthly_price": 19.99})
    assert created.status_code == 201
    current_id = created.json()["id"]
    history = (await client.get("/api/subscriptions/me", headers=headers)).json()
    replaced = next(record for record in history if record["id"] == old.id)
    assert replaced["status"] == "cancelled" and replaced["auto_renew"] is False

    edited = await client.put(f"/api/subscriptions/{current_id}", headers=headers,
                              json={"status": "cancelled", "auto_renew": True})
    assert edited.status_code == 200
    assert edited.json()["auto_renew"] is False
    created = await client.post("/api/subscriptions/", headers=headers, json={"plan": "basic", "monthly_price": 7.99})
    current_id = created.json()["id"]
    cancelled = await client.delete(f"/api/subscriptions/{current_id}/cancel", headers=headers, params={"reason": "Cost"})
    repeated = await client.delete(f"/api/subscriptions/{current_id}/cancel", headers=headers)
    assert cancelled.status_code == repeated.status_code == 200
    assert cancelled.json()["auto_renew"] is False
    assert repeated.json() == cancelled.json()
    assert repeated.json()["cancellation_reason"] == "Cost"
    db.expire_all()
    assert (await db.get(Subscription, current_id)).auto_renew is False


async def test_no_previous_activity_in_assessment(db, client):
    customer = await create_test_user(db)
    await create_subscription(db, customer.id)
    await db.commit()
    token = await get_user_token(client, customer.username)
    headers = auth(token)
    response = await client.post("/api/engagement/", headers=headers, json={
        "event_type": "watch",
        "timestamp": (datetime.utcnow() + timedelta(days=1)).isoformat(),
    })
    assert response.status_code == 201
    result = await run_churn_prediction(customer.id, db)
    recency = next(factor for factor in result.risk_factors if factor["factor"] == "inactivity_recency")
    assert recency["description"] == "No previous activity recorded"
    assert recency["contribution"] == 0.35


async def test_customer_cannot_use_administrator_routes(client):
    registration = await client.post("/api/auth/register", json={
        "username": "registered", "email": "registered@example.com", "password": "testpass123",
    })
    assert registration.status_code == 201, registration.text
    customer = registration.json()
    assert customer["is_admin"] is False
    customer_id = customer["id"]
    headers = auth(await get_user_token(client, customer["username"]))
    assert (await client.get("/api/users/me", headers=headers)).json()["id"] == customer_id
    for path in ("users/", "subscriptions/", "analytics/churn/overview", "analytics/churn/all-predictions",
                 "analytics/genres", "analytics/plans"):
        assert (await client.get(f"/api/{path}", headers=headers)).status_code == 403
    for path in ("predict-all", f"predict/{customer_id}"):
        assert (await client.post(f"/api/analytics/churn/{path}", headers=headers)).status_code == 403


async def test_demo_seed_is_idempotent_and_keeps_existing_data(db, monkeypatch):
    monkeypatch.setattr(settings, "app_env", "development")
    admin = await create_test_user(db, username="existing", email="existing@example.com", is_admin=True)
    old_hash = admin.hashed_password
    existing_sub = await create_subscription(db, admin.id)
    await create_engagement_events(db, admin.id, 1)
    await db.commit()

    now = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    assert await seed_demo(db, now=now) == 50
    await db.commit()
    counts = {model: await db.scalar(select(func.count()).select_from(model))
              for model in (User, Subscription, EngagementEvent, ChurnPrediction)}
    assert await seed_demo(db, now=now + timedelta(days=1)) == 0
    await db.commit()
    for model, count in counts.items():
        assert await db.scalar(select(func.count()).select_from(model)) == count
    assert await db.scalar(select(func.count()).select_from(User).where(
        User.email.like("churnsight-demo-%@example.com"), User.is_admin.is_(False))) == 50
    assert set(await db.scalars(select(ChurnPrediction.risk_level).distinct())) == {"high", "medium", "low"}
    assert (await db.get(Subscription, existing_sub.id)).status == SubscriptionStatus.active
    assert not await initialize_admin(db)
    assert (await db.get(User, admin.id)).hashed_password == old_hash
    monkeypatch.setattr(settings, "app_env", "production")
    with pytest.raises(ValueError, match="development"):
        await seed_demo(db, now=now)


async def test_admin_initialization_requires_environment_and_keeps_password(db, monkeypatch):
    monkeypatch.delenv("CHURNSIGHT_ADMIN_PASSWORD", raising=False)
    with pytest.raises(ValueError, match="CHURNSIGHT_ADMIN_PASSWORD"):
        await initialize_admin(db)
    password = secrets.token_urlsafe(24)
    monkeypatch.setenv("CHURNSIGHT_ADMIN_PASSWORD", password)
    monkeypatch.setenv("CHURNSIGHT_ADMIN_EMAIL", "first-admin@example.com")
    monkeypatch.setenv("CHURNSIGHT_ADMIN_USERNAME", "first-admin")
    assert await initialize_admin(db)
    await db.commit()
    monkeypatch.setenv("CHURNSIGHT_ADMIN_PASSWORD", secrets.token_urlsafe(24))
    assert not await initialize_admin(db)
    admin = await db.scalar(select(User).where(User.is_admin.is_(True)))
    assert verify_password(password, admin.hashed_password)

async def test_admin_bootstrap_rejects_predictable_passwords_in_production(db, monkeypatch):
    monkeypatch.setattr(settings, "app_env", "production")
    username = "bootstrap-operator"
    monkeypatch.setenv("CHURNSIGHT_ADMIN_USERNAME", username)
    monkeypatch.setenv("CHURNSIGHT_ADMIN_EMAIL", "bootstrap-operator@example.com")

    for password in ("Abcdef1!" * 3, "A" * 20, username + secrets.token_urlsafe(18)):
        monkeypatch.setenv("CHURNSIGHT_ADMIN_PASSWORD", password)
        with pytest.raises(ValueError, match="administrator password|CHURNSIGHT_ADMIN_PASSWORD"):
            await initialize_admin(db)

    assert await db.scalar(select(User).where(User.is_admin.is_(True))) is None


async def test_protected_api_requires_a_current_token_with_subject_and_expiry(client, db):
    customer = await create_test_user(db)
    username = customer.username
    await db.commit()

    valid = create_access_token({"sub": username})
    response = await client.get("/api/users/me", headers=auth(valid))
    assert response.status_code == 200

    expired = create_access_token({"sub": username}, expires_delta=timedelta(seconds=-60))
    no_expiry = jwt.encode({"sub": username}, settings.secret_key, algorithm=settings.algorithm)
    no_subject = create_access_token({})
    for token in (expired, no_expiry, no_subject):
        response = await client.get("/api/users/me", headers=auth(token))
        assert response.status_code == 401
        assert response.headers["WWW-Authenticate"] == "Bearer"
