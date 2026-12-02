# Plant Care AI Agent

A full-stack smart indoor plant monitoring and AI decision-support application built with **React + Vite + Tailwind CSS** on the frontend and **Python + Flask + SQLite** on the backend. It combines a deterministic 24-hour plant environment simulator, two rule- and model-based Python AI agents (**Simple Reflex** and **Model-Based Reflex**) with fair side-by-side benchmarking, and **Groq LLM** natural-language explanations backed by deterministic fallbacks.

---

## Problem Statement & Objectives

Indoor plant care often suffers from reactive watering (waiting until foliage wilts) or overwatering without visibility into moisture decay rates. This project models indoor plant zones as observable environments and demonstrates:

1. **Full-Stack Persistence:** Store plants, time-series sensor readings, care actions, alerts, and agent memory in SQLite via Flask-SQLAlchemy.
2. **Reproducible Simulation:** Simulate hourly evaporation, rainfall probability, temperature, and light levels with isolated random seeds for repeatable experiments.
3. **Autonomous Python Agents:** Compare a stateless **Simple Reflex Agent** against a stateful **Model-Based Reflex Agent** (tracking drying rates and predicting future moisture deficits) on identical environmental sequences.
4. **Grounded LLM Explanations:** Use the **Groq API** (`qwen/qwen3.8-27b`) to explain plant health and agent decisions strictly from stored database telemetry—without allowing the LLM to override Python agents or mutate database state—with automatic deterministic fallback if the provider is unavailable.

---

## Main Features & AI Capabilities

- **Interactive SaaS Dashboard:** Real-time plant health KPIs, featured plant telemetry switcher, Recharts moisture trend charts (`24H`, `7D`, `ALL`), open alerts bell with one-click resolution, recent care activity feed, and live insights.
- **Plant Collection Management:** Browse, search, filter by status (`Healthy`, `Needs Water`, `Attention`), register new plants, water plants, and delete plants with SQLite persistence.
- **Plant Details & AI Diagnostics:** Inspect individual plant telemetry, sensor history, stored agent decisions, and generate on-demand Groq AI plant analyses or agent decision explanations.
- **Deterministic Environment Simulator:** 24-hour hourly simulation (`60%` default initial moisture, `3–8%` hourly loss, `20%` rain probability adding `+20%`, manual watering adding `+25%`, clamped `[0, 100]`) with source tagging (`real` vs `simulated`) and exportable sequences.
- **Simple Reflex vs. Model-Based Reflex Agents:**
  - *Simple Reflex:* Condition-action rules on current moisture vs. `[target_moisture_min, target_moisture_max]`.
  - *Model-Based Reflex:* Tracks moisture history, drying loss rate, rainfall/watering events, and predicts moisture over a configurable horizon (default `3h`) to trigger preventive watering before moisture drops below target.
  - *Fair Comparison Evaluator:* Replays identical exported environmental sequences independently for both agents and scores watering actions, hours below target, preventive actions, and final moisture.
- **Grounded AI Chat Assistant:** Context-aware chat supporting greenhouse-wide or plant-specific queries, conversation history, input size validation, and deterministic fallback responses.

---

## Technology Stack

- **Frontend:** React 18, Vite 6, Tailwind CSS 3, React Router 6, Axios, Recharts, Lucide React, Framer Motion, React Hot Toast
- **Backend:** Python 3.13, Flask 3.1, Flask-CORS, Flask-SQLAlchemy, SQLite, python-dotenv, Groq Python SDK (`groq`), NumPy, Pandas, Requests, Gunicorn
- **Testing:** Python `unittest` + Flask `test_client` (with mocked Groq responses for zero-credit CI/local testing)

---

## Project Architecture

```text
React (Vite SPA) ──Axios (/api/*)──▶ Flask REST API (routes/)
                                          │
          ┌───────────────────────────────┼───────────────────────────────┐
          ▼                               ▼                               ▼
   services/ & database/           simulator/                      agent/
   - Plant & Dashboard CRUD        - EnvironmentConfig             - SimpleReflexAgent
   - GroqService (LLM wrapper)     - PlantEnvironment (RNG)        - ModelBasedReflexAgent
   - PlantAIService (grounded)     - SimulationEngine              - DecisionEngine
          │                        - SimulationService             - Fair Comparison & Memory
          └───────────────────────────────┴───────────────────────────────┘
                                          ▼
                            SQLite (plants, sensor_readings,
                          care_actions, alerts, agent_memory)
```

---

## Directory Structure

```text
Plant Care Agent/
├── .gitignore
├── README.md
├── backend/
│   ├── .env.example
│   ├── .gitignore
│   ├── app.py
│   ├── config.py
│   ├── requirements.txt
│   ├── agent/
│   │   ├── __init__.py
│   │   ├── agent_memory.py
│   │   ├── decision_engine.py
│   │   ├── evaluation.py
│   │   ├── model_based_agent.py
│   │   └── simple_reflex_agent.py
│   ├── database/
│   │   ├── __init__.py
│   │   ├── db.py
│   │   └── seed.py
│   ├── models/
│   │   ├── __init__.py
│   │   ├── agent_memory.py
│   │   ├── alert.py
│   │   ├── care_action.py
│   │   ├── plant.py
│   │   └── sensor_reading.py
│   ├── routes/
│   │   ├── __init__.py
│   │   ├── agents.py
│   │   ├── ai.py
│   │   ├── alerts.py
│   │   ├── care_actions.py
│   │   ├── dashboard.py
│   │   ├── health.py
│   │   ├── plants.py
│   │   ├── sensors.py
│   │   └── simulation.py
│   ├── services/
│   │   ├── __init__.py
│   │   ├── dashboard_service.py
│   │   ├── groq_service.py
│   │   ├── plant_ai_service.py
│   │   ├── plant_service.py
│   │   └── validation.py
│   ├── simulator/
│   │   ├── __init__.py
│   │   ├── environment.py
│   │   ├── simulation_engine.py
│   │   └── simulation_service.py
│   ├── tests/
│   │   ├── test_agents.py
│   │   ├── test_api.py
│   │   ├── test_groq_service.py
│   │   ├── test_plant_ai_service.py
│   │   └── test_simulator.py
│   └── uploads/
│       └── .gitkeep
└── frontend/
    ├── .env.example
    ├── .gitignore
    ├── index.html
    ├── package.json
    ├── package-lock.json
    ├── postcss.config.js
    ├── tailwind.config.js
    ├── vite.config.js
    ├── public/images/
    └── src/
        ├── App.jsx
        ├── index.css
        ├── main.jsx
        ├── components/
        │   ├── AIRecommendation.jsx
        │   ├── ActivityFeed.jsx
        │   ├── Header.jsx
        │   ├── MoistureChart.jsx
        │   ├── PlantCard.jsx
        │   ├── PlantOverview.jsx
        │   ├── Sidebar.jsx
        │   ├── SmartInsights.jsx
        │   └── StatCard.jsx
        ├── data/
        │   └── mockData.js
        ├── hooks/
        │   └── usePlantCare.jsx
        ├── layouts/
        │   └── MainLayout.jsx
        ├── pages/
        │   ├── AIAssistant.jsx
        │   ├── Analytics.jsx
        │   ├── Dashboard.jsx
        │   ├── MyPlants.jsx
        │   ├── PlantDetails.jsx
        │   └── Settings.jsx
        └── services/
            └── api.js
```

---

## Installation & Execution

### 1. Environment Variables

Copy the example templates and fill in local credentials (**never commit `.env` files**):

- **`backend/.env`** (from `backend/.env.example`):
  ```env
  GROQ_API_KEY=your_groq_api_key_here
  GROQ_MODEL=qwen/qwen3.8-27b
  FLASK_ENV=development
  SECRET_KEY=your_secret_key_here
  DATABASE_URL=sqlite:///plant_care.db
  PORT=5000
  ```
- **`frontend/.env`** (from `frontend/.env.example`):
  ```env
  VITE_API_BASE_URL=http://localhost:5000/api
  ```

### 2. Backend Setup & Startup

```powershell
# From project root
python -m venv backend/venv
backend\venv\Scripts\activate.bat
pip install -r backend\requirements.txt

# Start Flask API (initializes SQLite and seeds 6 demo plants if empty)
backend\venv\Scripts\python.exe backend\app.py
```

Backend runs at `http://localhost:5000`.

### 3. Frontend Setup & Startup

```powershell
cd frontend
npm install
npm run dev
```

Frontend runs at `http://localhost:5173`.

To build for production:

```powershell
cd frontend
npm run build
```

---

## API Endpoints

### Health & Dashboard
- `GET /api/health` — Backend and database connectivity check
- `GET /api/dashboard` — Aggregated counts, average moisture, active alerts, recent care activities, and plant summaries

### Plants, Sensors, Alerts & Care Actions
- `GET /api/plants` — List plants (supports `?status=` and `?search=`)
- `GET /api/plants/<id>` — Retrieve single plant
- `POST /api/plants` — Create plant (`moisture` validated `0–100`)
- `PUT /api/plants/<id>` — Update plant
- `DELETE /api/plants/<id>` — Delete plant (cascades related records)
- `GET /api/sensors/<plant_id>` — Retrieve sensor readings (`?limit=`)
- `POST /api/sensors/<plant_id>` — Record a new sensor reading
- `GET /api/alerts` — List alerts (`?resolved=true|false`, `?plant_id=`)
- `PATCH /api/alerts/<id>/resolve` — Resolve an alert
- `GET /api/care-actions` — List care action history
- `POST /api/care-actions` — Log a care action (watering updates moisture and resolves low-moisture alerts)

### Environment Simulator
- `POST /api/simulation/start` — Initialize an interactive hourly simulation session
- `POST /api/simulation/step` — Advance one simulated hour (supports `water_plant_ids`)
- `POST /api/simulation/run` — Execute a complete simulation run (default 24 hours, seed `1`)
- `GET /api/simulation/status` — Inspect current simulation state (`?include_sequence=true`)
- `GET /api/simulation/history/<plant_id>` — Retrieve persisted simulated sensor readings
- `POST /api/simulation/reset` — Reset active simulation session without deleting historical DB records

### Python Agents & Fair Comparison
- `POST /api/agents/simple-reflex/analyze/<plant_id>` — Run Simple Reflex Agent evaluation
- `POST /api/agents/model-based/analyze/<plant_id>` — Run Model-Based Reflex Agent evaluation
- `POST /api/agents/compare` — Replay identical environmental sequences for both agents and return comparative metrics
- `GET /api/agents/decisions/<plant_id>` — Retrieve stored agent decisions
- `GET /api/agents/memory/<plant_id>` — Retrieve stored `AgentMemory` records
- `GET /api/agents/evaluation/<evaluation_id>` — Retrieve stored comparison evaluation results

### Groq AI & Explanations
- `GET /api/ai/health` — Report AI configuration status without exposing secrets
- `POST /api/ai/chat` — Context-aware plant care chat with conversation history and fallback
- `POST /api/ai/plants/<plant_id>/analyze` — Grounded plant health analysis
- `POST /api/ai/plants/<plant_id>/explain-decision` — Explain stored Simple Reflex / Model-Based decisions

---

## Production Deployment (Supabase + Render + Vercel)

This project keeps SQLite + local photo storage for local development and uses **Supabase** (PostgreSQL + private Storage), **Render** (Flask + Gunicorn), and **Vercel** (React + Vite) in production while preserving Flask authentication, CSRF protection, and per-user data isolation.

### 1. Creating the Supabase PostgreSQL Connection

1. Open your Supabase project dashboard and click **Connect** (or go to **Project Settings -> Database**).
2. Choose **Session pooler** (recommended for Render IPv4 compatibility and persistent Flask connections on port `5432`, e.g., `postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`).
3. Leave `DATABASE_URL=sqlite:///plant_care.db` in your local `backend/.env` so local SQLite development remains unchanged.
4. Set the Supabase Session Pooler connection string as `DATABASE_URL` in Render. The backend automatically normalizes `postgres://` to `postgresql://`, ensures `sslmode=require` on Supabase hosts, enables SQLAlchemy `pool_pre_ping=True` and `pool_recycle=300`, and runs `init_db()` (`db.create_all()` plus safe incremental schema/index migrations) without ever resetting or deleting existing data.

### 2. Creating a Private Supabase Storage Bucket

1. In the Supabase dashboard, open **Storage -> New bucket**.
2. Name the bucket (for example, `plant-photos`) and keep **Public bucket** **OFF** (private bucket).
3. Copy your **Project URL** (`SUPABASE_URL`) and **Secret API key** (`sb_secret_...`, or legacy `service_role` key) from **Project Settings -> API Keys** (`SUPABASE_SERVICE_ROLE_KEY` — the backend also accepts `SUPABASE_SECRET_KEY` as an alias).
   > Keep this secret key exclusively on the Flask/Render backend. Never use `sb_publishable_...` keys on the backend and never place secret keys in `frontend/` or `VITE_*` variables.
4. Uploaded user photos are stored under user- and plant-scoped private paths (`users/<user_id>/plants/<plant_id>/<uuid>.<ext>`), and Flask generates short-lived signed URLs (`create_signed_url`) only after verifying the user's Flask session and photo ownership. Static demo images (`/images/plants/...`) continue working unchanged.

### 3. Configuring Render Environment Variables (Flask Backend)

- **Root Directory:** `.` (repository root)
- **Build Command:**
  ```bash
  pip install -r backend/requirements.txt
  ```
- **Start Command:**
  ```bash
  gunicorn --chdir backend --workers 1 --threads 4 --bind 0.0.0.0:$PORT app:app
  ```
- **Health Check Path:** `/api/health`

Set these environment variables in Render:

| Variable | Recommended Value / Example | Notes |
| --- | --- | --- |
| `FLASK_ENV` | `production` | Enables `ProxyFix`, strict `CORS_ORIGINS`, and production checks |
| `SECRET_KEY` | `<64-char random hex>` | Required for stable Flask session signing across restarts |
| `DATABASE_URL` | `postgresql://postgres.<ref>:<pw>@aws-0-<region>.pooler.supabase.com:5432/postgres` | Supabase Session Pooler connection string |
| `PHOTO_STORAGE` | `supabase` | Uses private Supabase Storage instead of local ephemeral disk |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` | Backend-only Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | `<your sb_secret_... key>` | Backend-only Supabase Secret API key (`sb_secret_...`, or legacy `service_role`; `SUPABASE_SECRET_KEY` also supported) |
| `SUPABASE_STORAGE_BUCKET` | `plant-photos` | Name of your private Supabase Storage bucket |
| `SUPABASE_SIGNED_URL_TTL_SECONDS` | `3600` | Optional signed URL lifetime in seconds (default `3600`) |
| `CORS_ORIGINS` | `https://your-app.vercel.app` | Exact allowed frontend origin(s), comma-separated (never `*`) |
| `SESSION_COOKIE_SECURE` | `true` | Requires HTTPS for session cookies |
| `SESSION_COOKIE_SAMESITE` | `Lax` | Works cleanly with Vercel's `/api` rewrite proxy (`None` only if calling Render directly without proxy) |
| `DEMO_READ_ONLY` | `true` | Keeps shared demo plants read-only |
| `GROQ_API_KEY` | `<your Groq key>` | Optional; enables AI responses in Plant Helper |

> Authentication remains handled by Flask (`User`, password hashing, `UserSession`, `HttpOnly` cookie, and `X-CSRF-Token`). Do not enable or migrate to Supabase Auth.

### 4. Deploying the Frontend on Vercel

1. Before deploying, edit `frontend/vercel.json` and replace `https://your-render-service.onrender.com` in the `/api/:path*` rewrite rule with your live Render backend URL. API routing runs before the SPA fallback rewrite (`/((?!api/).*)` -> `/index.html`).
2. Deploy with these Vercel project settings:
   - **Framework Preset:** `Vite`
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Set Vercel environment variable:
   - `VITE_API_BASE_URL` = `/api` (routes browser requests through the Vercel origin to keep Flask session cookies first-party and CSRF protection intact).

---

## Testing Instructions

Run the complete automated backend test suite (38 tests covering API CRUD, SQLite persistence, simulator reproducibility, both Python agents, fair comparison, mocked Groq error handling, and grounded AI service):

```powershell
backend\venv\Scripts\python.exe -m unittest discover -s backend/tests -v
```

Verify the frontend production bundle:

```powershell
cd frontend
npm run build
```

---

## Future Improvements

- Hardware IoT sensor ingestion (MQTT/ESP32 bridge pushing real moisture/light readings to `POST /api/sensors/<plant_id>`).
- Automated scheduled simulation ticks or background monitoring workers.
- User authentication and multi-greenhouse workspace isolation.
- End-to-end automated browser tests (Playwright/Cypress) in CI.
