# ChurnSight — Phase 1 Frontend Handoff

This document defines the exact response shapes the frontend should consume after Phase 1 backend changes.
Fields marked **NEW** were added in Phase 1. Fields marked **EXISTING** were already present.

---

## 1. POST /api/analytics/churn/predict/me
## 1a. POST /api/analytics/churn/predict/{user_id}  _(admin only)_

Both endpoints return a `ChurnPredictionOut` object.

### Response: ChurnPredictionOut

```json
{
  "user_id": 42,
  "churn_probability": 0.75,
  "risk_level": "high",
  "predicted_at": "2025-01-15T10:30:00",

  "scoring_method": "heuristic_rule_based",
  "assessed_at": "2025-01-15T10:30:00",
  "is_cancelled": false,
  "has_subscription": true,
  "risk_factors": [
    {
      "factor": "low_engagement_30d",
      "contribution": 0.4,
      "description": "No engagement events in the last 30 days."
    },
    {
      "factor": "inactivity_recency",
      "contribution": 0.35,
      "description": "Last active 45 days ago (> 30 days)."
    }
  ],
  "retention_recommendations": [
    "Send a re-engagement email or push notification with personalised content suggestions.",
    "Highlight new or trending content in the user's preferred genres to drive sessions."
  ]
}
```

### Field reference

| Field | Status | Type | Notes |
|---|---|---|---|
| `user_id` | EXISTING | `int` | |
| `churn_probability` | EXISTING | `float` | 0.0–1.0; heuristic score, not a statistical probability |
| `risk_level` | EXISTING | `string` | `"low"` / `"medium"` / `"high"` |
| `predicted_at` | EXISTING | `datetime` | ISO 8601 timestamp |
| `scoring_method` | **NEW** | `string \| null` | `"heuristic_rule_based"` or null for legacy records |
| `assessed_at` | **NEW** | `datetime \| null` | Assessment timestamp (same as predicted_at for new records) |
| `is_cancelled` | **NEW** | `boolean \| null` | True if the user's subscription was cancelled |
| `has_subscription` | **NEW** | `boolean \| null` | False if no subscription record exists |
| `risk_factors` | **NEW** | `array \| null` | List of `{factor, contribution, description}` dicts |
| `retention_recommendations` | **NEW** | `array \| null` | List of plain-text recommendation strings |

**Legacy compatibility:** `churn_probability`, `risk_level`, and `predicted_at` are always populated and will never be null.

**Nullable new fields:** `scoring_method`, `assessed_at`, `is_cancelled`, `has_subscription`, `risk_factors`, and `retention_recommendations` are null for records created before Phase 1.

---

## 2. GET /api/analytics/churn/overview  _(admin only)_

### Response: ChurnOverviewStats

```json
{
  "total_users": 500,
  "active_subscriptions": 320,
  "cancelled_subscriptions": 80,
  "churn_rate_percent": 20.0,
  "cancellation_share_percent": 20.0,
  "high_risk_users": 45,
  "medium_risk_users": 110,
  "low_risk_users": 165,
  "unassessed_users": 12
}
```

### Field reference

| Field | Status | Type | Notes |
|---|---|---|---|
| `total_users` | EXISTING | `int` | All registered users |
| `active_subscriptions` | EXISTING | `int` | Count of active subscription records |
| `cancelled_subscriptions` | EXISTING | `int` | Count of cancelled subscription records |
| `churn_rate_percent` | EXISTING | `float` | **Legacy name.** Same calculation as `cancellation_share_percent`. Do not remove. |
| `cancellation_share_percent` | **NEW** | `float` | `cancelled / (active + cancelled) * 100`. This is a cancellation share, not a period-based churn rate. |
| `high_risk_users` | EXISTING | `int` | Active-subscription users with risk_level == "high" |
| `medium_risk_users` | EXISTING | `int` | Active-subscription users with risk_level == "medium" |
| `low_risk_users` | EXISTING | `int` | Active-subscription users with risk_level == "low" |
| `unassessed_users` | **NEW** | `int` | Active-subscription users with no ChurnPrediction record yet |

**Important:** `high_risk_users`, `medium_risk_users`, and `low_risk_users` now count **active-subscription users only**. Cancelled customers are excluded from actionable risk counts.

---

## 3. GET /api/analytics/genres  _(admin only)_

### Response: List[GenreEngagement]

```json
[
  {
    "genre": "Drama",
    "total_watch_time_seconds": 72000,
    "event_count": 150
  },
  {
    "genre": "Comedy",
    "total_watch_time_seconds": 54000,
    "event_count": 200
  }
]
```

### Field reference

| Field | Status | Type | Notes |
|---|---|---|---|
| `genre` | EXISTING | `string` | |
| `total_watch_time_seconds` | EXISTING | `int` | **Phase 1 fix:** now sums duration only for `event_type == "watch"` events. Previously summed all event types. |
| `event_count` | EXISTING | `int` | Count of all event types for this genre (unchanged) |

---

## 4. GET /api/analytics/engagement/me  _(authenticated user)_

### Response: EngagementSummary

```json
{
  "user_id": 42,
  "total_watch_time_seconds": 36000,
  "total_events": 85,
  "unique_content_count": 22,
  "favorite_genre": "Thriller",
  "most_used_device": "mobile",
  "avg_session_duration_seconds": 423.5,
  "last_active": "2025-01-14T18:22:00"
}
```

### Field reference

| Field | Status | Type | Notes |
|---|---|---|---|
| `user_id` | EXISTING | `int` | |
| `total_watch_time_seconds` | EXISTING | `int` | |
| `total_events` | EXISTING | `int` | |
| `unique_content_count` | EXISTING | `int` | |
| `favorite_genre` | EXISTING | `string \| null` | |
| `most_used_device` | EXISTING | `string \| null` | |
| `avg_session_duration_seconds` | EXISTING | `float` | ⚠️ See note below |
| `last_active` | EXISTING | `datetime \| null` | |

**Note on `avg_session_duration_seconds`:** This field measures the **mean `duration_seconds` of individual engagement events**, not the duration of a browsing session. Sessions are not modelled in the current schema. If the frontend displays this as "avg session duration", consider labelling it "avg event duration" for accuracy.

---

## 5. Fields the frontend must not break on (legacy compatibility)

These fields exist in every response and must remain supported regardless of null-safety changes:

- `churn_probability` — always a float 0.0–1.0
- `risk_level` — always `"low"`, `"medium"`, or `"high"`
- `predicted_at` — always an ISO datetime string
- `churn_rate_percent` — always a float (same value as `cancellation_share_percent`)

---

## 6. Fields that may be null for some users

The following fields are present in the response schema but will be `null` for users whose prediction was computed before Phase 1 (i.e., records without an enriched `features_snapshot`):

- `scoring_method`
- `assessed_at`
- `is_cancelled`
- `has_subscription`
- `risk_factors`
- `retention_recommendations`
- `unassessed_users` (in overview: will be 0 if all active users have been assessed)

**Frontend guidance:** guard all new fields with null checks before rendering.
