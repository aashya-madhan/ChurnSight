# ChurnSight

ChurnSight is an explainable, rule-based customer retention analytics platform for a subscription streaming scenario. It combines engagement events with subscription records so a retention team can see which active customers need review and understand which signals prompted the assessment.

![Public ChurnSight homepage with a labelled illustrative retention workspace](docs/images/homepage-desktop.png)

[View the mobile homepage](docs/images/homepage-mobile.png). The preview uses fictional example accounts and contains no customer data.

## Workflows

- **Customer.** Create an account from the public homepage, sign in, and open the overview. Record engagement, choose or cancel a simulated subscription, and review the factors behind an eligible assessment.
- **Administrator.** Sign in to open Retention. Review eligible customer risk, filter the priority queue, refresh assessments, and inspect genre engagement and plan distribution. Use Accounts for the registered-account directory and Cancellation history for historical records.
- **Navigation.** The brand returns to the public homepage, where signed-in users can reopen their workspace. Login and registration offer a back link, and signing out returns to the homepage.

## Architecture

| Layer | Technology and responsibilities |
| --- | --- |
| Frontend | React, Vite, Tailwind CSS, and Recharts for the customer and administrator workspaces |
| API | FastAPI and Pydantic for authentication, subscriptions, engagement, and analytics |
| Persistence | Async SQLAlchemy with SQLite for local development and in-memory SQLite for API tests |
| Authentication | PyJWT bearer tokens and bcrypt password hashing. Administrator endpoints check the account role on the server. |
| Scoring | Python rules in `backend/app/services/churn_predictor.py`. The latest assessment is stored per eligible customer. |

The React app sends `/api` requests through Vite's local proxy. FastAPI validates the request and resolves the user from the bearer token. Protected routes check account state, and administrator routes check the database role. The routers use async SQLAlchemy sessions for subscriptions and events. The scoring service derives features and stores the latest eligible assessment. Analytics endpoints aggregate those records for the workspace.

## Repository structure

| Path | Contents |
| --- | --- |
| `backend/app/routers/` | Authentication, accounts, subscriptions, engagement, and analytics endpoints |
| `backend/app/services/churn_predictor.py` | Eligibility, features, scoring, and recommendations |
| `backend/seed.py` | Administrator initialization and synthetic demo commands |
| `backend/tests/` | In-memory SQLite service and API tests |
| `frontend/src/` | Public pages, authenticated workspaces, client routing, and reusable UI |
| `frontend/tests/` | Retention filter, status, and chart calculation tests |
| `docs/images/` | Sanitized homepage screenshots |

## How assessments work

Only active customer accounts with an active subscription receive actionable assessments. Free subscriptions with active status qualify. Trials, paused subscriptions, cancelled subscriptions, accounts with no subscription, inactive accounts, and administrator accounts are outside the assessment population. A new active plan can restore eligibility while earlier cancellations remain in the history.

Manually weighted rules add points for low event frequency over 30 days, inactivity, low watch time over 30 days, and the free plan. Five or more events in the last seven days subtract points. Missing activity history uses the inactivity rule and is labelled **No previous activity recorded**. Future-dated activity is excluded from scoring. The final score is bounded to 0-100. Low is below 30, medium starts at 30, and high starts at 60. Recommendations suggest actions based on the contributing rules. The weights and thresholds have no training or outcome calibration.

The assessment API retains its original routes and scalar fields. FastAPI serves the current endpoint contracts at `/docs`. Use the additive `assessment_eligible` flag to determine whether a result can be used as a current risk classification. For ineligible requests, the scalar fields serve legacy callers and no new assessment is written. Historical prediction responses may retain older scores and snapshots. Subscription endpoints provide the cancellation dates and reasons.

## Metrics

| Metric | Definition |
| --- | --- |
| Registered customers | All registered customer accounts. Administrators appear in the separate account directory. |
| Active and cancelled subscriptions | Customer subscription record counts by status. One customer can have several historical records. |
| Cancellation share | Cancelled records divided by active plus cancelled records, multiplied by 100. Returns zero for an empty denominator. The legacy API field `churn_rate_percent` carries the same snapshot value. |
| Risk distribution | Distinct eligible customers by current high, medium, low, or unassessed status. An assessment from before the current active subscription was created or updated requires a refresh. |
| Watch time | Sum of watch event durations, in seconds at the API. The genre chart displays fractional minutes or hours. The genre table counts all event types separately. |
| Plan distribution | Counts and percentages of active customer subscription records by plan. |
| Average event duration | Mean of recorded individual event durations. The legacy API field is `avg_session_duration_seconds`. |

## Local setup

Use Python 3.11 and Node.js 20 or newer. The commands below use PowerShell, starting at the repository root.

In the backend terminal:

~~~powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip setuptools
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip install pytest pytest-asyncio
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
~~~

Set `APP_ENV=development` in `backend/.env`. The default `DATABASE_URL=sqlite+aiosqlite:///./churnsight.db` is relative to the backend terminal's working directory. Set a unique `SECRET_KEY` in that file, which Git ignores. The following command generates a value:

~~~powershell
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))"
~~~

Keep `ALGORITHM=HS256` and set `ACCESS_TOKEN_EXPIRE_MINUTES` as needed. A live deployment must set `APP_ENV=production` and supply a unique, strong secret of at least 32 characters. The current CORS settings allow local frontend origins.

### Initialize an administrator

Run this from `backend` after selecting the target `DATABASE_URL`. This command creates the first administrator, refuses to promote an account on an identifier collision, and leaves any existing administrator and password intact. Generate a unique random password in a password manager, with at least 16 characters and at most 72 UTF-8 bytes. The bootstrap rejects obvious repeated patterns and passwords containing the account identifier. The prompt masks input and the environment variable is cleared afterward.

~~~powershell
$env:CHURNSIGHT_ADMIN_USERNAME = Read-Host 'Administrator username'
$env:CHURNSIGHT_ADMIN_EMAIL = Read-Host 'Administrator email'
$churnSightAdminSecret = Read-Host 'Administrator password' -AsSecureString
$env:CHURNSIGHT_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $churnSightAdminSecret).Password
try {
  .\.venv\Scripts\python.exe seed.py init-admin
} finally {
  Remove-Item Env:CHURNSIGHT_ADMIN_PASSWORD
  Remove-Variable churnSightAdminSecret
}
~~~

Start the backend from the same directory:

~~~powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
~~~

The API reference is at [localhost:8000/docs](http://localhost:8000/docs).

In a separate terminal at the repository root:

~~~powershell
Set-Location frontend
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run dev
~~~

Open [localhost:5173](http://localhost:5173). The default API base is `/api` through Vite's local proxy. `VITE_API_BASE_URL` can point directly to an API, for example `http://localhost:8000/api` as in the example file.

### Optional synthetic demo data

Use a dedicated development database. In a backend terminal, run the exact commands below. To inspect the demo as an administrator, run the initialization above with this same `DATABASE_URL`, then start the API from this terminal.

~~~powershell
$env:APP_ENV = 'development'
$env:DATABASE_URL = 'sqlite+aiosqlite:///./churnsight-demo.db'
.\.venv\Scripts\python.exe seed.py demo
~~~

The command inserts up to 50 synthetic customer accounts with `churnsight-demo-*` usernames and reserved `example.com` email addresses. A fixed random seed drives plan, event, and status variation. Dates are relative to the run date so the data can exercise current scoring windows. IDs and password hashes use standard database and password handling. Repeating the command skips any existing identifier without adding subscriptions or events to that account. Each demo account has its own randomly generated, undisclosed password. Register a separate local customer account for customer-facing walkthroughs. These data represent fictional activity and cancellation reasons.

## Tests and production build

Run the backend suite from `backend`. The tests use in-memory SQLite.

~~~powershell
$env:APP_ENV = 'test'
$env:DATABASE_URL = 'sqlite+aiosqlite:///:memory:'
.\.venv\Scripts\python.exe -m pytest -q
~~~

Run all frontend tests and build from `frontend`.

~~~powershell
node --test
npm run build
~~~

## Security considerations

- Keep real settings in local environment files or a deployment secret store. Commit only placeholder examples. With `APP_ENV=production`, startup rejects the known development secrets and values shorter than 32 characters.
- Public registration creates customer accounts. Administrator bootstrap is a separate command that requires local operator access and secure environment input. The synthetic demo command is development-only and creates customer accounts.
- Earlier revisions included shared seed credentials. Before exposing a database initialized by that workflow, have an authorized operator identify the affected accounts, rotate their passwords (or retire unused demo accounts), and verify that the old credentials fail. Use an approved account maintenance procedure that writes bcrypt hashes. If a deployed JWT signing key was exposed or reused, rotate it separately and expect active sessions to end. Bootstrap preserves existing accounts and cannot rotate their passwords.
- The local frontend stores its bearer token in browser storage. A hosted review should cover token handling, CORS, HTTPS, and dependency advisories before production deployment.

## Known limitations

- Risk scores are heuristic review signals. The project has no estimate of predictive accuracy or measured business impact.
- Cancellation share is a snapshot. Period-based churn, cohorts, and retention uplift require additional data.
- Watch and activity events are submitted by users or generated synthetically. The demo has no streaming instrumentation, payment processing, or automated outreach.
- The account and subscription views have a client-side fetch cap. The workspace flags incomplete data when it hits the cap.
- The verified database workflow uses SQLite. Other async database drivers and deployment configuration require separate validation.
