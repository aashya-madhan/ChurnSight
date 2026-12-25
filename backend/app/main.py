from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database import engine, Base
from app.routers import auth, users, subscriptions, engagement, analytics


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Create all tables on startup (use Alembic migrations in production)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    await engine.dispose()


app = FastAPI(
    title="ChurnSight API",
    description="Subscription Churn & Streaming App Engagement Analyzer",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS is intentionally restricted to local development origins.
# For production deployments, configure allowed origins via an environment variable
# and replace the list below (e.g. read from settings.allowed_origins).
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(subscriptions.router)
app.include_router(engagement.router)
app.include_router(analytics.router)


@app.get("/", tags=["root"])
async def root():
    return {"message": "ChurnSight API is running", "docs": "/docs"}


@app.get("/health", tags=["root"])
async def health():
    return {"status": "ok"}
