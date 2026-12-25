from datetime import datetime
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.database import get_db
from app.models import User, Subscription, SubscriptionStatus
from app.schemas import SubscriptionCreate, SubscriptionUpdate, SubscriptionOut
from app.security import get_current_active_user, get_admin_user

router = APIRouter(prefix="/api/subscriptions", tags=["subscriptions"])


def mark_cancelled(sub: Subscription) -> None:
    sub.status = SubscriptionStatus.cancelled
    sub.cancelled_at = sub.cancelled_at or datetime.utcnow()
    sub.auto_renew = False


@router.post("/", response_model=SubscriptionOut, status_code=status.HTTP_201_CREATED)
async def create_subscription(
    data: SubscriptionCreate,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    # Cancel any existing active subscription first
    result = await db.execute(
        select(Subscription).where(
            Subscription.user_id == current_user.id,
            Subscription.status.in_([SubscriptionStatus.active, SubscriptionStatus.trial]),
        )
    )
    for existing in result.scalars():
        mark_cancelled(existing)

    status_val = SubscriptionStatus.trial if data.trial_end_date else SubscriptionStatus.active
    subscription = Subscription(
        user_id=current_user.id,
        plan=data.plan,
        status=status_val,
        monthly_price=data.monthly_price,
        auto_renew=data.auto_renew,
        trial_end_date=data.trial_end_date,
    )
    db.add(subscription)
    await db.flush()
    await db.refresh(subscription)
    return subscription


@router.get("/me", response_model=List[SubscriptionOut])
async def my_subscriptions(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Subscription).where(Subscription.user_id == current_user.id)
    )
    return result.scalars().all()


@router.put("/{sub_id}", response_model=SubscriptionOut)
async def update_subscription(
    sub_id: int,
    update_data: SubscriptionUpdate,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Subscription).where(
            Subscription.id == sub_id,
            Subscription.user_id == current_user.id,
        )
    )
    sub = result.scalar_one_or_none()
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found")

    for field, value in update_data.model_dump(exclude_none=True).items():
        setattr(sub, field, value)

    if sub.status == SubscriptionStatus.cancelled:
        mark_cancelled(sub)

    await db.flush()
    await db.refresh(sub)
    return sub


@router.delete("/{sub_id}/cancel", response_model=SubscriptionOut)
async def cancel_subscription(
    sub_id: int,
    reason: str = "",
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Subscription).where(
            Subscription.id == sub_id,
            Subscription.user_id == current_user.id,
        )
    )
    sub = result.scalar_one_or_none()
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found")

    mark_cancelled(sub)
    if reason:
        sub.cancellation_reason = reason
    await db.flush()
    await db.refresh(sub)
    return sub


@router.get("/", response_model=List[SubscriptionOut])
async def list_all_subscriptions(
    skip: int = 0,
    limit: int = 100,
    status_filter: str = None,
    _admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    query = select(Subscription).order_by(Subscription.id).offset(skip).limit(limit)
    if status_filter:
        query = query.where(Subscription.status == status_filter)
    result = await db.execute(query)
    return result.scalars().all()
