"""
Run once to populate the database with demo data.
Usage:  python seed.py
"""
import asyncio
import random
from datetime import datetime, timedelta

from app.database import AsyncSessionLocal, engine, Base
from app.models import User, Subscription, EngagementEvent, SubscriptionPlan, SubscriptionStatus
from app.security import hash_password

GENRES = ['Action', 'Comedy', 'Drama', 'Thriller', 'Documentary', 'Sci-Fi', 'Horror', 'Romance']
DEVICES = ['desktop', 'mobile', 'tablet', 'tv']
EVENT_TYPES = ['watch', 'search', 'login', 'skip', 'like', 'pause']
CONTENT = [
    'Stranger Things', 'Breaking Bad', 'The Office', 'Interstellar',
    'Inception', 'Dark', 'Squid Game', 'Ozark', 'Peaky Blinders', 'Mindhunter',
]


async def seed():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as db:
        # Admin user
        admin = User(
            email='admin@churnsight.io',
            username='admin',
            hashed_password=hash_password('admin123'),
            full_name='Admin User',
            is_admin=True,
        )
        db.add(admin)

        # Demo users
        plans = list(SubscriptionPlan)
        for i in range(1, 21):
            user = User(
                email=f'user{i}@demo.com',
                username=f'user{i}',
                hashed_password=hash_password('password'),
                full_name=f'Demo User {i}',
            )
            db.add(user)
            await db.flush()

            # Subscription
            plan = random.choice(plans)
            status = random.choice([SubscriptionStatus.active] * 7 + [SubscriptionStatus.cancelled] * 3)
            price_map = {'free': 0, 'basic': 7.99, 'standard': 13.99, 'premium': 19.99}
            sub = Subscription(
                user_id=user.id,
                plan=plan,
                status=status,
                monthly_price=price_map[plan.value],
                start_date=datetime.utcnow() - timedelta(days=random.randint(10, 180)),
                cancelled_at=datetime.utcnow() - timedelta(days=random.randint(1, 10)) if status == SubscriptionStatus.cancelled else None,
            )
            db.add(sub)

            # Engagement events
            num_events = random.randint(0, 40) if status == SubscriptionStatus.active else random.randint(0, 5)
            for _ in range(num_events):
                content = random.choice(CONTENT)
                db.add(EngagementEvent(
                    user_id=user.id,
                    event_type=random.choice(EVENT_TYPES),
                    content_id=content.lower().replace(' ', '-'),
                    content_title=content,
                    content_genre=random.choice(GENRES),
                    duration_seconds=random.randint(300, 5400) if random.random() > 0.3 else None,
                    device_type=random.choice(DEVICES),
                    timestamp=datetime.utcnow() - timedelta(
                        days=random.randint(0, 30),
                        hours=random.randint(0, 23),
                    ),
                ))

        await db.commit()
        print("✅ Seed complete: 1 admin + 20 demo users created.")
        print("   Admin login — username: admin | password: admin123")
        print("   Demo users  — username: user1..user20 | password: password")


if __name__ == '__main__':
    asyncio.run(seed())
