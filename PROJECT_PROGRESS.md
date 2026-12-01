# Plant Care AI Agent — Project Progress

**Last Updated:** 2026-12-01  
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

---

## Current Verification Status

- **Backend Automated Tests (`backend\venv\Scripts\python.exe -m unittest discover -s backend/tests -v`):**
  - `test_api.py` (Sprint 2): **10/10 PASS**
  - `test_simulator.py` (Sprint 3): **6/6 PASS**
  - `test_agents.py` (Sprint 4): **9/9 PASS**
  - `test_groq_service.py` (Sprint 5): **7/7 PASS**
  - `test_plant_ai_service.py` (Sprint 5): **6/6 PASS**
  - **Total:** **38 / 38 PASS** (`2.897s`)
- **Frontend Build (`npm.cmd run build`):** **PASS** (`2431` modules, `7.78s`)

---

## Upcoming Upgrade Phases

- [x] **Phase 1:** Everyday English UI & AI tone overhaul, delete confirmation modal, accessible dialogs
- [ ] **Phase 2:** User registration/login (`SECRET_KEY` expiring tokens), strict demo vs. personal garden isolation + legacy route security guard, first-time onboarding choice
- [ ] **Phase 3:** Discover Plants catalog (7 categories + harvesting guides), Dream Garden wishlist + move-to-garden, personalized growing profile & *"Can I Grow This Plant?"* evaluator
- [ ] **Phase 4:** Personalized care routines (`/api/routines/*`), daily *"Today's Tasks"* checklist, backend-persisted reminder settings
- [ ] **Phase 5:** Plant photo upload/serving (`Pillow`, `backend/uploads/`), honest `vision` vs `symptom_guided` health checkup, persistent `ChatMessage` history
- [ ] **Phase 6:** Interactive 3D Garden (`@react-three/fiber@^8`, `@react-three/drei@^9`) with 2D WebGL fallback and Motion/Lottie polish
