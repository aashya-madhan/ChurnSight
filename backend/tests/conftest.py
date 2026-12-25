"""
Test configuration and fixtures for ChurnSight Phase 1 tests.

Uses an in-memory SQLite database (sqlite+aiosqlite:///:memory:) so the
production database (churnsight.db) is never touched.
"""
import asyncio
from datetime import datetime, timedelta
from typing import AsyncGenerator

import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker

from app.database import Base, get_db
from app.main import app
from app.models import User, Subscription, EngagementEvent, SubscriptionStatus, SubscriptionPlan
from app.security import hash_password

# In-memory test database — isolated from the production SQLite file
TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"

test_engine = create_async_engine(TEST_DATABASE_URL, echo=False)
TestSessionLocal = async_sessionmaker(test_engine, expire_on_commit=False, class_=AsyncSession)


async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
    async with TestSessionLocal.begin() as session:
        yield session


# Apply the dependency override globally for all tests
app.dependency_overrides[get_db] = override_get_db


@pytest_asyncio.fixture(scope="function")
async def db() -> AsyncGenerator[AsyncSession, None]:
    """Create all tables fresh for each test, then drop them after."""
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with TestSessionLocal() as session:
        yield session
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest_asyncio.fixture(scope="function")
async def client(db: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    """Async HTTP test client backed by the in-memory database."""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


# ── Helpers ───────────────────────────────────────────────────────────────────

async def create_test_user(
    db: AsyncSession,
    username: str = "testuser",
    email: str = "test@example.com",
    password: str = "testpass123",
    is_admin: bool = False,
) -> User:
    user = User(
        username=username,
        email=email,
        hashed_password=hash_password(password),
        is_active=True,
        is_admin=is_admin,
    )
    db.add(user)
    await db.flush()
    await db.refresh(user)
    return user


async def create_subscription(
    db: AsyncSession,
    user_id: int,
    status: SubscriptionStatus = SubscriptionStatus.active,
    plan: SubscriptionPlan = SubscriptionPlan.basic,
) -> Subscription:
    sub = Subscription(
        user_id=user_id,
        plan=plan,
        status=status,
        start_date=datetime.utcnow() - timedelta(days=90),
        monthly_price=9.99,
    )
    db.add(sub)
    await db.flush()
    return sub


async def create_engagement_events(
    db: AsyncSession,
    user_id: int,
    count: int,
    days_ago: int = 10,
    event_type: str = "watch",
    duration_seconds: int = 1800,
) -> None:
    for i in range(count):
        event = EngagementEvent(
            user_id=user_id,
            event_type=event_type,
            content_genre="Drama",
            duration_seconds=duration_seconds,
            timestamp=datetime.utcnow() - timedelta(days=days_ago, hours=i),
        )
        db.add(event)
    await db.flush()


async def get_admin_token(client: AsyncClient, db: AsyncSession) -> str:
    """Create an admin user, commit, then return a JWT token."""
    admin = await create_test_user(
        db, username="admin", email="admin@example.com", is_admin=True
    )
    # Commit so the app's own DB session (opened separately) can see this user
    await db.commit()
    resp = await client.post(
        "/api/auth/login",
        data={"username": "admin", "password": "testpass123"},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


async def get_user_token(client: AsyncClient, username: str) -> str:
    resp = await client.post(
        "/api/auth/login",
        data={"username": username, "password": "testpass123"},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]
