"""Explicit administrator initialization and development demo data commands."""

import argparse
import asyncio
import os
import random
import secrets
from datetime import datetime, timedelta

from pydantic import ValidationError
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import AsyncSessionLocal, Base, engine
from app.models import EngagementEvent, Subscription, SubscriptionPlan, SubscriptionStatus, User
from app.schemas import UserCreate
from app.security import hash_password
from app.services.churn_predictor import run_churn_prediction


async def initialize_admin(db: AsyncSession) -> bool:
    if await db.scalar(select(User.id).where(User.is_admin.is_(True)).limit(1)) is not None:
        return False

    password = os.getenv("CHURNSIGHT_ADMIN_PASSWORD", "")
    if (
        len(password) < 16
        or len(password.encode("utf-8")) > 72
        or len(set(password.casefold().strip())) < 8
        or any(password == (password[:size] * len(password))[:len(password)] for size in range(1, 9))
    ):
        raise ValueError(
            "Set CHURNSIGHT_ADMIN_PASSWORD to a unique, randomly generated password "
            "with at least 16 characters and at most 72 UTF-8 bytes."
        )
    try:
        account = UserCreate(
            email=os.getenv("CHURNSIGHT_ADMIN_EMAIL", ""),
            username=os.getenv("CHURNSIGHT_ADMIN_USERNAME", ""),
            password=password,
        )
    except ValidationError:
        raise ValueError("Set a valid CHURNSIGHT_ADMIN_EMAIL and CHURNSIGHT_ADMIN_USERNAME.") from None

    password_lower = password.casefold()
    if account.username.casefold() in password_lower or str(account.email).casefold() in password_lower:
        raise ValueError("The administrator password must not contain the username or email address.")

    collision = await db.scalar(select(User.id).where(
        or_(User.username == account.username, User.email == account.email)
    ).limit(1))
    if collision is not None:
        raise ValueError("Administrator username or email already belongs to an account.")

    db.add(User(
        email=account.email,
        username=account.username,
        hashed_password=hash_password(password),
        full_name="Administrator",
        is_admin=True,
    ))
    await db.flush()
    return True


async def seed_demo(db: AsyncSession, *, now: datetime) -> int:
    if settings.app_env != "development":
        raise ValueError("Demo data can only be seeded in development.")

    rng = random.Random(33021)
    plans = list(SubscriptionPlan)
    prices = [0, 7.99, 13.99, 19.99]
    genres = ["Action", "Comedy", "Drama", "Documentary", "Sci-Fi"]
    devices = ["desktop", "mobile", "tablet", "tv"]
    profiles = ["frequent", "occasional", "inactive", "silent", "cancelled", "unsubscribed"]
    usernames = [f"churnsight-demo-{i:02d}" for i in range(1, 51)]
    emails = [f"{name}@example.com" for name in usernames]
    existing = (await db.execute(select(User.username, User.email).where(
        or_(User.username.in_(usernames), User.email.in_(emails))
    ))).all()
    existing_names = {row.username for row in existing}
    existing_emails = {row.email for row in existing}
    added = 0

    for i, (username, email) in enumerate(zip(usernames, emails), start=1):
        profile = profiles[(i - 1) % len(profiles)]
        plan_index = rng.randrange(len(plans))
        tenure = rng.randint(90, 240)
        cancelled = profile == "cancelled"
        cancelled_at = now - timedelta(days=rng.randint(5, 15)) if cancelled else None
        if profile == "frequent":
            event_count, age = rng.randint(17, 26), 1
        elif profile == "occasional":
            event_count, age = rng.randint(2, 4), 17
        elif profile == "inactive":
            event_count, age = rng.randint(2, 6), 50
        elif cancelled:
            event_count, age = rng.randint(1, 5), 22
        else:
            event_count, age = 0, 1

        events = [
            EngagementEvent(
                event_type="watch" if j % 4 != 3 else "search",
                content_id=f"demo-title-{j % 7 + 1}",
                content_title=f"Synthetic title {j % 7 + 1}",
                content_genre=rng.choice(genres),
                duration_seconds=rng.choice([45, 90, 180, 1800, 3600]) if j % 4 != 3 else None,
                device_type=rng.choice(devices),
                timestamp=now - timedelta(days=age, hours=j * 3),
            )
            for j in range(event_count)
        ]
        # Generate the same sequence even when individual identifiers already exist.
        if username in existing_names or email in existing_emails:
            continue

        user = User(
            username=username,
            email=email,
            hashed_password=hash_password(secrets.token_urlsafe(32)),
            full_name=f"Synthetic Demo Customer {i:02d}",
            created_at=now - timedelta(days=tenure),
            engagement_events=events,
        )
        if profile != "unsubscribed":
            user.subscriptions.append(Subscription(
                plan=plans[plan_index],
                status=SubscriptionStatus.cancelled if cancelled else SubscriptionStatus.active,
                start_date=now - timedelta(days=tenure),
                created_at=now - timedelta(days=tenure),
                monthly_price=prices[plan_index],
                auto_renew=not cancelled,
                cancelled_at=cancelled_at,
                cancellation_reason="Synthetic cancellation" if cancelled else None,
            ))
        db.add(user)
        await db.flush()
        if profile != "unsubscribed" and not cancelled:
            await run_churn_prediction(user.id, db)
        added += 1

    return added


async def main(command: str) -> None:
    if command == "demo" and settings.app_env != "development":
        raise ValueError("Demo data can only be seeded in development.")
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        async with AsyncSessionLocal.begin() as db:
            if command == "demo":
                count = await seed_demo(db, now=datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0))
                message = f"Created {count} synthetic customer accounts."
            else:
                created = await initialize_admin(db)
                message = "Administrator created." if created else "An administrator already exists."
        print(message)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["init-admin", "demo"])
    args = parser.parse_args()
    try:
        asyncio.run(main(args.command))
    except ValueError as error:
        parser.exit(1, f"{error}\n")
