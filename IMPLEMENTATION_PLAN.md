# Plant Care AI Agent — Revised Implementation Plan

**Project Root:** `C:\Users\User\OneDrive\Desktop\Plant Care Agent`  
**Status:** Phase 1 Complete — Ready for Phase 2 Approval (Home-Gardener MVP + Farm-Scale Expansion Design)  
**Goal:** Upgrade the existing Sprints 1–6 Plant Care AI Agent into a friendly, secure, multi-user personal gardening & plant discovery app while preserving all existing agents, simulator, Groq integration, demo plants, and automated tests.

---

## 1. Confirmed Product & Experience Decisions

1. **Public Example Garden (Visitors):**
   - Keep the 6 seeded demo plants (`is_demo=True`, `user_id=None`) and their sample data.
   - Visitors can explore example plants, charts, 3D preview, Discover Plants, and sample AI tips without signing up.
   - Clearly label demo screens/cards as **Example Garden** / **Example Plant**.
   - Demo visitors cannot edit, overwrite, water-persist, or delete shared demo plants.
2. **Personal Gardens (Registered Users):**
   - Each registered user owns a private garden (`Plant.user_id == current_user.id`, `is_demo=False`) with no arbitrary plant cap.
   - Users can add, edit, and delete their own plants, upload photos, name plants, and manage personal care routines.
   - Strict isolation: personal plants, photos, routines, wishlist items, and chats never appear in another user's account.
3. **First-Time Onboarding Experience:**
   - New users are welcomed in plain English with two choices:
     - **Start with an empty garden and add my own plants**
     - **Add a few example plants to my garden** (clones personal, editable copies owned by that user without touching shared demo plants)
4. **Discover Plants & Detailed Botanical Profiles:**
   - Dedicated **Discover Plants** section for exploring plants the user does not own yet.
   - Categories: **Indoor plants**, **Outdoor plants**, **Flowering plants**, **Vegetables**, **Fruits**, **Herbs**, **Low-maintenance plants**.
   - Curated `PlantCatalog` profiles with verified growing conditions, sunlight, watering, soil, climate suitability, difficulty, growing season, expected growth time, produce/yield type (`ornamental`, `flowers`, `fruits`, `vegetables`, `herbs`), and **harvesting instructions** wherever applicable.
5. **Want to Grow / My Dream Garden (Wishlist):**
   - Users can save catalog plants into a personal **Dream Garden** wishlist (`wishlist_items`) kept completely separate from owned plants (`plants`).
   - Users can move any saved plant into **My Garden** (*"Start Growing This Plant"*) when they begin growing it.
6. **Personalized Plant Recommendations & "Can I Grow This Plant?":**
   - User growing profile stores: **location / growing region**, **space type** (`indoor`, `balcony`, `rooftop`, `outdoor`), **available sunlight**, **local climate & season**, **preferred categories**, and **available care time**.
   - Grounded deterministic scoring matches user environment against curated `PlantCatalog` facts (AI never invents growing requirements).
   - **"Can I Grow This Plant?"** evaluates any plant for the user's setup with a friendly verdict, pros, watch-outs, and practical tips.
7. **Simple Everyday English (Non-Negotiable UI Language Rule):**
   - Avoid technical, AI, and database jargon on every user-facing screen:
     - *"Moisture Level"* → *"How wet is the soil?"*
     - *"AI Recommendations"* → *"Tips for your plant"*
     - *"Plant Diagnostics"* → *"What's wrong with my plant?"*
     - *"Irrigation Schedule"* → *"Watering reminders"*
     - *"Critical Alert"* → *"Your plant needs attention"*
     - *"Analytics"* → *"Your garden's progress"*
8. **Photo Analysis Honesty:**
   - Clearly distinguish real vision-model image analysis (`analysis_type="vision"`) from symptom-guided text advice (`analysis_type="symptom_guided"`).
   - Because the live Groq model catalog (`qwen/qwen3.8-27b`, `openai/gpt-oss-120b`, etc.) currently has **no vision model**, uploaded photos are stored in the plant journal and paired with honest symptom-guided advice unless a compatible vision provider key is configured—never pretending an unanalyzed photo was visually inspected.
9. **Personalized Plant Care Tips & "Tips for Your Plants":**
   - Generate actionable care tips strictly from the authenticated user's real owned plants via `personalized_tips_service.py` (`GET /api/garden/tips` & `GET /api/garden/plants/<id>/tips`), factoring in species (`catalog_slug` / `PlantCatalog`), `growth_stage` (`seedling`, `young`, `mature`, `flowering`, `fruiting`), growing conditions (location, sunlight, temperature, plus soil context from `PlantCatalog.soil_type`, `care_notes`, and `PlantObservation`), care history (`CareAction`, `CareRoutine`), user observations (`PlantObservation`), and regional season (`user.growing_region` + current date).
   - Cover watering, sunlight, soil, pruning, feeding, growth progress, and seasonal care, highlighted on the dashboard **"Tips for Your Plants"** card (per-plant advice, plants needing attention, upcoming care suggestions, and regional seasonal guidance).
   - **Honest Provenance Labels & Grounding:** Every tip and AI response explicitly tags its evidence tier—`confirmed_reading` (real `SensorReading`, `CareAction` log, or `PlantObservation`), `estimate` (projected trend or missing-sensor baseline), or `general_guide` (verified `PlantCatalog` species guidance)—never inventing sensor numbers or claiming disease without evidence, and relying on verified `PlantCatalog` rules rather than hallucinated requirements.
   - **Plant-Specific AI Memory:** `ChatMessage` and plant checkup prompts retrieve only the target owned plant's saved profile, prior care activities, and `PlantObservation` entries scoped strictly by `(user_id, plant_id)` so conversations stay bound to the right plant and never mix between users.
10. **Home Gardeners Now, Farm-Scale Ready Later (Future Expansion):**
   - **Phases 1–6 Focus (Home Gardeners):** Designed around everyday home setups (`indoor`, `balcony`, `rooftop`, `outdoor`) with plain-English language and no arbitrary plant cap per user.
   - **Future Farm-Scale Expansion (Post-Phase 6):** The data model and services are intentionally structured to accommodate future farm-scale growers via additive tables—**Fields** (`fields`), **Plots / Zones** (`plots` inside a field), and **Crop Batches** (`crop_batches` linking `PlantCatalog`, `plot_id`, plant count/area, planting date, `growth_stage`, and harvest tracking)—without rewriting `users`, `plant_catalog`, `care_routines`, `plant_observations`, or `personalized_tips_service.py`.
   - **Current Design Guardrails:** Avoid single-pot-only assumptions or hard-coded plant limits; keep `PlantCatalog` species data (`yield_type`, `harvest_info`, `growing_season`, `expected_growth_time`, `climate_suitability`) and `CareRoutine` / `PlantObservation` / tip services modular so optional `field_id` / `plot_id` / `crop_batch_id` scopes can be attached later.

---

## 2. Security, Data Isolation & Database Strategy

### A. Endpoint Access & Legacy Route Hardening

| Route Group | Unauthenticated Visitor | Authenticated User | Legacy Test Compatibility |
| :--- | :--- | :--- | :--- |
| `/api/auth/register`, `/api/auth/login` | Allowed | Allowed | Returns signed expiring token |
| `/api/auth/me`, `/api/auth/preferences`, `/api/auth/growing-profile` | `401 Unauthorized` | Scoped to `current_user.id` | N/A |
| `/api/garden/demo` | Allowed (read-only `is_demo=True`) | Allowed (read-only `is_demo=True`) | Safe public preview |
| `/api/garden/plants*`, `/api/garden/dashboard`, `/api/garden/onboarding` | `401 Unauthorized` | Scoped strictly to `user_id == current_user.id`; `403` on demo plants | Isolated multi-user CRUD |
| `/api/discover*` | Allowed (public curated `PlantCatalog`) | Allowed + personalized fit scores | Safe read-only catalog |
| `/api/wishlist*` | `401 Unauthorized` | Scoped strictly to `user_id == current_user.id` | Move-to-garden clones into owned `Plant` |
| `/api/routines*`, `/api/plants/<id>/routines` | `401 Unauthorized` | Scoped strictly to `user_id == current_user.id` (`403` on demo/foreign plants) | Personal care reminders |
| `/api/garden/tips*`, `/api/garden/plants/<id>/observations*` | `401 Unauthorized` | Queries strictly `Plant.user_id == current_user.id` (`403`/`404` otherwise); demo uses `/api/garden/demo` general tips only | Personal plant tips & observations never leak to demo/other users |
| `/api/plants/<id>/photos*`, `/api/plants/<id>/photo-checkup`, `/api/uploads/<filename>` | `GET` allowed only for `is_demo=True` photos; `POST`/`DELETE` & `photo-checkup` `401` | Owner-only (`plant.user_id == current_user.id`); `GET /api/uploads/<filename>` also allows read-only `is_demo=True` photos; `403`/`404` otherwise | Path traversal & MIME protection |
| `/api/ai/history*` (or `/api/garden/plants/<id>/chat`) | `401 Unauthorized` | Scoped strictly to `(user_id == current_user.id, plant_id)` | Persistent per-plant chat memory |
| **Legacy `/api/plants*`, `/api/dashboard`, `/api/sensors/*`, `/api/alerts/*`, `/api/care-actions*`, `/api/simulation/*`** | Read-only for `Plant.user_id.is_(None)` (never exposes `user_id != None` plants); in non-`TESTING` mode, unauthenticated mutations on `is_demo=True` plants return `401`/`403` | Scoped strictly to `Plant.user_id == current_user.id` (`403` on mutating `is_demo=True` when authenticated) | **All 38 Sprint 2–5 tests (`TESTING=True`) continue passing unchanged**; frontend demo uses `/api/garden/demo` |
| **Legacy `/api/ai/*`, `/api/agents/*`** | Allowed only for `user_id IS NULL` (`is_demo=True`) plants (or general demo chat with no `plant_id`); `401` if targeting any non-demo plant (no user-plant existence leak) | Allowed only if `plant.user_id == current_user.id` (with `(user_id, plant_id)` memory scoping) or read-only `is_demo=True` | Preserves read-only AI & agent checks without cross-user memory leakage |

### B. Token Expiration & Secret Protection
- **Tokens:** Signed HS256 JWT (or `itsdangerous.URLSafeTimedSerializer`) signed with `SECRET_KEY` from `backend/.env`, carrying `sub` (`user_id`), `iat`, and `exp` (`TOKEN_TTL_SECONDS = 86400`, 24h expiry). Expired or tampered tokens return `401`.
- **Passwords:** Hashed with `werkzeug.security.generate_password_hash` and verified via `check_password_hash`.
- **Secrets:** `GROQ_API_KEY`, `SECRET_KEY`, and any optional vision key remain exclusively in `backend/.env` and are never returned in responses or logs.

### C. Safe SQLite Migrations & Idempotent Seeding
- `db.create_all()` creates all new tables (`users`, `plant_catalog`, `wishlist_items`, `plant_photos`, `care_routines`, `plant_observations`, `chat_messages`) without touching existing tables.
- `_ensure_sqlite_columns()` inspects `PRAGMA table_info(plants)` (and `users` when needed across Phases 2–4) and runs safe `ALTER TABLE` statements to add `user_id`, `is_demo`, `photo_url`, `catalog_slug`, `growth_stage`, and `care_notes` without deleting rows, marking existing `user_id IS NULL` demo rows as `is_demo=1`.
- `seed_demo_data()` checks `Plant.query.filter_by(is_demo=True).first()` so creating personal user plants first never skips or duplicates the 6 shared demo plants.
- `seed_plant_catalog()` inserts curated `PlantCatalog` rows keyed by unique `slug` without overwriting existing user data.

---

## 3. Database Schema Additions

1. **`users`:** `id`, `name`, `email` (unique, indexed), `password_hash`, `onboarding_completed`, `temp_unit`, `reminders_enabled`, `growing_region`, `space_type`, `sunlight_level`, `preferred_categories` (JSON), `care_time`, `created_at`.
2. **`plants` (extended):** existing fields + `user_id` (nullable FK → `users.id` CASCADE, indexed), `is_demo` (bool, default `False`, indexed), `photo_url` (nullable string), `catalog_slug` (nullable string), `growth_stage` (`seedling` | `young` | `mature` | `flowering` | `fruiting`, default `mature`), `care_notes` (nullable text for user-described growing conditions and routines).
3. **`plant_catalog`:** `id`, `slug` (unique, indexed), `common_name`, `scientific_name`, `primary_category` (`indoor`, `outdoor`, `flowering`, `vegetables`, `fruits`, `herbs`, `low_maintenance`), `categories` (JSON), `short_summary`, `growing_conditions`, `sunlight_requirement`, `sunlight_hours_min`, `sunlight_hours_max`, `watering_guide`, `watering_frequency_days`, `target_moisture_min`, `target_moisture_max`, `soil_type`, `climate_suitability` (JSON), `temp_min_c`, `temp_max_c`, `space_suitability` (JSON), `care_difficulty`, `care_time_level`, `growing_season`, `expected_growth_time`, `yield_type`, `harvest_info`, `pet_friendly`, `created_at`.
4. **`wishlist_items`:** `id`, `user_id` (FK CASCADE), `catalog_plant_id` (FK → `plant_catalog.id` CASCADE), `personal_note`, `created_at` (unique `(user_id, catalog_plant_id)`).
5. **`plant_photos`:** `id`, `plant_id` (FK CASCADE), `user_id` (FK CASCADE), `filename`, `mime_type`, `caption`, `analysis_type` (`"vision"` | `"symptom_guided"` | `"none"`), `assessment_json`, `created_at`.
6. **`care_routines`:** `id`, `plant_id` (FK CASCADE), `user_id` (FK CASCADE), `routine_type`, `title`, `frequency_days`, `next_due_at`, `last_completed_at`, `is_active`, `created_at`.
7. **`plant_observations`:** `id`, `plant_id` (FK CASCADE, indexed), `user_id` (FK CASCADE, indexed), `observation_type` (`growth` | `soil` | `leaves` | `pests` | `watering` | `pruning` | `feeding` | `general`), `note`, `growth_stage_at_time`, `source` (`user_observation` | `sensor_reading` — mapped to the `confirmed_reading` tip provenance tier), `created_at`.
8. **`chat_messages`:** `id`, `user_id` (FK CASCADE, indexed), `plant_id` (nullable FK CASCADE, indexed), `role`, `content`, `recommendations_json`, `evidence_sources_json`, `mode`, `created_at` — always queried with `user_id == current_user.id` and `plant_id` filtering for strict per-plant AI memory.
9. **Future Farm-Scale Expansion Tables (Post-Phase 6, Additive Only):**
   - `fields` (`id`, `user_id` FK, `name`, `location_region`, `area_sqm`, `soil_type`, `notes`), `plots` (`id`, `field_id` FK, `user_id` FK, `name`, `sunlight_level`, `irrigation_type`, `area_sqm`), and `crop_batches` (`id`, `plot_id` FK, `user_id` FK, `catalog_slug`, `batch_code`, `plant_count`, `planted_at`, `growth_stage`, `expected_harvest_at`, `status`). Existing `plants`, `care_routines`, and `plant_observations` can optionally reference `plot_id` / `crop_batch_id` via nullable FKs without disrupting home-gardener data.

---

## 4. API Endpoints Summary

- **Auth (`/api/auth`):** `POST /register`, `POST /login`, `GET /me`, `PATCH /preferences`, `PUT /growing-profile`
- **Garden (`/api/garden`):** `GET /demo` (read-only sample plants + general `PlantCatalog` tips), `GET /dashboard`, `POST /onboarding`, `GET/POST /plants`, `GET/PUT/DELETE /plants/<id>` (accepts `catalog_slug`, `growth_stage`, `care_notes`), `POST /plants/<id>/water`
- **Discover & Recommendations (`/api/discover`):**
  - `GET /api/discover` (filters: `category`, `search`, `space`, `difficulty`, `yield_type`)
  - `GET /api/discover/<slug>` (full profile + harvest info)
  - `GET /api/discover/recommendations` (grounded personalized matches for current user's profile or query params)
  - `POST /api/discover/<slug>/can-i-grow` ("Can I Grow This Plant?" suitability check grounded in `PlantCatalog`)
- **Dream Garden Wishlist (`/api/wishlist`):**
  - `GET /api/wishlist`, `POST /api/wishlist`, `DELETE /api/wishlist/<item_id>`, `POST /api/wishlist/<item_id>/move-to-garden`
- **Personalized Tips & Plant Memory (`/api/garden/tips`):**
  - `GET /api/garden/tips`: Returns daily **"Tips for Your Plants"** digest for `current_user.id` only — per-plant advice (watering, sunlight, soil, pruning, feeding, growth, seasonal), plants needing attention, upcoming care suggestions, and seasonal advice for `user.growing_region`, with explicit `confirmed_reading` / `estimate` / `general_guide` provenance labels (`401` if unauthenticated).
  - `GET /api/garden/plants/<id>/tips`: Detailed personalized care advice for one owned plant (`plant.user_id == current_user.id`) grounded in `PlantCatalog`, `growth_stage`, `SensorReading`, `CareAction`, `CareRoutine`, and `PlantObservation`.
  - `GET` / `POST /api/garden/plants/<id>/observations`: Record or read plant-specific growth/care observations (`PlantObservation`) tied to `(current_user.id, plant_id)` for AI memory and tip generation.
- **Photos, Checkup & Chat Memory:** `POST /api/plants/<id>/photos`, `GET /api/uploads/<filename>`, `DELETE /api/plants/<id>/photos/<photo_id>`, `POST /api/plants/<id>/photo-checkup`, `GET/DELETE /api/ai/history` (scoped by `(current_user.id, plant_id)`)
- **Care Routines (`/api/routines`):** `GET /api/routines`, `POST /api/plants/<id>/routines`, `POST /api/routines/<id>/complete`, `PATCH /api/routines/<id>/snooze`
- **Preserved Existing Endpoints:** `/api/health`, `/api/plants*`, `/api/sensors/*`, `/api/dashboard`, `/api/alerts*`, `/api/care-actions*`, `/api/simulation/*`, `/api/agents/*`, `/api/ai/*` (with `user_id` leakage guard on unauthenticated requests and `(user_id, plant_id)` memory isolation when authenticated).

---

## 5. Frontend Page Structure (Everyday English)

- **My Garden (`/`):** Friendly greeting, plain-English care cards, *"Today's care checklist"*, **"Tips for Your Plants"** section (personalized advice for your owned plants, plants needing attention, upcoming care suggestions, and regional seasonal tips with clear *"Measured"* / *"Estimated"* / *"General guide"* badges), **Example Garden** banner when browsing as guest, 3D preview widget, and recent garden activity.
- **My Plants (`/plants`):** User's owned plants (or read-only Example Garden), growth stage & photo thumbnails, plain-English status badges, accessible *"Add a plant"* modal, and confirmation before deleting.
- **Discover Plants (`/discover` & `/discover/:slug`):** Category tabs (Indoor, Outdoor, Flowering, Vegetables, Fruits, Herbs, Low-maintenance), **"Recommended for your space"**, detailed plant cards with growing/harvesting info, **"Save to Dream Garden"**, and **"Can I Grow This Plant?"** checker.
- **Dream Garden (`/wishlist`):** Saved plants the user wants to grow later, notes, suitability badge, and one-click **"Start growing this plant"** to move into My Garden.
- **3D Garden (`/garden`):** Interactive React Three Fiber (`@react-three/fiber@^8`) + Drei (`@react-three/drei@^9`) scene with click-to-inspect plants and WebGL 2D fallback.
- **Plant Checkup (`/plant-details`, `/plants/:plantId`):** Photo gallery & uploader, **"What's wrong with my plant?"** honest checkup (vision vs. symptom-guided, never inventing disease or readings), **"Your plant's tips & notes"** (observation log + species/growth-stage guidance), **"How wet has the soil been?"** chart, and **Watering reminders** editor.
- **Your Garden's Progress (`/analytics`):** Plain-English progress charts + optional collapsed *"Smart Helper Lab"* for agent benchmarking.
- **Ask Plant Helper (`/assistant`):** Grounded AI chat with plant selector, retrieving only that owned plant's saved info, care history, and observations with persistent per-user `(user_id, plant_id)` history.
- **Account & Growing Setup (`/settings`, `/login`, `/register`, `/onboarding`):** Auth, growing region/space/sunlight/care-time profile, and reminder settings.

---

## 6. Updated Phased Development Order

| Phase | Scope | Verification Gate |
| :--- | :--- | :--- |
| **Phase 1** *(Complete)* | **Everyday English & UI Safety Polish:** Plain-English UI copy across all screens, friendly AI prompt/fallback wording in `plant_ai_service.py`, delete confirmation modal, accessible dialogs (`role="dialog"`, Escape). | `npm run build` + `38/38` backend tests *(Passed)* |
| **Phase 2** | **User Accounts, Demo/Personal Isolation & Onboarding:** `User` model, `/api/auth/*`, `/api/garden/*`, legacy route `user_id` isolation guard, `AuthPage`, `OnboardingPage` (empty vs starter copies), read-only Example Garden mode. | Auth/isolation tests + `38/38` regression + `npm run build` |
| **Phase 3** | **Discover Plants, Dream Garden Wishlist & "Can I Grow This Plant?":** `PlantCatalog` seed (~20–25 curated plants across all 7 categories + harvest guides), `WishlistItem`, `recommendation_service.py`, `/api/discover*`, `/api/wishlist*`, `DiscoverPage`, `DreamGardenPage`. | Catalog/wishlist/suitability tests + regression + `npm run build` |
| **Phase 4** | **Personalized Care Routines, Daily Checklist & "Tips for Your Plants":** `CareRoutine`, `PlantObservation`, `growth_stage` & `care_notes`, `personalized_tips_service.py`, `/api/routines/*`, `/api/garden/tips*`, `TodayTasksCard`, **"Tips for Your Plants"** dashboard section (per-plant advice, attention flags, regional seasonal care, `confirmed_reading` vs `estimate` vs `general_guide` badges), backend-persisted reminder preferences. | Tips/ownership/routine tests + regression + `npm run build` |
| **Phase 5** | **Plant Photo Upload, Honest Checkup & Plant-Specific AI Memory:** `Pillow`, `PlantPhoto` model, `/api/plants/<id>/photos`, `PhotoUploader`, explicit `vision` vs `symptom_guided` checkup (never inventing readings or disease claims), persistent `ChatMessage` & AI memory strictly scoped to `(user_id, plant_id)`. | Upload/security/memory/IDOR tests + regression + `npm run build` |
| **Phase 6** | **Interactive 3D Garden & Rich Motion:** `three`, `@react-three/fiber@^8`, `@react-three/drei@^9` (+ optional `lottie-react`), `Garden3D` + 2D WebGL fallback, watering/leaf Motion animations. | `npm run build` + full backend suite + live preview |

- **Future Expansion (Post-Phase 6 — Farm-Scale Support):** Additive **Fields** (`fields`), **Plots** (`plots`), and **Crop Batches** (`crop_batches`) module for farm-scale users, reusing `PlantCatalog`, `CareRoutine`, `PlantObservation`, and `personalized_tips_service.py` without breaking Phase 1–6 home-gardener workflows.
