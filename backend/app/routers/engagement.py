from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.database import get_db
from app.models import User, EngagementEvent
from app.schemas import EngagementEventCreate, EngagementEventOut
from app.security import get_current_active_user

router = APIRouter(prefix="/api/engagement", tags=["engagement"])


@router.post("/", response_model=EngagementEventOut, status_code=201)
async def log_event(
    event: EngagementEventCreate,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    db_event = EngagementEvent(
        user_id=current_user.id,
        event_type=event.event_type,
        content_id=event.content_id,
        content_title=event.content_title,
        content_genre=event.content_genre,
        duration_seconds=event.duration_seconds,
        device_type=event.device_type,
        session_id=event.session_id,
        timestamp=event.timestamp or datetime.utcnow(),
    )
    db.add(db_event)
    await db.flush()
    await db.refresh(db_event)
    return db_event


@router.post("/batch", response_model=List[EngagementEventOut], status_code=201)
async def log_events_batch(
    events: List[EngagementEventCreate],
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    db_events = [
        EngagementEvent(
            user_id=current_user.id,
            event_type=e.event_type,
            content_id=e.content_id,
            content_title=e.content_title,
            content_genre=e.content_genre,
            duration_seconds=e.duration_seconds,
            device_type=e.device_type,
            session_id=e.session_id,
            timestamp=e.timestamp or datetime.utcnow(),
        )
        for e in events
    ]
    db.add_all(db_events)
    await db.flush()
    for ev in db_events:
        await db.refresh(ev)
    return db_events


@router.get("/me", response_model=List[EngagementEventOut])
async def my_events(
    skip: int = 0,
    limit: int = 100,
    event_type: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db),
):
    query = (
        select(EngagementEvent)
        .where(EngagementEvent.user_id == current_user.id)
        .order_by(EngagementEvent.timestamp.desc())
        .offset(skip)
        .limit(limit)
    )
    if event_type:
        query = query.where(EngagementEvent.event_type == event_type)
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/user/{user_id}", response_model=List[EngagementEventOut])
async def user_events(
    user_id: int,
    skip: int = 0,
    limit: int = 200,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    # Users can only see their own events unless admin
    if not current_user.is_admin and current_user.id != user_id:
        from fastapi import HTTPException
        raise HTTPException(status_code=403, detail="Not allowed")

    result = await db.execute(
        select(EngagementEvent)
        .where(EngagementEvent.user_id == user_id)
        .order_by(EngagementEvent.timestamp.desc())
        .offset(skip)
        .limit(limit)
    )
    return result.scalars().all()
