# ChurnSight — Phase 1 Backend Improvement Report

---

## 1. Verified Issues Identified

| # | Issue | File | Detail |
|---|---|---|---|
| 1 | Predictable JWT secret default | `app/config.py:5` | `secret_key = "dev-secret-key-change-in-production"` with no production enforcement |
| 2 | No APP_ENV field | `app/config.py` | No way to distinguish dev from production at runtime |
| 3 | CORS had no explanatory comment | `app/main.py:22` | Restriction to localhost was correct but undocumented for future maintainers |
| 4 | Future-dated events not excluded | `app/services/churn_predictor.py:35-55` | `timestamp >= cutoff` queries had no upper bound (`<= now`), so future-dated events could inflate 30-day/7-day counts |
| 5 | No-subscription case not handled | `app/services/churn_predictor.py:28` | `plan_score` initialized to 0 (free tier), which penalized users with no subscription record as if they were free-plan users |
| 6 | No explainable risk factors | `app/services/churn_predictor.py:60-85` | `predict_churn_probability()` returned only a float; no breakdown of contributing factors |
| 7 | No retention recommendations | `app/services/churn_predictor.py` | No function to translate risk factors into actionable recommendations |
| 8 | Pydantic schema missing new fields | `app/schemas.py:84-90` | `ChurnPredictionOut` had only four fields; API could not expose scoring metadata |
| 9 | Churn rate mislabelled | `app/routers/analytics.py:72` | `churn_rate_percent` calculated `cancelled / (active + cancelled)`, which is a cancellation share, not a period-based churn rate |
| 10 | Risk counts included cancelled users | `app/routers/analytics.py:74-77` | `high_risk_users` etc. counted all ChurnPrediction records, including cancelled subscriptions |
| 11 | No `unassessed_users` field | `app/routers/analytics.py` | Active users with no prediction could not be distinguished from low-risk users |
| 12 | Genre watch-time summed all events | `app/routers/analytics.py:107` | `func.sum(duration_seconds)` had no `event_type == "watch"` filter |
| 13 | `avg_session_duration_seconds` undocumented semantics | `app/routers/analytics.py:60` | The field measures per-event duration, not session duration; no comment explained this |
| 14 | 500 on nonexistent user prediction | `app/routers/analytics.py:81-83` | `predict_user_churn()` did not check user existence before calling `run_churn_prediction()` |
| 15 | Raw exceptions exposed to clients | `app/routers/analytics.py` | Unhandled exceptions from `run_churn_prediction()` could leak internal stack traces |

---

## 2. Files Modified

| File | Change type |
|---|---|
| `backend/app/config.py` | Modified |
| `backend/.env.example` | Modified |
| `backend/app/main.py` | Modified (comment only) |
| `backend/app/security.py` | Modified (comment only) |
| `backend/app/schemas.py` | Modified |
| `backend/app/services/churn_predictor.py` | Modified |
| `backend/app/routers/analytics.py` | Modified |
| `backend/tests/__init__.py` | Created |
| `backend/tests/conftest.py` | Created |
| `backend/tests/test_churn_phase1.py` | Created |
| `backend/FRONTEND_HANDOFF.md` | Created |
| `backend/PHASE1_REPORT.md` | Created (this file) |

---

## 3. Changes Implemented and Benefits

### Task 1 — Secure configuration
- Added `app_env: str = "development"` to `Settings`. In production mode, the app raises `RuntimeError` at import time if `SECRET_KEY` is an insecure default or shorter than 32 characters.
- Updated `.env.example` with `APP_ENV=development`, improved comments, and a key-generation command.
- Added a CORS comment in `main.py` explaining that production origins must be configured explicitly.
- Confirmed `get_admin_user` and `get_current_active_user` in `security.py` correctly gate access; added clarifying comments.

**Benefit:** A developer deploying to production cannot accidentally start the app with the default secret key.

### Task 2 — Explainable churn risk scoring
- `compute_user_features()` now clamps all date windows with `timestamp <= now` to exclude future-dated events. Users with no subscription get `days_subscribed=0, is_cancelled=0, plan_score=1` (basic default) instead of falsely being treated as free-tier.
- New function `predict_churn_score(features) -> (float, list[dict])` returns both the score and a list of risk factor dicts (`factor`, `contribution`, `description`). Weights are identical to the original logic.
- `predict_churn_probability()` is kept as a backward-compatible wrapper.
- New function `get_retention_recommendations(features, risk_factors) -> list[str]` maps risk factors to 2–4 practical recommendations.
- `run_churn_prediction()` now returns a `ChurnPredictionOut` Pydantic model (not the ORM object) with all new fields populated. The DB schema is unchanged; enriched data is stored in `features_snapshot` JSON.

**Benefit:** The API surface is honest about what the score means, provides actionable detail, and handles edge cases without crashing.

### Task 3 — Correct analytics definitions
- Added `cancellation_share_percent` to `ChurnOverviewStats` and `churn_overview()`. Both fields carry the same calculated value; the legacy name is preserved.
- Risk counts (`high_risk_users`, `medium_risk_users`, `low_risk_users`) now join against active subscriptions, excluding cancelled customers.
- Added `unassessed_users` count: active-subscription users with no `ChurnPrediction` record.
- Genre endpoint now filters `duration_seconds` sum to `event_type == "watch"` only; `event_count` still counts all events.
- Added a comment explaining that `avg_session_duration_seconds` measures per-event duration, not session duration.
- All division operations guarded against zero denominators.

**Benefit:** Metrics reflect their actual meaning; the UI can now surface unassessed users separately from assessed low-risk users.

### Task 4 — API reliability
- `predict_user_churn()` checks for user existence and raises `HTTPException(404)` before calling `run_churn_prediction()`.
- Both prediction endpoints wrap `run_churn_prediction()` in `try/except` and return `HTTPException(500, "Prediction failed")` on unexpected errors.
- Added a comment confirming the upsert logic prevents duplicate `ChurnPrediction` rows (unique constraint on `user_id`).

**Benefit:** Nonexistent user requests return a clear 404; internal errors do not leak stack traces to clients.

---

## 4. Updated API Response Contracts

### POST /api/analytics/churn/predict/me  |  POST /api/analytics/churn/predict/{user_id}

```
user_id                    int
churn_probability          float          0.0–1.0
risk_level                 string         "low" | "medium" | "high"
predicted_at               datetime       ISO 8601
scoring_method             string | null  NEW — "heuristic_rule_based"
assessed_at                datetime | null NEW
is_cancelled               bool | null    NEW
has_subscription           bool | null    NEW
risk_factors               list | null    NEW — [{factor, contribution, description}]
retention_recommendations  list | null    NEW — [string]
```

### GET /api/analytics/churn/overview

```
total_users                int
active_subscriptions       int
cancelled_subscriptions    int
churn_rate_percent         float          EXISTING — legacy name
cancellation_share_percent float          NEW — same calculation, correct name
high_risk_users            int            Now counts active-subscription users only
medium_risk_users          int            Now counts active-subscription users only
low_risk_users             int            Now counts active-subscription users only
unassessed_users           int            NEW
```

### GET /api/analytics/genres

```
genre                      string
total_watch_time_seconds   int            Now: watch events only
event_count                int            All event types (unchanged)
```

### GET /api/analytics/engagement/me  |  GET /api/analytics/engagement/{user_id}

```
user_id                    int
total_watch_time_seconds   int
total_events               int
unique_content_count       int
favorite_genre             string | null
most_used_device           string | null
avg_session_duration_seconds float        Per-event mean, not session duration
last_active                datetime | null
```

---

## 5. Test Commands and Results

```
cd c:\Users\LENOVO\Downloads\ChurnSight\backend
python -m pytest tests/test_churn_phase1.py -v
```

| Test | Result |
|---|---|
| test_high_engagement_active_customer | PASSED |
| test_inactive_customer_low_engagement | PASSED |
| test_cancelled_customer | PASSED |
| test_customer_no_subscription | PASSED |
| test_customer_no_engagement | PASSED |
| test_score_boundaries | PASSED |
| test_risk_factor_contributions | PASSED |
| test_zero_denominator_analytics | PASSED |
| test_no_duplicate_predictions | PASSED |
| test_unauthorized_admin_access | PASSED |
| test_cross_user_analytics | PASSED |
| test_nonexistent_user_prediction | PASSED |

**Result: 12 passed, 0 failed.**

---

## 6. Environment Configuration Changes

`.env.example` additions:

```
APP_ENV=development
```

New documentation:
- `APP_ENV`: set to `"production"` on live deployments; the application refuses to start with an insecure or short `SECRET_KEY` in that mode.
- Key generation command: `python -c "import secrets; print(secrets.token_hex(32))"`
- Minimum `SECRET_KEY` length in production: 32 characters.

---

## 7. Database Migration Requirements

**None.** The `ChurnPrediction` table schema is unchanged. No new columns were added.

New Phase 1 fields (`risk_factors`, `recommendations`, `scoring_method`, `assessed_at`, `has_subscription`, `is_cancelled`) are stored in the existing `features_snapshot` TEXT (JSON) column and deserialized at read time. Legacy prediction records with no enriched snapshot will return `null` for these fields in API responses.

If you later want to query risk factors from SQL directly (e.g. for dashboards), a migration adding dedicated columns would be appropriate — but it is not required for Phase 1 functionality.

---

## 8. Remaining Blockers and Limitations

1. **Heuristic scoring, not ML.** The scoring model is a manually weighted rule set. Weights have not been calibrated against historical churn outcomes. For a data-analyst portfolio, this should be disclosed clearly; the API field `scoring_method: "heuristic_rule_based"` does this.
2. **No period-based churn rate.** The API exposes `cancellation_share_percent` (a snapshot ratio). A true monthly/quarterly churn rate requires a cohort table or time-series subscription events, neither of which exists in the current schema.
3. **SQLite in development.** The `features_snapshot` JSON column uses plain TEXT; JSON function support varies across databases. For PostgreSQL, consider a `JSONB` column if you need to filter or aggregate on snapshot fields.
4. **pytest-asyncio loop-scope warning.** pytest-asyncio 1.5.0 emits a deprecation warning about the unset `asyncio_default_fixture_loop_scope`. This does not affect test correctness; set `asyncio_default_fixture_loop_scope = function` in `pytest.ini` to silence it.
5. **Starlette version pinned.** Starlette was downgraded to 0.37.2 to match FastAPI 0.111.0. Other packages on this machine (nicegui, streamlit) require a newer Starlette version. This is a system-level conflict; a virtual environment is strongly recommended for the ChurnSight project.

---

## 9. Frontend Handoff Summary

See `FRONTEND_HANDOFF.md` for full endpoint documentation including example JSON for every modified endpoint, field-by-field status (NEW/EXISTING), and null-safety guidance.

Key points for Cursor:
- All existing fields remain present and non-null — no breaking changes.
- New fields on `ChurnPredictionOut` are nullable; guard with null checks.
- `churn_rate_percent` and `cancellation_share_percent` carry the same value; `churn_rate_percent` is the legacy name.
- `avg_session_duration_seconds` measures per-event duration, not a browsing session. Consider relabelling in the UI.
- `high/medium/low_risk_users` now count active-subscription users only; a new `unassessed_users` count is available.

---

## 10. Five Technical Concepts for Interviews

### 1. Churn analytics: heuristic scoring vs ML
A heuristic scoring model assigns manually chosen weights to observable signals (recency, frequency, plan type). It is interpretable and requires no training data, but its weights are not calibrated against real churn outcomes. An ML model (logistic regression, XGBoost) learns weights from labelled historical data, can capture non-linear interactions, and produces calibrated probabilities. For a portfolio without labelled churn data, the heuristic approach is honest when explicitly named `scoring_method: "heuristic_rule_based"`.

### 2. JWT security: secret strength and env-based configuration
JWT tokens are signed with a secret key using HMAC-SHA256 (HS256). A short or guessable key allows an attacker to forge tokens and impersonate any user. The minimum safe key length is 256 bits (32 bytes hex-encoded = 64 characters). Secrets must never appear in source code or version control — they belong in environment variables or a secrets manager. Runtime enforcement (raising at startup if the secret is weak) prevents misconfiguration from silently reaching production.

### 3. SQL correctness: cancellation share vs churn rate
`cancelled / (active + cancelled)` is a **stock ratio** — it measures the fraction of all subscriptions that have been cancelled at some point in time. A **flow-based churn rate** measures `customers lost in period N / customers at start of period N`. They answer different questions: the stock ratio describes your overall historical cancellation burden; the flow rate describes how fast you are losing customers right now. Using the wrong metric for the wrong decision leads to incorrect retention strategy.

### 4. API design: backward compatibility and 404 vs 500
Adding new optional fields (never removing or renaming) is a backward-compatible change — existing clients ignore unknown fields. Removing or renaming a field breaks existing clients. A `404` tells the client "that resource does not exist; your request is well-formed but cannot be fulfilled." A `500` tells the client "something went wrong on our end; retry later." Returning a 500 for a nonexistent user leaks the information that an unexpected code path was hit; a 404 is semantically correct and reveals nothing about internals.

### 5. Python async patterns: FastAPI with SQLAlchemy async
FastAPI routes are async functions powered by an `asyncio` event loop. SQLAlchemy's async extension (`create_async_engine`, `AsyncSession`) allows await-able queries without blocking the event loop. Each request receives its own `AsyncSession` via a `get_db` dependency that yields and then closes the session. For tests, the production `get_db` dependency is overridden with one that opens sessions against an in-memory SQLite database — this is FastAPI's dependency injection system used for test isolation without touching production data.
