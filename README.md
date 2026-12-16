<div align="center">

# TRIO AI

**Three AI Agents. One Smarter Event Plan.**

## 🚀 Live App: [https://trio-ai-yash.vercel.app](https://trio-ai-yash.vercel.app)

[![Open TRIO AI Live](https://img.shields.io/badge/LIVE_APP-trio--ai--yash.vercel.app-10B981?style=for-the-badge&logo=vercel&logoColor=white)](https://trio-ai-yash.vercel.app)
[![GitHub Repository](https://img.shields.io/badge/GitHub-bhundeyash99--sudo%2Ftrio--ai-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/bhundeyash99-sudo/trio-ai)

<br />

An intelligent, multi-user multi-agent event planning platform where three specialized Google Gemini agents collaborate via a durable queue alongside deterministic scheduling, budget, and verification engines to produce practical, conflict-free event plans.

[![React](https://img.shields.io/badge/React-19.0-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6.2-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.0-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Edge_Functions_%2B_PGMQ-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![Firebase Auth](https://img.shields.io/badge/Firebase-Authentication-FFCA28?logo=firebase&logoColor=black)](https://firebase.google.com/)
[![Gemini API](https://img.shields.io/badge/Google_Gemini-%40google%2Fgenai-4285F4?logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![Vercel](https://img.shields.io/badge/Hosted_on-Vercel-000000?logo=vercel&logoColor=white)](https://trio-ai-yash.vercel.app)

</div>

---

## Table of Contents

- [About the Project](#about-the-project)
- [The Three AI Agents](#the-three-ai-agents)
- [Key Features & Security](#key-features--security)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Project Folder Structure](#project-folder-structure)
- [Setup & Deployment Guide](#setup--deployment-guide)
- [Environment Variables](#environment-variables)
- [Supabase Edge Function Endpoints](#supabase-edge-function-endpoints)
- [Application Screenshots](#application-screenshots)

---

## About the Project

**TRIO AI** is a production-ready multi-agent event planning platform built on **Vercel (React + Vite)**, **Supabase (PostgreSQL + Edge Functions + PGMQ + pg_cron + Vault)**, and **Firebase Authentication** with strict **Bring Your Own Key (BYOK)** Gemini execution.

### Why Traditional Event Planning Breaks Down

Planning conferences, hackathons, college fests, corporate events, weddings, or concerts across static spreadsheets fails when task dependencies, setup/cleanup buffers, venue curfews, team ownership, and budgets are disconnected. Single-prompt AI tools make the problem worse by generating timelines with overlapping tasks, unrealistic durations, ignored meal breaks, and broken budget totals.

### How TRIO AI Solves It

1. **Sequential multi-agent separation:** Strategy (`Mastermind`), concrete execution (`Workhorse`), and adversarial review (`Devil's Advocate`) run in independent stages with strict JSON schemas validated via Zod.
2. **Deterministic programmatic guardrails:** Code-level scheduling, budget, and verification engines independently check time math, consecutive dates, dependency order, parallel resource constraints, hard curfews, and category allocations.
3. **Durable queue-driven orchestration:** Each agent stage executes inside bounded Supabase Edge Functions backed by `pgmq` queues, atomic row locks (`trio_claim_pipeline_stage`), retry exhaustion, and `pg_cron` stalled-job recovery.
4. **Strict per-user isolation & BYOK:** Every user has a private workspace isolated by Firebase UID (`auth.jwt() ->> 'sub'`) at both API and PostgreSQL RLS layers, and every AI stage uses only that authenticated user's AES-256-GCM encrypted Gemini API key.

---

## The Three AI Agents

Each agent runs with separate system instructions, structured JSON output schemas validated by Zod, and user-configurable Gemini models (`gemini-4-hydrogen` default, `gemini-3.8-flash`, `gemini-3.5-flash-lite`).

### 1. Mastermind — Strategic Event Planner
- Analyzes event goals, guest count, duration, curfews, and custom constraints.
- Establishes strategic objectives (`eventObjectives`).
- Decomposes the event into prioritized tasks (`Critical`, `High`, `Medium`, `Low`) with dependencies, required resources, owner roles, and day-wise distribution across consecutive dates.

### 2. Workhorse — Execution Specialist
- Receives Mastermind's strategic breakdown alongside a deterministic `scheduleBlueprint`.
- Produces complete day-wise schedules in `HH:MM` format (rendered in 12-hour AM/PM in the UI), setup/cleanup windows, mandatory meal/refreshment breaks, and 10-minute transition buffers.
- Allocates budget across 11 canonical categories with emergency reserve tracking, generates categorized checklists (`Before the event`, `During the event`, `After the event`), assigns owner responsibilities, and documents execution risks.

### 3. Devil's Advocate — Independent Quality Auditor
- Audits Workhorse's output alongside deterministic schedule and budget validation checks.
- Flags overspending, unrealistic guest-to-duration pacing, time overlaps, dependency inversions, missing transitions, and hard-curfew violations with severity levels (`Critical`, `High`, `Medium`, `Low`).
- Blocks final verification and triggers up to 3 automated Workhorse revision cycles whenever mandatory revisions or critical deterministic errors remain.

### Multi-Agent Execution Flow

```mermaid
flowchart TD
    U["User Event Blueprint (Authenticated via Firebase)"] --> Q["events-pipeline-start<br/>Create Event + Enqueue PGMQ"]
    Q --> M["Stage 1: Mastermind<br/>Objectives, Tasks & Dependencies"]
    M --> SE["Deterministic Scheduling Engine<br/>Topological Order & Buffers"]
    SE --> W["Stage 2: Workhorse<br/>Schedule, Budget, Checklist & Risks"]
    W --> PC["Programmatic Pre-Checks<br/>Time, Resource & Budget Validation"]
    PC --> DA["Stage 3: Devil's Advocate<br/>Independent Audit & Issue Detection"]
    DA --> C{"Mandatory issues<br/>& cycle < 3?"}
    C -->|"Yes"| R["Workhorse Revision Pass"]
    R --> DA
    C -->|"No or max 3 cycles reached"| FV["Final Deterministic Verification<br/>VERIFIED / NEEDS_ATTENTION / UNVERIFIED"]
    FV --> UI["Event Workspace & Multi-Page PDF Export"]
```

---

## Key Features & Security

- **5-Step Event Creation Wizard:** Guided intake for Basic Info, consecutive Event Duration (1–14 days), Scheduling Preferences (`Let TRIO Decide` vs `I Have Estimated Timings`, with hard daily limits and per-day windows), Additional Requirements (fixed times, known durations, ordering rules, parallel tracks, breaks, transition buffers), and Review.
- **Firebase Authentication + Supabase Third-Party Auth:** Email/Password registration & login, Google Sign-In, password reset, and automatic logout cache clearing (`resetUserSessionCaches`) with verified Firebase ID tokens (`{ role: 'authenticated' }` custom claim).
- **Multi-User Isolation & Forced PostgreSQL RLS:** `ENABLE` + `FORCE ROW LEVEL SECURITY` across all 8 PostgreSQL tables (`auth.jwt() ->> 'sub'`), composite parent-child foreign keys preventing IDOR attacks on checklists/logs/revisions/jobs, UID spoof rejection (`403 FORBIDDEN`), and deny-all protection on quarantined `legacy_unowned_events` and `api_rate_limits`.
- **Strict Bring Your Own Key (BYOK):** First-launch Setup Modal & AI Settings supporting key validation, AES-256-GCM encryption at rest in `user_ai_configs`, masked display (`AIza********1234`), key replacement/removal, per-agent model selection, and zero global `GEMINI_API_KEY` fallback (`GEMINI_API_KEY_NOT_CONFIGURED`).
- **Durable Resumable Pipeline & Auto-Recovery:** PGMQ (`trio_agent_stages`) stage-by-stage execution via `agent-stage-worker`, atomic stage lock acquisition (`trio_claim_pipeline_stage`), retry limits (`max_attempts = 3`), internal worker auth (`x-trio-worker-secret`), and 1-minute `pg_cron` + `pg_net` stalled-job recovery backed by Supabase Vault.
- **Deterministic Scheduling & Budget Intelligence:** Conflict/overlap/resource checks, feasibility grading (`FEASIBLE AND SMOOTH`, `FEASIBLE BUT TIGHT`, `INFEASIBLE`), Recharts bar & donut charts across 11 budget categories, per-guest cost metrics, and inline **Edit Budget** + **Rerun** when warnings trigger.
- **Interactive Smart Checklist, Risk Report & Logs:** Full task CRUD (`Before`/`During`/`After`), Execution Risks & Mitigations + Deterministic Checks on `/events/:id`, and complete agent orchestration history on `/logs`.
- **Dynamic Event Themes, Light/Dark Mode & A4 PDF Export:** 10 category-specific themes with icons and gradients, Light (default) / Dark switcher, and multi-page A4 print-to-PDF reports (`PrintableEventReport`) covering Overview, 12-hour Schedule, Budget, Checklist, and Execution Risks & Mitigations.

---

## Technology Stack

| Layer | Technologies |
| ----- | ------------ |
| **Frontend** | React 19, Vite 6, React Router DOM 7, Tailwind CSS 4 (`@tailwindcss/postcss`), Recharts 2.15, Lucide React |
| **Authentication** | Firebase Auth SDK (client), Firebase Admin SDK (claims backfill), `jose` JWKS verification (Edge Functions), Supabase Third-Party Auth |
| **Backend APIs** | Supabase Edge Functions (Deno TypeScript), Zod 3.24 schema validation, `@google/genai` SDK |
| **Database & Queue** | Supabase PostgreSQL 17, Row Level Security (`FORCE RLS`), `pgmq` durable queues, `pg_cron`, `pg_net`, Supabase Vault |
| **Hosting** | Vercel (Frontend SPA), Supabase Cloud (Backend Edge Functions & PostgreSQL) |
| **Testing** | Node.js native test runner (`node --test`) — 30 backend/Edge/RLS tests & 5 frontend utility/API tests |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client ["Vercel SPA: React 19 + Vite + Tailwind CSS 4"]
        UI["Pages, 5-Step Wizard & Event Workspace"]
        FB["Firebase Auth (Email / Google OAuth)"]
        API["API Client (Deduplication, Cache, Retry-After, Bearer JWT)"]
        UI --> FB
        UI --> API
    end

    subgraph Edge ["Supabase Edge Functions (--no-verify-jwt + Internal Auth)"]
        AUTH["requireFirebaseAuth (JWKS + Anti-Spoof UID)"]
        FN_CFG["ai-config (BYOK Key AES-256-GCM + Test)"]
        FN_EV["events & events-schedule-select"]
        FN_START["events-pipeline-start"]
        FN_WORK["agent-stage-worker (x-trio-worker-secret)"]
        AUTH --> FN_CFG
        AUTH --> FN_EV
        AUTH --> FN_START
    end

    subgraph DB ["Supabase PostgreSQL 17"]
        PG[("8 Tables with FORCE RLS")]
        PGMQ[("pgmq: trio_agent_stages")]
        CRON["pg_cron + pg_net + Vault<br/>(trio-agent-worker-sweep)"]
        CRON -->|"x-trio-worker-secret"| FN_WORK
    end

    GAPI(("Google Gemini API<br/>Per-User BYOK"))

    API <-->|"HTTPS JSON + Firebase ID Token"| Edge
    FN_CFG <--> PG
    FN_EV <--> PG
    FN_START <--> PG
    FN_START -->|"Enqueue stage"| PGMQ
    FN_WORK <--> PGMQ
    FN_WORK <--> PG
    FN_WORK <-->|"Decrypt User Key -> Structured JSON"| GAPI
```

---

## Project Folder Structure

```text
trio-ai/
├── package.json                               # Workspace scripts (install:all, build:frontend, test, dev:frontend)
├── vercel.json                                # Root Vercel build config targeting frontend/dist with SPA rewrites
├── README.md                                  # Project documentation
├── frontend/
│   ├── .env.example                           # Public Firebase & Supabase Edge Functions URL template
│   ├── .vercelignore                          # Excludes node_modules, dist, .env*, tests during Vercel CLI deploy
│   ├── index.html                             # HTML shell & pre-hydration theme initializer
│   ├── package.json                           # Frontend dependencies and Vite scripts
│   ├── postcss.config.js                      # Tailwind v4 PostCSS config
│   ├── vercel.json                            # Vercel buildCommand, outputDirectory (dist), and SPA rewrites
│   ├── vite.config.js                         # Vite server and dev proxy configuration
│   ├── tests/frontend.test.js                 # Formatters, date helpers, themes & Edge API routing unit tests
│   └── src/
│       ├── App.jsx                            # Providers, protected routes, and page routing
│       ├── main.jsx                           # React root entry
│       ├── index.css                          # Light/dark tokens & @page print CSS rules
│       ├── firebase/firebase.js               # Firebase Web SDK initialization
│       ├── context/                           # AuthContext, AiConfigContext, EventThemeContext, ThemeModeContext
│       ├── hooks/useAgentPipelinePolling.js   # Live agent status & log polling hook
│       ├── services/api.js                    # Edge Function client with deduplication, caching, auth & 429 handling
│       ├── pages/                             # Login, Register, Overview, CreateEvent, MyEvents, Workspace, Logs, Settings
│       ├── components/                        # Auth UI, ConnectGeminiModal, Layout/Sidebar, 5-Step Wizard, Workspace Tabs, PDF Report
│       └── utils/                             # constants, dateHelpers, eventTheme, firebaseAuthErrors, formatters, scheduleHelpers
├── supabase/
│   ├── functions/
│   │   ├── deno.json                          # Deno import map (zod, jose, @supabase/supabase-js)
│   │   ├── _shared/                           # auth, cors, crypto (AES-256-GCM), eventStore, gemini, models, engines, prompts, schemas
│   │   ├── health/                            # GET /health (DB connectivity + default model status)
│   │   ├── ai-config/                         # /ai-config/status, /key, /test, /models
│   │   ├── events/                            # /events CRUD, /agents, /checklist, /budget
│   │   ├── events-pipeline-start/             # /generate & /revise/:id pipeline enqueue + worker trigger
│   │   ├── events-schedule-select/            # /events-schedule-select/:id option switch & verification
│   │   └── agent-stage-worker/                # Durable PGMQ worker (x-trio-worker-secret authenticated)
│   ├── manual-sql/
│   │   ├── 01_schema_and_tables.sql           # 8 tables, indexes, triggers & trio_check_rate_limit RPC
│   │   ├── 02_rls_and_firebase_auth.sql       # firebase_uid(), FORCE RLS, 15 policies & least-privilege grants
│   │   ├── 03_queues_pgmq_and_cron.sql        # pgmq queue, stage claim/ack/recovery RPCs & pg_cron setup
│   │   ├── 04_verification_queries.sql        # Non-destructive RLS & schema proof (wrapped in ROLLBACK)
│   │   ├── 05_rollback.sql                    # Non-destructive policy/RPC rollback script
│   │   └── 06_repair_missing_database_objects.sql # Atomic DB repair + trio_cron_recover_and_dispatch()
│   ├── migrations/                            # Multi-user isolation & RLS SQL migrations
│   ├── rollbacks/                             # Policy rollback SQL
│   └── tests/verify_rls.sql                   # Direct Postgres two-user RLS isolation test
├── scripts/
│   ├── backfill-firebase-claims.mjs           # Adds { role: 'authenticated' } custom claim to Firebase users
│   └── migrate-to-supabase.mjs                # Optional legacy data import script to Supabase
└── backend/                                   # Deterministic engine/security test suite & local Express dev harness
    ├── src/                                   # Local Express server, agents, engines, KeyManager & tests
    └── tests/                                 # api, aiConfig, byok, edgeFunctions, engines, isolation & rls tests
```

---

## Setup & Deployment Guide

### Prerequisites

- **Node.js 20+** and **npm 9+**
- **Firebase Project** (`trio-ai-8688e` or your own) with Email/Password and Google providers enabled
- **Supabase Project** with **Firebase Third-Party Auth** enabled for your Firebase Project ID
- **Google Gemini API Key** (each signed-in user saves their own personal key in **Settings → AI Configuration**)

### 1. Clone & Install

```bash
git clone https://github.com/bhundeyash99-sudo/trio-ai.git
cd trio-ai
npm run install:all
```

### 2. Configure Database & Firebase Custom Claims

1. Run the SQL scripts in **Supabase Dashboard → SQL Editor** in order:
   - `supabase/manual-sql/01_schema_and_tables.sql`
   - `supabase/manual-sql/02_rls_and_firebase_auth.sql`
   - `supabase/manual-sql/03_queues_pgmq_and_cron.sql` (or `06_repair_missing_database_objects.sql`)
   - `supabase/manual-sql/04_verification_queries.sql`
2. Configure `backend/.env` with Firebase Admin credentials (`FIREBASE_SERVICE_ACCOUNT_JSON` or `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY`) and backfill `{ role: 'authenticated' }` on existing users:
   ```bash
   node scripts/backfill-firebase-claims.mjs --apply
   ```

### 3. Deploy Supabase Edge Functions

```bash
npx supabase login
npx supabase link --project-ref <YOUR_PROJECT_REF>

npx supabase secrets set \
  FIREBASE_PROJECT_ID=<YOUR_FIREBASE_PROJECT_ID> \
  KEY_ENCRYPTION_SECRET=<32+_CHAR_SECRET> \
  WORKER_INTERNAL_SECRET=<24+_CHAR_SECRET>

for fn in health ai-config events events-pipeline-start events-schedule-select agent-stage-worker; do
  npx supabase functions deploy $fn --no-verify-jwt --use-api --import-map supabase/functions/deno.json
done
```

### 4. Local Development & Automated Tests

```bash
# Create frontend/.env from frontend/.env.example with your VITE_SUPABASE_* and VITE_FIREBASE_* values
npm run dev:frontend

# Run all 30 backend/Edge/RLS tests + 5 frontend tests
npm test

# Verify production bundle build
npm run build:frontend
```

### 5. Host Frontend on Vercel

1. Set Root Directory to `frontend` (uses `frontend/vercel.json`) or deploy from repo root (uses root `vercel.json`).
2. Add all `VITE_SUPABASE_*` and `VITE_FIREBASE_*` environment variables in Vercel Project Settings.
3. Deploy with `npx vercel deploy --prod` inside `frontend/`.
4. Add your deployed Vercel hostname (e.g., `trio-ai-yash.vercel.app`) to **Firebase Console → Authentication → Settings → Authorized domains**.

---

## Environment Variables

### Frontend (`frontend/.env` / Vercel)

| Variable | Description | Example |
| -------- | ----------- | ------- |
| `VITE_SUPABASE_FUNCTIONS_URL` | Base URL for deployed Supabase Edge Functions | `https://<project-ref>.supabase.co/functions/v1` |
| `VITE_SUPABASE_ANON_KEY` | Public Supabase anon/publishable key sent in `apikey` gateway header | `eyJhbGciOi...` |
| `VITE_FIREBASE_API_KEY` | Public Firebase Web SDK API key | `AIzaSy...` |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase Authentication domain | `<project>.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Firebase Project ID | `trio-ai-8688e` |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase storage bucket | `<project>.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase messaging sender ID | `590006108979` |
| `VITE_FIREBASE_APP_ID` | Firebase Web App ID | `1:...:web:...` |

### Supabase Edge Function Secrets & Vault

| Secret / Vault Name | Location | Purpose |
| ------------------- | -------- | ------- |
| `FIREBASE_PROJECT_ID` | Edge Function Secret | Verifies Firebase JWKS issuer & audience |
| `KEY_ENCRYPTION_SECRET` | Edge Function Secret | 32+ char key used for AES-256-GCM encryption of user Gemini keys |
| `WORKER_INTERNAL_SECRET` | Edge Function Secret | 24+ char secret required on `x-trio-worker-secret` for `agent-stage-worker` |
| `trio_project_url` | Supabase Vault | Project URL (`https://<project-ref>.supabase.co`) used by `pg_cron` |
| `trio_worker_internal_secret` | Supabase Vault | Matches `WORKER_INTERNAL_SECRET` for automated `pg_cron` recovery sweeps |

---

## Supabase Edge Function Endpoints

| Function | Routes Handled | Auth | Purpose |
| -------- | -------------- | ---- | ------- |
| `health` | `GET /health` | Public | Database connectivity and default model (`gemini-4-hydrogen`) health check |
| `ai-config` | `GET /status`, `PUT /models`, `POST /test`, `POST /key`, `DELETE /key` | Firebase JWT | Personal Gemini key verification, AES-256-GCM encryption, and model selection |
| `events` | `GET /`, `GET /:id`, `DELETE /:id`, `GET /:id/agents`, `GET /:id/budget`, `GET/POST /:id/checklist` | Firebase JWT | User-scoped event reads, deletion, logs/status polling, and checklist CRUD |
| `events-pipeline-start` | `POST /generate`, `POST /revise/:id` | Firebase JWT | Validates blueprint, creates event + job, enqueues Mastermind/Workhorse in PGMQ |
| `events-schedule-select` | `POST /:id` | Firebase JWT | Switches/recomputes active schedule (`OPTION_A` / `OPTION_B`) and verification |
| `agent-stage-worker` | `POST /` | `x-trio-worker-secret` | Claims 1 PGMQ stage lock atomically, runs Gemini agent stage, advances/retries |

---

## Application Screenshots

Add screenshots under `docs/screenshots/` if needed:

- `docs/screenshots/dashboard.png`
- `docs/screenshots/create-event.png`
- `docs/screenshots/overview.png`
- `docs/screenshots/schedule.png`
- `docs/screenshots/budget.png`
- `docs/screenshots/risk-report.png`
- `docs/screenshots/logs.png`
