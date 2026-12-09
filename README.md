<div align="center">

# TRIO AI

**Three AI Agents. One Smarter Event Plan.**

An intelligent multi-agent event planning platform where three specialized Google Gemini agents collaborate sequentially alongside deterministic scheduling, budget, and verification engines to produce practical, conflict-free event plans.

[![React](https://img.shields.io/badge/React-19.0-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6.2-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.0-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Node.js](https://img.shields.io/badge/Node.js-ESM-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.21-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![Gemini API](https://img.shields.io/badge/Google_Gemini-%40google%2Fgenai-4285F4?logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![Zod](https://img.shields.io/badge/Validation-Zod-3E67B1)](https://zod.dev/)

[Live Demo](#) · [Report Bug](#) · [Request Feature](#) · [Repository](#)

> **GitHub Repository:** `https://github.com/<your-username>/trio-ai` *(replace with your repository URL)*
> **Live Demo:** `https://<your-deployed-frontend-url>` *(replace with your live URL)*

<br />

![TRIO AI Dashboard Preview](docs/screenshots/dashboard.png)

</div>

---

## Table of Contents

- [About the Project](#about-the-project)
- [The Three AI Agents](#the-three-ai-agents)
- [Features](#features)
- [Technology Stack](#technology-stack)
- [Project Architecture](#project-architecture)
- [Project Folder Structure](#project-folder-structure)
- [Installation and Setup](#installation-and-setup)
- [Environment Variables](#environment-variables)
- [API Endpoints](#api-endpoints)
- [Application Screenshots](#application-screenshots)
- [AI Prompts & Development Documentation](#ai-prompts--development-documentation)

---

## About the Project

**TRIO AI** is a full-stack multi-agent event planning application built around a structured collaboration loop between planning, execution, auditing, and deterministic programmatic verification.

### Why Traditional Event Planning Breaks Down

Coordinating events (technical conferences, hackathons, college fests, corporate offsites, workshops, weddings, concerts) fails when schedules, budgets, task dependencies, venue curfews, and team responsibilities are managed across disconnected spreadsheets and static checklists. Single-prompt AI assistants often make this worse by producing optimistic timelines that overlap activities, ignore setup and cleanup buffers, omit break windows, exceed total budgets, or violate hard venue curfews.

### How TRIO AI Solves It

Instead of relying on a single unverified LLM response, TRIO AI separates responsibilities across **three independent Gemini agents** backed by **deterministic Node.js validation engines**:

1. **Sequential separation of concerns:** Strategy, execution, and adversarial auditing happen in distinct stages with separate system instructions and strict JSON schemas validated via Zod.
2. **Programmatic guardrails:** Deterministic engines independently verify time math, consecutive dates, dependency order, parallel resource constraints, budget ceilings, and per-guest allocations in code, never trusting AI arithmetic alone.
3. **Truthful verification status:** A plan only receives `VERIFIED` status when all mandatory programmatic checks pass, schedule feasibility is not `INFEASIBLE`, and zero unresolved `Critical` issues remain from Devil's Advocate.

---

## The Three AI Agents

Each agent runs independently using `@google/genai` structured JSON output and Zod schema validation (`backend/src/schemas/agentOutputSchemas.js`), with configurable per-agent Gemini model selection.

### Mastermind

- **Role:** Strategic Event Planner (`backend/src/agents/mastermind.js`)
- **Responsibilities:**
  - Interprets user event requirements, guest counts, scheduling constraints, and ordering rules.
  - Defines clear strategic objectives (`eventObjectives`).
  - Breaks the event into structured activities and tasks with priorities (`Critical`, `High`, `Medium`, `Low`).
  - Maps task dependencies, required resources, suggested responsibilities, and day-wise distribution across consecutive event dates.
  - Preserves exact fixed-time activities and known durations while marking AI-estimated durations explicitly.

### Workhorse

- **Role:** Event Execution Specialist (`backend/src/agents/workhorse.js`)
- **Responsibilities:**
  - Receives Mastermind's strategic breakdown alongside a deterministic schedule reference (`scheduleBlueprint`).
  - Builds complete day-wise schedules with `HH:MM` start and end times, setup/cleanup blocks, required meal and refreshment breaks, and transition buffers while honoring hard daily limits.
  - Allocates budgets across 11 canonical categories with an emergency reserve requirement and explicit estimate markers.
  - Organizes actionable checklists grouped into `Before the event`, `During the event`, and `After the event`.
  - Assigns owner responsibilities, documents alternative arrangements, and logs potential execution risks and mitigations.

### Devil's Advocate

- **Role:** Independent Quality Auditor (`backend/src/agents/devilsAdvocate.js`)
- **Responsibilities:**
  - Independently inspects Workhorse's execution plan together with pre-computed programmatic schedule and budget check results.
  - Identifies budget overspending, unrealistic activity durations relative to guest count, scheduling overlaps, dependency violations, missing breaks and transitions, and hard-limit breaches.
  - Issues structured findings tagged with severity (`Critical`, `High`, `Medium`, `Low`), `affectedTask`, `reason`, `suggestedCorrection`, and `mandatoryRevision`.
  - Refuses approval (`APPROVED`) whenever mandatory revisions or unresolved critical deterministic errors remain, triggering up to 3 automated Workhorse revision loops.

### Multi-Agent Collaboration Workflow

```mermaid
flowchart TD
    U["User Event Blueprint"] --> M["Agent 1: Mastermind<br/>Objectives, Tasks and Dependencies"]
    M --> SE["Deterministic Scheduling Blueprint<br/>Topological Order and Buffers"]
    SE --> W["Agent 2: Workhorse<br/>Day-Wise Schedule, Budget, Checklist and Risks"]
    W --> PC["Programmatic Pre-Checks<br/>Schedule, Resource and Budget Math"]
    PC --> DA["Agent 3: Devil's Advocate<br/>Independent Audit and Issue Detection"]
    DA --> C{"Issues found<br/>and cycles < 3?"}
    C -->|"Yes: mandatory revisions or errors"| R["Workhorse Revision Pass"]
    R --> DA
    C -->|"No, or max 3 cycles reached"| FV["Final Deterministic Verification<br/>VERIFIED / NEEDS_ATTENTION / UNVERIFIED"]
    FV --> UI["Interactive Event Workspace and PDF Export"]
```

---

## Features

- **5-Step Event Creation Wizard:** Guided intake covering Basic Information, consecutive-date Event Duration (1 to 14 days), Scheduling Preferences (`I Have Estimated Timings` vs `Let TRIO Decide`, with explicit hard curfews and optional per-day overrides), Additional Requirements (fixed-time activities, known durations, sequential rules, parallel tracks, breaks, transition buffers, venue notes), and a final Review.
- **Multi-Agent Collaboration and Orchestration Logs:** Live sequential pipeline tracking agent statuses (`Waiting`, `Planning`, `Executing`, `Reviewing`, `Revising`, `Completed`, `Failed`), cycle counts (max 3), resolved vs unresolved issues, and orchestration telemetry on the `/logs` page.
- **Deterministic Scheduling Engine and Conflict Detection:** Topological dependency sorting, fixed-activity anchoring, automatic break/setup/cleanup/transition scheduling, resource-conflict detection, feasibility grading (`FEASIBLE AND SMOOTH`, `FEASIBLE BUT TIGHT`, `INFEASIBLE`), bottleneck identification, and restriction-modification reruns.
- **Budget Intelligence and Interactive Re-Allocation:** Programmatic validation across 11 canonical budget categories, per-guest cost analysis, remaining balance and overspend alerts, Recharts bar and donut visualizations, and inline **Edit Budget** + **Rerun** when budget warnings trigger.
- **Risk Analysis Report:** Execution risks with mitigations, unresolved vs multi-cycle resolved Devil's Advocate issues, and transparent pass/fail deterministic programmatic checks.
- **Interactive Smart Checklist:** Categorized tasks (`Before the event`, `During the event`, `After the event`) with completion toggles, live progress bar, inline editing, priority levels, ownership, and task CRUD persisted to the backend.
- **Event Overview Workspace:** Summary KPI cards (`Total Guests`, `Total Duration`, `Estimated Budget`, `Scheduled Activities`), a broken-down Event Summary, numbered Strategic Objectives, and Assigned Responsibilities.
- **Multi-Page PDF Report Export:** Dedicated print stylesheet and `PrintableEventReport` component generating a multi-page A4 report covering Overview, 12-hour formatted Schedule, Budget Breakdown, Checklist, and Execution Risks and Mitigations.
- **User-Owned Gemini API Key Management:** First-launch setup modal and Settings page supporting API key testing, saving, replacing, removal, per-agent model assignment, masked key display, server-side AES-256-GCM encryption, and a Demo Mode fallback when no key is configured.
- **Dynamic Event Themes and Light/Dark Mode:** Category-specific emojis, taglines, accent colors, and animated theme banners across 10 event categories (`Birthday`, `Hackathon`, `Wedding`, `Conference`/`Seminar`, `College Fest`/`Festival`, `Workshop`/`Educational`, `Concert`, `Corporate Event`, `Sports`, `Other`), paired with a Light (default) / Dark toggle in the header and Settings.

---

## Technology Stack

### Frontend

| Technology | Purpose |
| ---------- | ------- |
| React 19 | UI library |
| React Router DOM 7 | Client-side routing |
| Vite 6 | Dev server and bundler |
| Recharts 2.15 | Budget bar and donut charts |
| Lucide React | Icons |

### Backend

| Technology | Purpose |
| ---------- | ------- |
| Node.js (ES Modules) | Runtime |
| Express 4.21 | REST API server |
| Zod 3.24 | Input and agent-output validation |
| Helmet 8 | Security headers |
| Express Rate Limit 7.5 | Tiered request throttling |
| CORS, dotenv, UUID | Cross-origin control, configuration, identifiers |

### AI Integration

| Technology | Purpose |
| ---------- | ------- |
| Google GenAI SDK (`@google/genai`) | Structured JSON requests to Gemini |
| Per-agent model selection | Configurable models for Mastermind, Workhorse, and Devil's Advocate (see `backend/src/config/env.js` for the supported catalog) |

### Database and Storage

| Technology | Purpose |
| ---------- | ------- |
| File-backed JSON (`backend/data/events.json`) | Event records, written atomically (write-then-rename) through an async queue |
| Encrypted JSON (`backend/data/ai-keys.json`) | User API keys encrypted with AES-256-GCM |

No external database server is used.

### Styling

| Technology | Purpose |
| ---------- | ------- |
| Tailwind CSS 4 (`@tailwindcss/postcss`) | Utility styling |
| Custom light/dark tokens | Theme modes |
| CSS print rules (`@page`) | A4 PDF report styling |

### Development Tools

| Technology | Purpose |
| ---------- | ------- |
| Node.js native test runner (`node --test`) | Backend unit and integration tests |
| Node `--watch` | Backend dev server |
| Vercel and Render configs | Frontend and backend deployment (`frontend/vercel.json`, `render.yaml`) |

---

## Project Architecture

TRIO AI uses a decoupled **React + Vite SPA** frontend communicating over REST JSON endpoints with an **Express** backend. During local development, Vite proxies `/api` requests to `http://localhost:5000`. In production, `VITE_API_URL` targets the hosted backend service (for example on Render), while the frontend routes all paths through `vercel.json` rewrites.

- **API communication and deduplication:** `frontend/src/services/api.js` enforces 60-second request timeouts, deduplicates simultaneous `GET` requests, applies short-lived response caching invalidated on mutations, respects `AbortController` cleanup, and forwards `Idempotency-Key` headers on generation calls.
- **Agent execution flow:** The orchestrator runs Mastermind, builds a deterministic schedule blueprint, runs Workhorse, applies programmatic checks, then runs Devil's Advocate. Up to 3 revision cycles follow before final deterministic verification.
- **Gemini integration:** `geminiService.js` wraps `@google/genai` with structured JSON schemas, model fallback, and cooldown handling. API keys are decrypted by `KeyManager` only at request time.
- **Security and rate limiting:** Express configures `helmet`, `cors`, payload-hash idempotency, and tiered `express-rate-limit` middleware (polling reads, general routes, AI generation). User-supplied API keys are redacted from logs and errors.
- **Persistence:** `EventStore` and `KeyManager` serialize writes through async queues and write-then-rename atomic file swaps in `backend/data/`.

```mermaid
flowchart LR
    subgraph Client ["Frontend: React 19, Vite, Tailwind CSS 4"]
        UI["Pages, 5-Step Wizard and Workspace Tabs"]
        CTX["ThemeMode, EventTheme and AiConfig Contexts"]
        API["REST Client with GET Cache and Deduplication"]
        UI --> CTX --> API
    end

    subgraph Server ["Backend: Node.js and Express"]
        MW["Helmet, CORS, Rate Limiters and Zod Validation"]
        RT["Routes: /api/events, /api/ai, /api/health"]
        ORCH["Trio Orchestrator: max 3 cycles"]
        ENG["Deterministic Engines: Scheduling, Budget, Validation"]
        KM["KeyManager: AES-256-GCM"]
        GEM["GeminiService: @google/genai"]
        MW --> RT --> ORCH
        ORCH --> ENG
        ORCH --> GEM
        RT --> KM
        GEM --> KM
    end

    subgraph Persistence ["Local File Storage and External AI"]
        EVDB[("backend/data/events.json")]
        KEYDB[("backend/data/ai-keys.json")]
        GAPI(("Google Gemini API"))
    end

    API <-->|"HTTPS / JSON"| MW
    ORCH <--> EVDB
    RT <--> EVDB
    KM <--> KEYDB
    GEM <-->|"Structured JSON Schema"| GAPI
```

---

## Project Folder Structure

```text
trio-ai/
├── package.json                               # Monorepo scripts (install:all, dev:backend, dev:frontend, build:frontend, test:backend)
├── render.yaml                                # Render deployment blueprint for the backend service
├── README.md                                  # Project documentation
├── backend/
│   ├── .env.example                           # Sample backend environment variables
│   ├── package.json                           # Backend dependencies and scripts
│   ├── data/                                  # Runtime JSON storage (events.json, ai-keys.json, .master.key; gitignored)
│   ├── tests/
│   │   ├── aiConfig.test.js                   # Key encryption, masking, routing and error redaction tests
│   │   ├── api.test.js                        # Missing-key 503, orchestration and checklist CRUD integration tests
│   │   └── engines.test.js                    # Scheduling, consecutive dates, budget and verification unit tests
│   └── src/
│       ├── server.js                          # Express HTTP server bootstrap
│       ├── app.js                             # Middleware, CORS, rate limiters and route mounting
│       ├── config/
│       │   └── env.js                         # Environment parsing and supported Gemini models catalog
│       ├── agents/
│       │   ├── mastermind.js                  # Strategic planning agent
│       │   ├── workhorse.js                   # Execution, schedule, budget and checklist agent
│       │   ├── devilsAdvocate.js              # Independent audit and risk review agent
│       │   └── orchestrator.js                # Sequential pipeline and 3-cycle revision controller
│       ├── engines/
│       │   ├── timeUtils.js                   # HH:MM parsing, duration and consecutive date utilities
│       │   ├── schedulingEngine.js            # Topological ordering, placement and feasibility validation
│       │   ├── budgetEngine.js                # 11-category allocation normalization and math checks
│       │   └── validationEngine.js            # Combined AI + programmatic final verification logic
│       ├── middleware/
│       │   ├── errorHandler.js                # Global API error and Zod validation formatter
│       │   └── rateLimiter.js                 # General, polling-read and AI generation rate limiters
│       ├── prompts/
│       │   └── agentPrompts.js                # Separate system instructions and JSON schemas per agent
│       ├── routes/
│       │   ├── healthRoutes.js                # GET /api/health
│       │   ├── aiConfigRoutes.js              # /api/ai/* key, model and connection endpoints
│       │   └── eventRoutes.js                 # /api/events/* planning, revision, schedule and checklist endpoints
│       ├── schemas/
│       │   ├── eventInputSchema.js            # Zod input validation and normalization rules
│       │   └── agentOutputSchemas.js          # Zod output schemas for the three agents
│       ├── services/
│       │   ├── geminiService.js               # @google/genai structured requests, fallbacks and cooldown handling
│       │   └── keyManager.js                  # AES-256-GCM encryption/decryption and model preferences
│       └── storage/
│           └── eventStore.js                  # Atomic JSON event repository
└── frontend/
    ├── index.html                             # HTML shell and pre-hydration light/dark initializer
    ├── package.json                           # Frontend dependencies and Vite scripts
    ├── vercel.json                            # SPA rewrite rules for Vercel deployment
    ├── vite.config.js                         # Vite server and /api proxy configuration
    └── src/
        ├── App.jsx                            # Context providers and React Router routes
        ├── main.jsx                           # React root mount
        ├── index.css                          # Tailwind CSS 4 theme tokens, scrollbars and print rules
        ├── context/
        │   ├── AiConfigContext.jsx            # Gemini connection status and setup modal state
        │   ├── EventThemeContext.jsx          # Active event-category theme resolver
        │   └── ThemeModeContext.jsx           # Light (default) / Dark mode persistence
        ├── services/
        │   └── api.js                         # Fetch client with timeout, deduplication and error mapping
        ├── utils/
        │   ├── dateHelpers.js                 # Consecutive date computation helpers
        │   ├── eventTheme.js                  # Category emojis, taglines and light/dark accent themes
        │   └── formatters.js                  # Currency, date and 12-hour AM/PM time formatters
        ├── pages/
        │   ├── OverviewPage.jsx               # Main dashboard and recent event plans
        │   ├── CreateEventPage.jsx            # 5-step Event Creation Wizard container
        │   ├── MyEventsPage.jsx               # Saved events table, search filter and deletion
        │   ├── EventWorkspacePage.jsx         # Tabbed event workspace and PDF export trigger
        │   ├── AgentActivityPage.jsx          # Logs view (/logs) for multi-agent telemetry
        │   └── SettingsPage.jsx               # Appearance mode, API key config and model assignments
        └── components/
            ├── ai/ConnectGeminiModal.jsx      # Guided Gemini API setup and Demo Mode modal
            ├── common/                        # EmptyState, ErrorBanner, StatusBadge
            ├── layout/                        # AppShell (header and switcher) and collapsible Sidebar
            ├── wizard/                        # StepBasicInfo, StepDuration, StepScheduling, StepRequirements, StepReview
            └── workspace/                     # OverviewTab, ScheduleTab, BudgetTab, ChecklistTab, RiskReportTab, AgentActivityTab, PrintableEventReport
```

---

## Installation and Setup

### Prerequisites

- **Node.js** 18+ (20+ recommended for built-in test runner stability)
- **npm** 9+
- A **Google Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey). This is optional during initial exploration: TRIO AI includes Demo Mode and lets you save your key directly in the UI.

### 1. Clone the Repository

```bash
git clone https://github.com/<your-username>/trio-ai.git
cd trio-ai
```

### 2. Install Dependencies

Install dependencies across the root workspace, backend, and frontend:

```bash
npm run install:all
```

Alternatively, run `npm --prefix backend install` and `npm --prefix frontend install` separately.

### 3. Configure Environment Variables

Create `backend/.env` from the provided example:

```bash
cp backend/.env.example backend/.env
```

On Windows PowerShell:

```powershell
Copy-Item backend\.env.example backend\.env
```

Edit `backend/.env` and replace placeholder secrets (for example `KEY_ENCRYPTION_SECRET`). Do **not** commit `backend/.env` to version control.

### 4. Configure Your Gemini API Key

- **Option A: In-app setup (recommended).** Leave `GEMINI_API_KEY` blank in `backend/.env`. Launch the app and paste your key into the **Connect Your Gemini API** modal or **Settings → AI Configuration**. The backend validates the key against Gemini and encrypts it at rest with AES-256-GCM.
- **Option B: Environment variable.** Set `GEMINI_API_KEY=<your_api_key_placeholder>` in `backend/.env`.

### 5. Start the Backend

```bash
npm run dev:backend
```

The Express API starts on `http://localhost:5000`.

### 6. Start the Frontend

In a second terminal:

```bash
npm run dev:frontend
```

The Vite dev server starts on `http://localhost:5173` and proxies `/api` requests to `http://localhost:5000`.

### 7. Open the App

Visit `http://localhost:5173` in your browser.

### 8. Verify Tests and Production Build (Optional)

```bash
# Backend unit and integration tests
npm run test:backend

# Frontend production build
npm run build:frontend
```

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Description | Example |
| -------- | ----------- | ------- |
| `PORT` | Port where the Express backend listens | `5000` |
| `NODE_ENV` | Runtime environment (`development` or `production`) | `development` |
| `FRONTEND_URL` | Allowed frontend origin(s) for CORS (comma-separated supported) | `http://localhost:5173` |
| `GEMINI_API_KEY` | Optional fallback Gemini API key if not entered via the UI | `your_gemini_api_key_here` |
| `GEMINI_MODEL` | Default Gemini model for connection tests and fallback config | `<model_id_from_env.js>` |
| `MASTERMIND_MODEL` | Default Gemini model assigned to Mastermind | `<model_id_from_env.js>` |
| `WORKHORSE_MODEL` | Default Gemini model assigned to Workhorse | `<model_id_from_env.js>` |
| `DEVILS_ADVOCATE_MODEL` | Default Gemini model assigned to Devil's Advocate | `<model_id_from_env.js>` |
| `KEY_ENCRYPTION_SECRET` | Secret (32+ characters recommended) used to derive the AES-256-GCM key for stored API keys | `replace_with_a_long_random_encryption_secret` |
| `RATE_LIMIT_WINDOW_MS` | Sliding window duration in milliseconds for API rate limiting | `900000` |
| `RATE_LIMIT_MAX_REQUESTS` | Maximum requests per IP within the general rate-limit window | `150` |
| `AI_GENERATE_MAX_REQUESTS` | Maximum requests per IP for AI generation, revision, and key-test endpoints per window | `25` |
| `GEMINI_TIMEOUT_MS` | Timeout in milliseconds for Gemini API calls | `45000` |

### Frontend (`frontend/.env`, production deployment only)

| Variable | Description | Example |
| -------- | ----------- | ------- |
| `VITE_API_URL` | Base URL of the deployed backend API (defaults to `/api` via the Vite proxy in local dev) | `https://your-backend.onrender.com/api` |

---

## API Endpoints

| Method | Endpoint | Purpose |
| ------ | -------- | ------- |
| `GET` | `/api/health` | Backend health check and AI configuration summary |
| `GET` | `/api/ai/status` | Masked API key status, credential source, and agent model assignments |
| `PUT` | `/api/ai/models` | Update default and per-agent Gemini model selections |
| `POST` | `/api/ai/test` | Validate an entered or saved Gemini API key |
| `POST` | `/api/ai/key` | Validate, encrypt, and store the user's Gemini API key |
| `DELETE` | `/api/ai/key` | Remove the stored Gemini API key |
| `GET` | `/api/events` | List stored events with summary and checklist progress |
| `POST` | `/api/events/generate` | Validate the blueprint and run the Mastermind → Workhorse → Devil's Advocate pipeline |
| `GET` | `/api/events/:id` | Full event record, schedules, budget analysis, checklist, and verification |
| `DELETE` | `/api/events/:id` | Delete a stored event and its execution history |
| `GET` | `/api/events/:id/agents` | Live agent statuses, current revision cycle, and execution history |
| `POST` | `/api/events/:id/revise` | Trigger a revision pass with updated instructions, budget, or time restrictions |
| `POST` | `/api/events/:id/schedule/select` | Confirm or revalidate the active schedule option and update verification status |
| `POST` | `/api/events/:id/checklist` | Add, toggle, edit, or delete checklist tasks (`add`, `toggle`, `update`, `delete`) |

---

## Application Screenshots

Add captured screenshots under `docs/screenshots/` using the filenames below.

**Main Dashboard**

![TRIO AI Dashboard](docs/screenshots/dashboard.png)

**Create Event**

![TRIO AI Create Event Wizard](docs/screenshots/create-event.png)

**Overview**

![TRIO AI Event Overview](docs/screenshots/overview.png)

**Schedule**

![TRIO AI Event Schedule](docs/screenshots/schedule.png)

**Budget**

![TRIO AI Budget Intelligence](docs/screenshots/budget.png)

**Risk Report**

![TRIO AI Risk Report](docs/screenshots/risk-report.png)

**Logs**

![TRIO AI Agent Logs](docs/screenshots/logs.png)

---

# AI Prompts & Development Documentation

This section publicly documents the prompts and agent instructions used to build and iterate on TRIO AI. Each subsection below is intentionally empty. Paste your prompts inside the code block of the matching section.

### A. Master Development Prompt

Purpose: The original master prompt used to build the TRIO AI platform.

<details>
<summary>Click to view or paste the Master Development Prompt</summary>

```text
[PASTE MASTER DEVELOPMENT PROMPT HERE]
```

</details>

### B. Frontend & UI Development Prompts

Purpose: Prompts used for dashboard design, UI improvements, themes, forms and visual refinements.

<details>
<summary>Click to view or paste Frontend & UI Development Prompts</summary>

```text
[PASTE FRONTEND DEVELOPMENT PROMPTS HERE]
```

</details>

### C. Mastermind Agent Prompt

Purpose: Instructions defining Mastermind's behaviour, responsibilities and planning workflow.

<details>
<summary>Click to view or paste the Mastermind Agent Prompt</summary>

```text
[PASTE MASTERMIND PROMPT HERE]
```

</details>

### D. Workhorse Agent Prompt

Purpose: Instructions defining Workhorse's scheduling, task management and budget responsibilities.

<details>
<summary>Click to view or paste the Workhorse Agent Prompt</summary>

```text
[PASTE WORKHORSE PROMPT HERE]
```

</details>

### E. Devil's Advocate Agent Prompt

Purpose: Instructions defining risk identification, plan auditing and mitigation responsibilities.

<details>
<summary>Click to view or paste the Devil's Advocate Agent Prompt</summary>

```text
[PASTE DEVIL'S ADVOCATE PROMPT HERE]
```

</details>

### F. Scheduling Engine Prompts

Purpose: Prompts related to scheduling, time constraints, transitions and conflict detection.

<details>
<summary>Click to view or paste Scheduling Engine Prompts</summary>

```text
[PASTE SCHEDULING PROMPTS HERE]
```

</details>

### G. Budget & Risk Analysis Prompts

Purpose: Prompts related to budget planning, budget validation and risk analysis.

<details>
<summary>Click to view or paste Budget & Risk Analysis Prompts</summary>

```text
[PASTE BUDGET AND RISK PROMPTS HERE]
```

</details>

### H. Debugging & Improvement Prompts

Purpose: Prompts used to debug errors, improve agent communication and refine application functionality.

<details>
<summary>Click to view or paste Debugging & Improvement Prompts</summary>

```text
[PASTE DEBUGGING PROMPTS HERE]
```

</details>

### I. Additional Prompts

Purpose: Expandable space for future prompts, refinements, or prompt experiments.

<details>
<summary>Click to view or paste Additional Prompts</summary>

```text
[PASTE ADDITIONAL PROMPTS HERE]
```

</details>