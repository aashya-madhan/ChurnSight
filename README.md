# ChurnSight — Subscription Churn & Streaming App Engagement Analyzer

A full-stack web application to track user engagement on a streaming platform and predict subscription churn risk using rule-based scoring (swappable for ML).

---

## Stack

| Layer    | Technology                        |
|----------|-----------------------------------|
| Frontend | React 18 + Vite + Tailwind CSS    |
| Backend  | Python 3.11 + FastAPI + SQLAlchemy |
| Database | SQLite (dev) / PostgreSQL (prod)  |
| Auth     | JWT (python-jose + passlib/bcrypt)|
| Charts   | Recharts                          |

---

## Features

- **User auth** — register, login, JWT-protected routes
- **Subscription management** — free / basic / standard / premium plans, cancellation history
- **Engagement tracking** — log watch events, searches, skips etc. in bulk or one-by-one
- **Churn prediction** — rule-based scoring per user (probability + risk level: low/medium/high)
- **Personal dashboard** — watch time, unique content, favourite genre, live churn gauge
- **Admin panel** — platform-wide analytics, churn overview, genre bar chart, plan pie chart, all-user prediction table

---

## Quick Start

### 1. Backend

```bash
cd backend
python -m venv venv
venv\Scripts\activate          # Windows
pip install -r requirements.txt

# Copy and edit env (optional — defaults to SQLite)
copy .env.example .env

# Seed demo data
python seed.py

# Start API server
uvicorn app.main:app --reload
```

API docs available at **http://localhost:8000/docs**

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

App available at **http://localhost:5173**

---

## Demo Credentials

| Role  | Username      | Password   |
|-------|---------------|------------|
| Admin | `admin`       | `admin123` |
| User  | `user1`–`user20` | `password` |

---

## Switching to PostgreSQL / MySQL Workbench

Update `DATABASE_URL` in `backend/.env`:

```
# PostgreSQL
DATABASE_URL=postgresql+asyncpg://user:password@localhost:5432/churnsight

# MySQL (requires aiomysql)
DATABASE_URL=mysql+aiomysql://user:password@localhost:3306/churnsight
```

Then run `python seed.py` again.

---

## Project Structure

```
churnsight_proj/
├── backend/
│   ├── app/
│   │   ├── main.py          # FastAPI app, lifespan, CORS
│   │   ├── config.py        # Pydantic settings
│   │   ├── database.py      # Async SQLAlchemy engine
│   │   ├── models.py        # ORM models
│   │   ├── schemas.py       # Pydantic request/response models
│   │   ├── security.py      # JWT auth helpers
│   │   ├── routers/
│   │   │   ├── auth.py
│   │   │   ├── users.py
│   │   │   ├── subscriptions.py
│   │   │   ├── engagement.py
│   │   │   └── analytics.py
│   │   └── services/
│   │       └── churn_predictor.py
│   ├── seed.py
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── App.jsx
    │   ├── main.jsx
    │   ├── context/AuthContext.jsx
    │   ├── services/api.js
    │   ├── components/
    │   │   ├── Layout.jsx
    │   │   ├── StatCard.jsx
    │   │   └── RiskBadge.jsx
    │   └── pages/
    │       ├── Login.jsx
    │       ├── Register.jsx
    │       ├── Dashboard.jsx
    │       ├── Engagement.jsx
    │       ├── Subscription.jsx
    │       ├── ChurnRisk.jsx
    │       └── admin/
    │           ├── AdminAnalytics.jsx
    │           └── AdminUsers.jsx
    ├── index.html
    ├── package.json
    ├── vite.config.js
    └── tailwind.config.js
```
