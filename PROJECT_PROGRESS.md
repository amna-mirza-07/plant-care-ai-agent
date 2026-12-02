# Plant Care AI Agent — Project Progress

**Last Updated:** 2026-12-02  
**Project Root:** `C:\Users\User\OneDrive\Desktop\Plant Care Agent`

---

## Completed Sprints (Baseline Working System)

- **Project Initialization & Environment Setup:** React 18 + Vite + Tailwind frontend and Python 3.13 + Flask venv initialized; `backend/.env` configured with `GROQ_API_KEY`, `SECRET_KEY`, and verified `GROQ_MODEL=qwen/qwen3.8-27b`.
- **Sprint 1 — Frontend Dashboard:** Green-and-white SaaS layout (`Sidebar`, `Header`, `Dashboard`, `MyPlants`, `PlantDetails`, `Analytics`, `AIAssistant`, `Settings`) with Recharts, Lucide icons, Framer Motion, and React Hot Toast.
- **Sprint 2 — Backend & SQLite Database:** 5 SQLAlchemy models (`Plant`, `SensorReading`, `AgentMemory`, `CareAction`, `Alert`), demo seeding (`6` plants), CRUD/dashboard/sensor/alert/care-action REST APIs.
- **Sprint 3 — Deterministic Environment Simulator:** Isolated `random.Random` 24-hour simulation, `/api/simulation/*` endpoints, `real` vs `simulated` source tagging, exportable sequences.
- **Sprint 4 — Python AI Agents:** `SimpleReflexAgent`, `ModelBasedReflexAgent` (3h horizon, drying trend, preventive watering), `DecisionEngine`, and fair comparison `evaluation.py` + `/api/agents/*` endpoints.
- **Sprint 5 — Groq LLM Integration:** `GroqService` (`qwen/qwen3.8-27b` verified live), `PlantAIService` with grounded context and deterministic fallback, `/api/ai/*` endpoints.
- **Sprint 6 — Frontend + Backend Integration:** Live Axios API client (`api.js`) and `usePlantCare.jsx` wired across all 6 pages with loading/error/empty states.
- **GitHub Prep:** `README.md` created, `.gitignore` hardened, secret scan clean, local Git repo initialized (`main` branch, `origin` configured, 78 clean files staged; pending user `git config` identity to commit & push).
- **Phase 1 — Everyday English & UI Safety Polish:** Replaced technical/AI/DB jargon across all frontend screens and `PlantAIService` prompts/fallbacks with friendly beginner-focused English; added accessible `ConfirmModal` for delete confirmation (`role="dialog"`, `aria-modal`, Escape-to-close, focus management); improved keyboard/ARIA accessibility on modals, mobile drawer, alerts popover, and form labels.
- **Phase 2, Milestone 1 — Secure Backend Authentication Foundation:** Added `User` and `UserSession` models with safe incremental SQLite migrations (`users`, `user_sessions`, indexes, unique email/session-hash constraints), `auth_service.py` (`werkzeug.security` password hashing, email normalization, enumeration-safe login, session fixation defense, server-side session revocation on logout, `X-CSRF-Token` validation for authenticated state-changing requests, `@login_required`), `/api/auth/*` endpoints (`register`, `login`, `logout`, `me`, `csrf`), HttpOnly/SameSite/Secure session cookie config, and credentialed CORS in `app.py`.
- **Phase 2, Milestone 2 — Personal Gardens & Demo Isolation:** Added `Plant.user_id` (FK → `users.id` CASCADE, indexed) and `Plant.is_demo` (indexed) with safe incremental SQLite migration marking existing demo rows `is_demo=1`; implemented authenticated `/api/garden/plants*` (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) and `/api/garden/dashboard` plus public read-only `GET /api/garden/demo`; enforced strict garden isolation, consistent `404` anti-enumeration on foreign plants, and `DEMO_READ_ONLY` protection across legacy `/api/plants*`, `/api/dashboard`, `/api/sensors/*`, `/api/alerts/*`, `/api/care-actions*`, `/api/simulation/*`, `/api/ai/*`, and `/api/agents/*` while preserving all AI agent decision logic and legacy regression compatibility.
- **Phase 2, Milestone 3 — Onboarding, Growing Profile, Preferences & Watering API:** Added `POST /api/garden/onboarding` (`empty` vs. independent `starter` copies with duplicate/repeat prevention `409`), `PUT /api/auth/growing-profile` (validated `growing_region`, `space_type` including `farm`, `sunlight_level`, `available_space`, `experience_level`, `preferred_categories`, `care_time` with safe defaults and strict field allowlist), `PATCH /api/auth/preferences` (`temp_unit`, `reminders_enabled`, `notifications_enabled`, `reminder_frequency`, `language` with strict field allowlist), and `POST /api/garden/plants/<id>/water` (ownership-enforced manual watering with `CareAction` + `SensorReading` persistence, alert resolution, and rapid duplicate/saturation checks), plus incremental `users` SQLite column migrations.
- **Phase 2, Milestone 4 — Frontend Integration:** Updated `api.js` (`withCredentials: true`, in-memory `X-CSRF-Token` interceptor, `401` session-expiry handler, auth/garden/onboarding/profile/preferences/watering API calls) and `usePlantCare.jsx` (session restoration via `/api/auth/me`, strict separation of personal `/api/garden/*` state vs. read-only `/api/garden/demo` state); added `AuthPage` (`/login`, `/register`), `OnboardingPage` (`/onboarding`), `ExampleGarden` (`/example`, `/example/plants/:plantId` with read-only `PlantCard`), `<RequireAuth>` route protection, updated `Dashboard` (personalized greeting + empty state), `Settings` (backed by `/api/auth/growing-profile` and `/api/auth/preferences`, zero `localStorage` usage), `Sidebar`, and `Header`.
- **Realistic Software-Based Manual Monitoring:** Replaced physical-sensor assumptions with realistic manual plant tracking across backend and frontend:
  - Added `PlantPhoto` (`plant_photos`), `PlantActivity` (`plant_activities`), and 10 incremental `Plant` columns (`photo_url`, `environment`, `pot_or_area`, `soil_type`, `soil_condition`, `sunlight_exposure`, `temperature_known`, `plant_condition`, `care_notes`, `last_soil_check_at`) via safe SQLite `ALTER TABLE` migrations plus real photographs for all 6 Example Garden plants under `frontend/public/images/plants/`.
  - Added validated, owner-isolated photo uploads/serving/deletion (`photo_service.py`, 5 MB limit, MIME + magic-byte checks, UUID filenames, `X-Content-Type-Options: nosniff`, `vision_analyzed=False`), time-based soil-check cadence & provenance-separated guidance (`monitoring_service.py` distinguishing `user_reported`, `ai_estimates`, `general_guidance`, `visual_observations`), and new endpoints under `/api/garden/plants/<id>/{check-in,activities,monitoring,photos}` and `/api/garden/monitoring`.
  - Updated `MyPlants`, `PlantDetails`, `Dashboard`, `PlantOverview`, `PlantCard`, `ExampleGarden`, `usePlantCare.jsx`, `api.js`, and `plant_ai_service.py` so users can add/edit full plant setup details, record rich watering logs, log soil/plant check-ins, upload photo timelines, see upcoming/overdue soil checks, and never treat unknown temperature or unanalyzed photos as measured/inspected data.
- **Complete Botanical UI/UX Redesign & Page Separation:** Established a cohesive botanical design system (`Fraunces` display + `Plus Jakarta Sans` UI body, forest green `#163828`, ivory `#FAF7F0`, sage `#EEF3EC`, earth `#EFE8DC`, blush `#FDF5F4`/`#9B4F49`) and separated all major features onto dedicated pages:
  - **Sidebar & Router (`Sidebar.jsx`, `App.jsx`):** Organized into `YOUR GARDEN` (`Garden Home` `/`, `My Garden` `/plants`, `Care Reminders` `/reminders`, `Garden History` `/history`, `Garden Insights` `/analytics`), `DISCOVER` (`Explore Plants` `/explore`, `Plant Helper` `/assistant`), and `ACCOUNT` (`Growing Setup` `/growing-setup`, `Settings` `/settings`, `Sign Out`).
  - **Explore Plants (`ExplorePlants.jsx`, `exploreCatalog.js`):** Read-only discovery library across `Indoor`, `Outdoor`, `Flowers`, `Vegetables`, `Fruits`, `Herbs`, and `Succulents` with 12 real botanical photographs in `frontend/public/images/plants/`, filters, detailed plant guides, and `Add to My Garden`.
  - **Focused Personal Pages:** Short overview-only `Dashboard.jsx` (greeting, hero, stats, care summary, max-3 recent activity preview with View All → `/history`), personal `MyPlants.jsx` (`My Garden`), streamlined `PlantDetails.jsx` (5-metric overview, prominent Next Care Action, modal-backed Care Actions, concise non-repetitive recommendations, photo history, activity timeline, collapsible Plant Information), dedicated `CareReminders.jsx`, chronological `GardenHistory.jsx`, and trend-focused `Analytics.jsx`.

---

## Current Verification Status

- **Backend Automated Tests (`backend\venv\Scripts\python.exe -m unittest discover -s backend/tests -v`):**
  - `test_api.py` (Sprint 2): **10/10 PASS**
  - `test_simulator.py` (Sprint 3): **6/6 PASS**
  - `test_agents.py` (Sprint 4): **9/9 PASS**
  - `test_groq_service.py` (Sprint 5): **7/7 PASS**
  - `test_plant_ai_service.py` (Sprint 5): **6/6 PASS**
  - `test_auth.py` (Phase 2 Milestone 1 + session/CSRF flow): **14/14 PASS**
  - `test_garden_isolation.py` (Phase 2 Milestone 2): **8/8 PASS**
  - `test_onboarding_profile_water.py` (Phase 2 Milestone 3): **8/8 PASS**
  - `test_manual_monitoring.py` (Realistic Manual Monitoring): **6/6 PASS**
  - **Total:** **74 / 74 PASS** (`20.658s`)
- **Frontend Build (`npm.cmd --prefix frontend run build`):** **PASS** (`2433` modules, `10.66s`)
- **Frontend Storage Audit:** Zero `localStorage` / `sessionStorage` usage in `frontend/src/`.

---

## Upcoming Upgrade Phases

- [x] **Phase 1:** Everyday English UI & AI tone overhaul, delete confirmation modal, accessible dialogs
- [x] **Phase 2:** User registration/login, session restoration & CSRF handling, strict personal vs. read-only Example Garden isolation, onboarding (`empty` / `starter`), growing profile & account preferences, personal watering API, and frontend auth/onboarding/Example Garden/Settings integration *(live browser click-through pending outside sandbox)*
- [ ] **Phase 3:** Discover Plants catalog (7 categories + harvesting guides), Dream Garden wishlist + move-to-garden, personalized growing profile & *"Can I Grow This Plant?"* evaluator
- [ ] **Phase 4:** Personalized care routines (`/api/routines/*`), daily *"Today's care checklist"*, **"Tips for Your Plants"** personalized dashboard advice (`growth_stage`, species, care history, `PlantObservation`, regional season via `personalized_tips_service.py` with `confirmed_reading`/`estimate`/`general_guide` provenance labels & strict `user_id` ownership), backend-persisted reminder settings
- [ ] **Phase 5:** Plant photo upload/serving (`Pillow`, `backend/uploads/`), honest `vision` vs `symptom_guided` health checkup, plant-specific AI memory (`ChatMessage` + existing `PlantObservation` entries scoped by `(user_id, plant_id)` without fabricated readings or disease claims, plus `/api/ai/history` retrieval)
- [ ] **Phase 6:** Interactive 3D Garden (`@react-three/fiber@^8`, `@react-three/drei@^9`) with 2D WebGL fallback and Motion/Lottie polish

---

## Future Expansion (Post-Phase 6)

- **Farm-Scale Growth Path (Home Gardeners → Farms):** Keep Phases 1–6 focused on everyday home gardeners with no arbitrary plant cap, while structuring `PlantCatalog`, `CareRoutine`, `PlantObservation`, and `personalized_tips_service.py` so additive `fields`, `plots`, and `crop_batches` tables can be layered on later for farm-scale users without breaking personal gardens.
