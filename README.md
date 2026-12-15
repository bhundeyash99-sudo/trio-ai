# TRIO AI — The Intelligent Multi-Agent Event Planner

**Tagline:** *"Three Agents. One Smarter Event."*

TRIO AI is a full-stack multi-agent event planning platform built with React, Vite, Tailwind CSS, Node.js, Express, PostgreSQL/JSON persistence, and the Google Gemini API. Three independent AI agents collaborate sequentially — then hand off to deterministic scheduling, budget, and validation engines — to produce conflict-free, practical, and auditable event plans.

---

## Table of Contents

- [Architecture & Agent Workflow](#architecture--agent-workflow)
- [Implemented Features](#implemented-features)
- [Technology Stack](#technology-stack)
- [Project Folder Structure](#project-folder-structure)
- [Local Setup & Scripts](#local-setup--scripts)
- [Environment Variables](#environment-variables)
- [Railway Deployment](#railway-deployment)
- [Automated Testing](#automated-testing)

---

## Architecture & Agent Workflow

TRIO AI separates AI reasoning from deterministic math so no schedule or budget is ever marked `VERIFIED` based on AI confidence alone.

```mermaid
flowchart LR
  U[User Requirements] --> M[1. Mastermind Agent]
  M -->|Objectives, tasks, dependencies| W[2. Workhorse Agent]
  W -->|Schedule, budget, checklist, risks| DA[3. Devil's Advocate Agent]
  DA -->|Critical / Mandatory Issues OR Math Failure| R{Cycle < 3?}
  R -->|Yes| W
  R -->|No: Surface Unresolved Issues| V[Deterministic Verification Engine]
  DA -->|Approved & Checks Pass| V
```

1. **Mastermind (`backend/src/agents/mastermind.js`)** — Strategic planner: decomposes requirements into structured objectives, activities, task breakdowns, dependencies, required resources, and scheduling constraints.
2. **Workhorse (`backend/src/agents/workhorse.js`)** — Execution specialist: converts Mastermind strategy into a day-wise schedule with 12-hour display compatibility, category budget allocation, actionable pre/during/post checklist, responsibilities, and execution risks.
3. **Devil's Advocate (`backend/src/agents/devilsAdvocate.js`)** — Independent auditor: inspects Workhorse outputs for overspending, missing transitions, unrealistic durations, bottlenecks, and constraint violations, enforcing up to **3 revision cycles** without silencing unresolved critical issues.
4. **Deterministic Engines (`backend/src/engines/`)** — Programmatically compute consecutive calendar dates (`timeUtils.js`), detect schedule feasibility (`FEASIBLE AND SMOOTH`, `FEASIBLE BUT TIGHT`, `INFEASIBLE`) and resource/overlap conflicts (`schedulingEngine.js`), normalize and audit category budgets (`budgetEngine.js`), and determine final `VERIFIED` vs `UNVERIFIED` status (`validationEngine.js`).

---

## Implemented Features

### 1. Universal Website Engineering Audit Engine
- **Three Audit Modes (`/audits`)**:
  - **Mode A (Live Website Audit)**: SSRF-guarded URL discovery (loopback/RFC1918/metadata/redirect blocking), tech-stack fingerprinting, HTTP security headers, cookies, CORS, broken link sampling, `robots.txt`/`sitemap.xml`, WCAG 2.2 AA indicators, SEO metadata, TTFB, asset budgets, and optional bounded Load Testing (`Baseline`, `Normal`, `Stress`, `Spike`, `Soak` with explicit production authorization gate).
  - **Mode B (Source Code Audit)**: Safe ZIP ingestion (pure-Node ZIP extractor rejecting ZIP bombs, symlinks, and path traversal) and `--no-hooks` shallow Git clone analyzing secrets, SQLi/XSS/SSRF sinks, multi-framework endpoint discovery (Express, Next.js, FastAPI, Django, Laravel, Spring, OpenAPI), DB schemas/indexes/N+1/RLS/Firestore rules, code complexity/duplication, and assertion-backed test quality.
  - **Mode C (Full Production Audit)**: Combined live website + source code assessment + optional Gemini AI code review layer with prompt-injection fencing and separated `tool_verified` / `ai_suggested` / `hypothesis` finding tiers.
- **100-Point Weighted Scoring & Before/After Comparison (`/audits/compare`)**: Exact category weights (`Security 20`, `Performance 15`, `Code Quality 15`, `API 10`, `Database 10`, `Reliability & Load 10`, `Testing & QA 10`, `Accessibility 5`, `SEO 5`), explicit `INSUFFICIENT EVIDENCE` / `NOT TESTED` / `NOT APPLICABLE` / `BLOCKED` status separation, critical security red alert, and scope-aware historical comparison.
- **Auth, RBAC & Multi-Format Export**: `scrypt` + HMAC-SHA256 authentication (`/api/auth/*`), `admin`/`auditor`/`viewer` RBAC, tenant isolation, async job queue with cancellation, and downloadable `JSON`, `CSV` (formula-injection safe), `HTML` (XSS-escaped), and multi-page Print/PDF reports.

### 2. Multi-Agent Event Planning Suite (Preserved)

- **5-Step Event Creation Wizard**: Basic info, consecutive multi-day date computation, scheduling preference (`Option A: Estimated Timings` vs `Option B: Let TRIO Decide` + per-day hard/flexible overrides), dynamic operational buffers/breaks/fixed activities/resources/ordering rules, and full review.
- **User-Owned Gemini API Key Management**: Dedicated onboarding modal + **Settings** integration supporting key validation, AES-256-GCM encrypted server-side storage (`backend/src/services/keyManager.js`), masked key display, per-agent model selection (`gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-4-hydrogen`), connection testing, demo-mode fallback, and key removal.
- **Event Workspace Dashboard**:
  - **Overview**: KPI cards, concise execution summary, and Strategic Objectives.
  - **Schedule**: Day-wise 12-hour AM/PM timeline, concise inline transition indicators (`X min transition`), expandable task details (`View Task`), inline restriction modification & rerun, and `Approve Plan` workflow.
  - **Budget**: Programmatic allocation metrics, Recharts visualizations, category breakdown, warning detection, and inline `Edit Budget` + `Rerun` flow when warnings exist.
  - **Checklist**: Filterable task checklist (`Before`, `During`, `After`) with add, edit, priority, responsibility, completion toggle, and delete actions.
  - **Risk Report**: Ordered `Execution Risks & Mitigations` followed by `Deterministic Programmatic Checks`.
  - **Logs**: Dedicated sidebar view tracking live agent execution states, revision cycles, and timestamped findings.
- **Multi-Page Export PDF**: Structured print/PDF report (`PrintableEventReport.jsx`) exporting Overview, Schedule, Budget, Checklist, and Risk Report (`Execution Risks & Mitigations`).
- **Light / Dark Mode & Dynamic Event Themes**: Light mode default with persistent Light/Dark toggle plus dynamic category accents and emoji badges in Create Event and workspace headers.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 6, Tailwind CSS v4, React Router v7, Lucide React, Recharts |
| **Backend** | Node.js (>=20), Express 4, Zod 3, Helmet, CORS, Express Rate Limit |
| **AI** | Google Gemini API via `@google/genai` with structured JSON schemas & Zod validation |
| **Persistence** | PostgreSQL (`pg`) when `DATABASE_URL` is configured, with local JSON file fallback |
| **Testing** | Built-in Node.js test runner (`node --test`) across backend and frontend suites |

---

## Project Folder Structure

```text
.
├── package.json                  # Monorepo scripts (build, start, test, dev)
├── railway.json                  # Railway Nixpacks build & /health deploy config
├── render.yaml                   # Render blueprint config
├── backend/
│   ├── package.json
│   ├── src/
│   │   ├── app.js                # Express app factory, security middleware, routes, SPA fallback
│   │   ├── server.js             # Entrypoint, DB initialization, graceful shutdown
│   │   ├── config/env.js         # Validated env config & Gemini model catalog
│   │   ├── agents/               # Mastermind, Workhorse, Devil's Advocate, orchestrator, resolution helper
│   │   ├── engines/              # Deterministic scheduling, budget, validation, and date engines
│   │   ├── middleware/           # Rate limiting and secret-redacting error handler
│   │   ├── prompts/              # Agent system prompts
│   │   ├── routes/               # /api/events and /api/ai REST endpoints
│   │   ├── schemas/              # Input & agent output Zod schemas
│   │   ├── services/             # Gemini client wrapper & encrypted KeyManager
│   │   └── storage/              # PostgreSQL schema bootstrap & EventStore repository
│   └── tests/                    # Automated tests (aiConfig, api, engines)
└── frontend/
    ├── package.json
    ├── server.js                 # Standalone static SPA server option
    ├── src/
    │   ├── components/           # Layout, AI setup modal, wizard steps, workspace tabs, print report
    │   ├── context/              # AiConfigContext, EventThemeContext, ThemeModeContext
    │   ├── hooks/                # Shared useAgentPipelinePolling hook
    │   ├── pages/                # Overview, CreateEvent, MyEvents, Logs, Workspace, Settings
    │   ├── services/             # Deduplicating API client (api.js)
    │   └── utils/                # Constants, date helpers, formatters, schedule helpers, event themes
    └── tests/                    # Automated frontend utility & API client tests
```

---

## Local Setup & Scripts

1. **Install dependencies** (from repository root):

   ```bash
   npm run install:all
   ```

2. **Configure environment variables**:

   Create `backend/.env` (never commit `.env` files to Git):

   ```env
   PORT=5000
   NODE_ENV=development
   FRONTEND_URL=http://localhost:5173
   GEMINI_API_KEY=your_gemini_api_key_here
   KEY_ENCRYPTION_SECRET=replace_with_a_strong_32_plus_char_secret
   ```

   *(Optional: omit `GEMINI_API_KEY` in `.env` and enter your key directly inside the TRIO AI setup modal or Settings page.)*

3. **Run in development mode** (two terminals):

   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```

   Open `http://localhost:5173`.

4. **Production build & run** (single combined service serving API + built frontend):

   ```bash
   npm run build
   npm start
   ```

---

## Environment Variables

### Backend (`backend/.env` / Railway service variables)

| Variable | Description | Example |
| --- | --- | --- |
| `PORT` | HTTP port bound by Express (`0.0.0.0`) | `5000` |
| `NODE_ENV` | Runtime mode (`development` or `production`) | `production` |
| `FRONTEND_URL` | Allowed CORS origin for separate frontend hosting | `https://your-frontend.up.railway.app` |
| `RAILWAY_PUBLIC_DOMAIN` | Auto-injected Railway domain added to allowed CORS origins | `your-app.up.railway.app` |
| `SERVE_FRONTEND` | Serve `frontend/dist` from Express (`false` disables combined serving) | `true` |
| `DATABASE_URL` | PostgreSQL connection URI (falls back to JSON storage if unset) | `postgresql://user:pass@host:5432/trioai` |
| `PGSSLMODE` | Set `disable` only if connecting to non-TLS Postgres | `require` |
| `GEMINI_API_KEY` | Optional default Google Gemini key (or configure per-user via UI) | `AIzaSy...` |
| `KEY_ENCRYPTION_SECRET` | Secret (16+ chars) used to derive AES-256-GCM encryption key | `strong-32-char-random-secret` |
| `GEMINI_MODEL` | Default model used for connection checks and fallbacks | `gemini-3.8-flash` |
| `MASTERMIND_MODEL` | Model override for Mastermind | `gemini-4-hydrogen` |
| `WORKHORSE_MODEL` | Model override for Workhorse | `gemini-3.8-flash` |
| `DEVILS_ADVOCATE_MODEL` | Model override for Devil's Advocate | `gemini-4-hydrogen` |
| `GEMINI_TIMEOUT_MS` | Per-attempt Gemini API timeout in milliseconds | `45000` |
| `RATE_LIMIT_WINDOW_MS` | Express rate limiter window in ms | `900000` |
| `RATE_LIMIT_MAX_REQUESTS` | Max `/api` requests per IP per window | `150` |
| `AI_GENERATE_MAX_REQUESTS` | Max AI generation/revision requests per window | `25` |

### Frontend (`frontend/.env` — only needed if deployed separately from backend)

| Variable | Description | Example |
| --- | --- | --- |
| `VITE_API_URL` | Backend base URL when frontend is hosted on a separate domain | `https://your-backend.up.railway.app` |

---

## Railway Deployment

The root `package.json` and `railway.json` are preconfigured for single-service deployment on Railway:

- **Build command:** `npm run build`
- **Start command:** `npm start`
- **Healthcheck path:** `/health`
- **Database:** Provision a Railway PostgreSQL plugin and link `DATABASE_URL` plus set `KEY_ENCRYPTION_SECRET` and `NODE_ENV=production`.

---

## Automated Testing

Run both backend and frontend test suites from the repository root:

```bash
npm test
```

- `npm run test:backend` runs `backend/tests/*.test.js` covering encrypted `KeyManager`, `/api/ai` endpoints, Gemini retries/fallbacks/timeouts, full 3-agent orchestration & revision caps, deterministic schedule/budget/validation engines, health checks, and secret redaction.
- `npm run test:frontend` runs `frontend/tests/frontend.test.js` covering `scheduleHelpers`, `formatters`, `dateHelpers`, `eventTheme`, and API request deduplication, cache invalidation, `429 Retry-After` parsing, and abort/timeout behavior.
