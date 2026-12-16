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

---

# AI Prompts & Development Documentation

This section publicly documents the prompts and agent instructions used to build and iterate on TRIO AI. Sections A, B, H and I contain the prompts used so far; sections C to G are still empty. Paste your prompts inside the code block of the matching section.

### A. Master Development Prompt

Purpose: The original master prompt used to build the TRIO AI platform.

<details>
<summary>Click to view or paste the Master Development Prompt</summary>

```text
# MASTER DEVELOPMENT PROMPT — TRIO AI
## The Intelligent Multi-Agent Event Planner

Act as a senior full-stack engineer, AI architect, UI/UX designer and product engineer.

Build a complete, production-quality web application named **TRIO AI — The Intelligent Event Planner**.

Tagline: "Three Agents. One Smarter Event."

This is an AI-powered event planning platform where three specialized AI agents collaborate to create, execute, review and improve practical event plans.

The application must be genuinely functional, not merely a static UI prototype.

==================================================
1. CORE OBJECTIVE
==================================================

Users enter their event requirements, including:
- Event name and type.
- Event date.
- Number of guests.
- Total available budget.
- Event duration.
- Scheduling preferences.
- Time restrictions.
- Additional requirements.

Three AI agents collaborate:

1. MASTERMIND — Breaks the event into tasks and plans the strategy.
2. WORKHORSE — Executes the plan by creating schedules, budget allocation and checklists.
3. DEVIL'S ADVOCATE — Independently checks the work, identifies mistakes and sends issues back for correction.

The final output must include:
- Practical event schedule.
- Day-wise activities.
- Budget allocation.
- Preparation checklist.
- Responsibilities.
- Conflict detection.
- Risk analysis.
- Alternative schedule recommendations.
- Final verification report.

The platform must prioritize practicality, accuracy, smooth execution and user control.

==================================================
2. TECHNOLOGY STACK
==================================================

Frontend:
- React.js
- Vite
- Tailwind CSS
- React Router
- Lucide React
- Recharts

Backend:
- Node.js
- Express.js
- REST API

AI:
- Google Gemini API.
- Use separate system instructions for all three agents.
- Use structured JSON responses.
- Use schema validation.

Deployment:
- Frontend: Vercel.
- Backend: Render or another suitable public hosting service.

Security:
- Store API keys in backend environment variables.
- Never expose API keys in frontend code.
- Validate user inputs.
- Implement appropriate error handling and API rate limiting.

Use a modular architecture with reusable components and clear separation of concerns.

==================================================
3. UI/UX DESIGN SYSTEM
==================================================

Build a premium, minimal, professional SaaS dashboard.

Visual direction:
- Deep navy and charcoal background.
- Slightly lighter cards and surfaces.
- Subtle violet, blue and cyan accents.
- Modern readable typography.
- Consistent spacing.
- Soft borders.
- Rounded cards.
- Minimal shadows.
- Restrained animations.

The UI must be:
- Clean.
- Easy to navigate.
- Responsive.
- Accessible.
- Understandable for non-technical users.

Avoid:
- Excessive gradients.
- Unnecessary animations.
- Cluttered dashboards.
- Tiny text.
- Unnecessary decorative elements.
- Overcomplicated navigation.

Create a collapsible sidebar containing:

1. Overview
2. Create Event
3. My Events
4. Agent Activity
5. Settings

The dashboard should display:
- Welcome section.
- Create Event button.
- Total events.
- Upcoming events.
- Completed events.
- Recent event plans.

==================================================
4. EVENT CREATION WIZARD
==================================================

Create a clean multi-step event creation wizard with progress indicators.

STEP 1 — BASIC INFORMATION

Ask:
- Event name.
- Event type.
- Event date.
- Number of guests.
- Total budget.
- Currency (default INR).

Event categories:
- College Fest.
- Birthday.
- Workshop.
- Conference.
- Seminar.
- Hackathon.
- Wedding.
- Corporate Event.
- Concert.
- Other.

STEP 2 — EVENT DURATION

Allow:
- One day.
- Two days.
- Three days.
- Custom number of days.

For multiple days, automatically calculate consecutive dates from the selected starting date.

Example:
Start date: 9 December.
Duration: 2 days.
Event dates: 9 and 10 December.

Do not automatically extend events to non-consecutive dates.

STEP 3 — SCHEDULING PREFERENCE

Ask the user to select:

OPTION A: I HAVE ESTIMATED TIMINGS.

Allow the user to provide:
- Preferred start time.
- Preferred finish time.
- Earliest permitted start.
- Latest permitted finish.
- Whether preferred timings are flexible.

OPTION B: LET TRIO DECIDE.

Allow the user to provide:
- Earliest permitted start.
- Latest permitted finish.
- Optional preferred time window.

TRIO calculates the most practical schedule.

IMPORTANT:
Clearly distinguish between:
- Preferred timings: Flexible.
- Hard restrictions: Must never be violated.

Allow different time restrictions for each day.

STEP 4 — ADDITIONAL REQUIREMENTS

Ask relevant questions dynamically:

- Guest arrival time.
- Actual event start time.
- Fixed-time activities.
- Activity durations, if known.
- Required lunch and dinner breaks.
- Refreshment breaks.
- Setup time.
- Cleanup time.
- Minimum transition time.
- Activities that must happen in a specific order.
- Activities that can happen simultaneously.
- Venue restrictions.
- Special requirements.

Allow optional free-text instructions.

Do not overwhelm users with irrelevant questions.

Allow AI to estimate missing information where reasonable, but label estimates clearly.

STEP 5 — REVIEW

Display all event information before generation.

Allow users to edit any field.

Provide a Generate My Event Plan button.

==================================================
5. THE THREE AI AGENTS
==================================================

Create three genuinely independent logical AI agents.

They can use the same Gemini model but must have separate system instructions, responsibilities, structured outputs and execution stages.

AGENT 1 — MASTERMIND

Role: Strategic Event Planner.

Responsibilities:
- Understand event requirements.
- Break the event into activities and tasks.
- Identify task dependencies.
- Estimate activity durations.
- Identify required resources.
- Identify priorities.
- Determine preparation requirements.
- Identify scheduling constraints.
- Plan how the event should be distributed across days.

Output structured JSON:
- Event objectives.
- Activities.
- Task breakdown.
- Estimated durations.
- Dependencies.
- Priority.
- Required resources.
- Suggested responsibilities.
- Scheduling constraints.

AGENT 2 — WORKHORSE

Role: Event Execution Specialist.

Receives the Mastermind's output.

Responsibilities:
- Create the complete event schedule.
- Allocate the budget.
- Generate the checklist.
- Assign responsibilities.
- Include breaks and transition times.
- Respect user restrictions.
- Create a practical plan.
- Provide alternative activities or arrangements where appropriate.

Output:
- Complete day-wise schedule.
- Activity start and finish times.
- Budget allocation.
- Preparation checklist.
- Assigned responsibilities.
- Estimated costs.
- Potential execution risks.

AGENT 3 — DEVIL'S ADVOCATE

Role: Independent Quality Auditor.

Receives the Workhorse's plan.

Responsibilities:
- Identify budget overspending.
- Check mathematical errors.
- Detect activity overlaps.
- Identify unrealistic durations.
- Detect insufficient breaks.
- Detect missing transitions.
- Identify missing tasks.
- Check activity dependencies.
- Check resource availability.
- Identify execution bottlenecks.
- Check compliance with time restrictions.

Output:
- Issue ID.
- Issue description.
- Severity: Critical, High, Medium or Low.
- Affected task.
- Reason.
- Suggested correction.
- Mandatory revision status.

The Devil's Advocate must be independent and must not automatically approve Workhorse's output.

==================================================
6. MULTI-AGENT COLLABORATION
==================================================

Implement genuine sequential orchestration:

USER INPUT
   ↓
MASTERMIND
   ↓
WORKHORSE
   ↓
DEVIL'S ADVOCATE
   ↓
ISSUES FOUND?
   ↓
WORKHORSE REVISION
   ↓
DEVIL'S ADVOCATE RECHECK
   ↓
FINAL EVENT PLAN

Requirements:
- Pass structured outputs between agents.
- Preserve the original user requirements.
- Keep agent execution history.
- Implement a maximum of three revision cycles.
- Prevent unlimited loops.
- Track which issues have been resolved.
- Never hide unresolved critical issues.
- Never falsely declare a plan verified.

Display actual agent statuses:
- Waiting.
- Planning.
- Executing.
- Reviewing.
- Revising.
- Completed.
- Failed.

Create an Agent Activity panel showing actual progress and findings.

Do not fabricate agent conversations or claim that an agent is executing when it is not.

==================================================
7. INTELLIGENT SCHEDULING ENGINE
==================================================

This is one of the most important features.

Build a dedicated scheduling engine combining AI reasoning and deterministic time calculations.

SCHEDULING MODES

A. USER-DEFINED TIMINGS

Try to fit all activities within the user's preferred time window.

Respect hard start and end restrictions.

If the schedule is too tight, explain the problem and recommend additional time.

B. TRIO-OPTIMIZED TIMINGS

TRIO determines suitable start and finish times based on:
- Event requirements.
- Activity durations.
- Guest count.
- Breaks.
- Dependencies.
- Resource availability.
- Venue restrictions.

SCHEDULING LOGIC

1. Place fixed-time activities first.
2. Respect task dependencies.
3. Allocate realistic durations.
4. Include setup and transition buffers.
5. Include required breaks.
6. Check resource availability.
7. Avoid overlapping activities.
8. Respect each day's time restrictions.
9. Distribute activities across consecutive days.
10. Minimize unnecessary idle time.

Do not schedule overlapping activities unless the user explicitly permits parallel sessions and sufficient separate resources exist.

==================================================
8. SCHEDULE FEASIBILITY CHECK
==================================================

Evaluate every generated schedule.

Classify it as:

- FEASIBLE AND SMOOTH.
- FEASIBLE BUT TIGHT.
- INFEASIBLE.

Explain why.

If it cannot fit:
- Calculate additional time required.
- Identify activities causing the problem.
- Recommend schedule extensions.
- Consider additional event days.

Never pretend an infeasible schedule is valid.

==================================================
9. ALTERNATIVE SCHEDULE RECOMMENDATIONS
==================================================

Generate two schedule options when a meaningful alternative exists.

OPTION A — USER'S REQUESTED SCHEDULE

Keep the original event duration and preferred timings.

OPTION B — TRIO'S RECOMMENDED SCHEDULE

Create a smoother schedule with:
- Better activity distribution.
- Realistic transitions.
- Adequate breaks.
- Fewer bottlenecks.
- Reduced execution risks.

IMPORTANT RECOMMENDATION RULES:

- If a one-day schedule fits but a two-day schedule would be substantially smoother, offer a two-day alternative.
- If the original schedule is too tight, recommend additional time.
- If the original schedule is infeasible due to hard restrictions, mark it infeasible.
- Never silently change the user's selected duration.
- Never automatically replace the user's preferred schedule.

Provide clear comparison information:
- Duration.
- Starting time.
- Finishing time.
- Breaks.
- Identified risks.
- Schedule feasibility.

Allow the user to:

1. Accept TRIO's recommended schedule.
2. Keep the original schedule if feasible.
3. Modify the restrictions.
4. Request another recommendation.

After the user makes a selection, rerun the necessary validations.

==================================================
10. BUDGET INTELLIGENCE
==================================================

Generate category-wise budgets based on event type and guest count.

Possible categories:
- Venue.
- Food and beverages.
- Decoration.
- Equipment.
- Transportation.
- Marketing.
- Staff and volunteers.
- Entertainment.
- Security.
- Emergency reserve.
- Miscellaneous.

Requirements:
- Show estimated amount per category.
- Show percentage of total budget.
- Show remaining balance.
- Prevent accidental overspending.
- Identify insufficient allocations.
- Suggest budget adjustments.

All calculations must be performed programmatically.

Never invent real vendor quotes or claim estimates are confirmed prices.

==================================================
11. SMART CHECKLIST
==================================================

Generate actionable tasks with:
- Task name.
- Description.
- Priority.
- Assigned responsibility.
- Deadline.
- Completion status.

Categories:
- Before the event.
- During the event.
- After the event.

Allow users to:
- Mark tasks completed.
- Edit tasks.
- Add new tasks.
- Change priorities.
- Change responsibilities.

Display completion progress.

==================================================
12. FINAL EVENT WORKSPACE
==================================================

Create a comprehensive event dashboard.

OVERVIEW:
- Event details.
- Date and duration.
- Guest count.
- Budget.
- Verification status.

SCHEDULE:
- Day-wise timeline.
- Activity timings.
- Breaks.
- Transition periods.
- Assigned responsibilities.
- Conflict warnings.

BUDGET:
- Category-wise chart.
- Estimated expenses.
- Remaining amount.
- Budget validation.

CHECKLIST:
- Task management.
- Deadlines.
- Priorities.
- Completion progress.

AGENT ACTIVITY:
- Mastermind results.
- Workhorse execution.
- Devil's Advocate findings.
- Revision history.

RISK REPORT:
- Identified risks.
- Severity.
- Recommended solutions.
- Resolved issues.
- Unresolved issues.

Provide a print-friendly event plan and PDF export if practical.

==================================================
13. PROGRAMMATIC VALIDATION
==================================================

Do not rely only on AI for important calculations.

Implement deterministic checks for:

BUDGET:
- Total allocated amount.
- Remaining balance.
- Budget limits.

SCHEDULING:
- Time overlaps.
- Start and end restrictions.
- Activity durations.
- Break durations.
- Transition buffers.
- Daily time windows.
- Consecutive dates.
- Dependencies.

RESOURCES:
- Resource availability.
- Parallel activity permissions.
- Resource conflicts.

A schedule can only receive VERIFIED status when all mandatory deterministic checks pass and no critical unresolved risks remain.

Display the difference between:
- AI review.
- Programmatic validation.
- Final verification.

==================================================
14. BACKEND AND API ARCHITECTURE
==================================================

Create organized backend modules for:

- Gemini integration.
- Agent prompts.
- Mastermind.
- Workhorse.
- Devil's Advocate.
- Agent orchestration.
- Scheduling engine.
- Budget engine.
- Validation engine.
- Event management.

Suggested endpoints:

POST /api/events/generate
GET /api/events/:id
GET /api/events/:id/agents
POST /api/events/:id/revise
POST /api/events/:id/schedule/select
POST /api/events/:id/checklist

Use appropriate persistence for event plans and revision history.

Handle:
- API failures.
- Invalid AI responses.
- Missing credentials.
- Network errors.
- Request timeouts.
- Duplicate requests.

Never expose secrets.

==================================================
15. APPLICATION RELIABILITY
==================================================

Implement:
- Loading indicators.
- Empty states.
- Error messages.
- Form validation.
- Responsive design.
- Secure backend API communication.
- Safe structured AI response parsing.
- Appropriate request limits.
- Graceful failure handling.

Ensure users can understand what is happening at every stage.

Do not use fake data as actual generated output.

==================================================
16. PROJECT DOCUMENTATION
==================================================

Create a comprehensive README.md containing:

- Project overview.
- Problem statement.
- Solution explanation.
- Key features.
- Technology stack.
- Architecture.
- Three-agent collaboration workflow.
- Scheduling algorithm.
- Validation approach.
- Installation instructions.
- Environment variable setup.
- How to run locally.
- Deployment instructions.
- Key prompts used by the agents.

Keep API keys and secrets out of GitHub.

==================================================
17. FINAL TESTING AND DEPLOYMENT
==================================================

Test the complete user journey:

1. Create an event.
2. Enter event details.
3. Select scheduling preferences.
4. Generate a plan.
5. Execute all three agents.
6. Detect and resolve issues.
7. Generate alternative schedules.
8. Select a schedule.
9. Verify budget.
10. Manage checklist.
11. View final event report.

Test edge cases:
- Very small budget.
- Large guest count.
- One-day event.
- Two-day event.
- Custom-duration event.
- Fixed-time activities.
- Conflicting activities.
- Tight schedule.
- Infeasible schedule.
- Gemini API failure.

Run production builds and fix critical issues.

Prepare the frontend and backend for public deployment.

Verify the live application before declaring deployment successful.

==================================================
18. DEVELOPMENT INSTRUCTIONS
==================================================

Follow these instructions throughout development:

1. Build a complete working product, not just a UI mockup.
2. Use clean, modular and maintainable code.
3. Keep frontend and backend responsibilities separate.
4. Do not expose API keys.
5. Do not invent AI results.
6. Do not falsely claim successful verification.
7. Preserve the original user preferences.
8. Do not remove existing working functionality.
9. Avoid unnecessary features that do not improve the core problem.
10. Prioritize functionality and reliability over decorative design.
11. Test each major feature before moving forward.
12. Keep the application easy to modify and maintain.

If the project is too large to complete in one pass, divide the implementation into four internal phases:

PHASE 1: Frontend foundation and complete event creation interface.
PHASE 2: Gemini integration and three-agent collaboration.
PHASE 3: Advanced scheduling, budget intelligence and verification.
PHASE 4: Testing, documentation and deployment readiness.

Complete each phase incrementally without leaving the application in a broken state.

Before finishing, provide:
- Project folder structure.
- Completed features.
- Known limitations.
- Commands to run the application.
- Environment variables required.
- Deployment instructions.
- Testing results.

FINAL PRODUCT VISION:

TRIO AI must not simply generate an event plan.

It must THINK, PLAN, EXECUTE, CHALLENGE, CORRECT and VERIFY.

Build a reliable, intelligent and user-friendly event planning platform that demonstrates genuine multi-agent collaboration and practical problem-solving.
```

</details>

### B. Frontend & UI Development Prompts

Purpose: Prompts used for dashboard design, UI improvements, themes, forms and visual refinements.

<details>
<summary>Click to view or paste Frontend & UI Development Prompts</summary>

```text
# TRIO AI – Dashboard & Export Refinements

Implement the following changes across the existing application. Preserve all existing functionality, backend logic, agent workflows and database records.

## 1. Rename Agent Activity to Logs

- In the left sidebar, rename `Agent Activity` to `Logs`.
- Move the Agent Activity section currently displayed under Events into the new Logs section.
- Logs should display agent execution history and activity.
- Remove the duplicate Agent Activity section from Events.
- Preserve existing log data and functionality.

## 2. Risk Report – Exchange Section Positions

Reverse the positions of these two sections:

- `Deterministic Programmatic Checks`
- `Execution Risks & Mitigations`

New order:
1. Execution Risks & Mitigations
2. Deterministic Programmatic Checks

Do not change their contents or functionality.

## 3. Budget Warning – Edit and Rerun

When the budget section displays a warning:

- Show an `Edit Budget` button.
- Allow users to modify the existing budget inputs.
- Provide a `Rerun` button after editing.
- Rerun the existing planning/validation workflow using the updated budget.
- Refresh the budget results and related warnings.
- Preserve the existing budget data until the user confirms changes.

Do not show unnecessary buttons when there is no budget warning.

## 4. Remove Alternative Schedule

From the scheduling engine UI, completely remove:

`Option B — TRIO's Recommended Schedule`

Remove its associated display elements and selection controls if they are exclusively used for this option.

Keep the primary schedule and its approval functionality intact.

Do not remove the underlying scheduling engine or its calculations.

## 5. Overview – Remove Verification Breakdown

Remove this entire card from Overview:

`Verification Breakdown (AI Review vs Programmatic Checks vs Final Verdict)`

Do not remove the actual verification process or its backend functionality.

## 6. Strategic Objectives – Improve Readability

Improve the Strategic Objectives section:

- Make text clean and readable.
- Use proper spacing between objectives.
- Avoid oversized paragraphs.
- Use concise descriptions and clear hierarchy.
- Keep important objective details visible.

## 7. Summary – Medium Font

Improve the Summary section:

- Use a comfortable medium-sized font.
- Avoid tiny text.
- Maintain readable line spacing.
- Break long paragraphs into shorter sections where appropriate.
- Maintain consistent typography across the application.

## 8. Replace Print PDF with Export PDF

Rename the existing `Print PDF` button to `Export PDF`.

Implement a proper PDF export containing all requested sections.

### Required PDF Contents

1. Overview
   - Event summary
   - Strategic Objectives
   - Other relevant overview information

2. Schedule
   - Complete approved/current schedule
   - Event timings in 12-hour AM/PM format
   - Tasks and transitions

3. Budget
   - Budget breakdown
   - Allocations
   - Warnings, if any

4. Checklist
   - All checklist items
   - Their current completion statuses

5. Risk Report
   - Execution Risks & Mitigations ONLY

### PDF Export Requirements

- Export all content, not just the currently visible screen.
- Include all relevant items, even if they appear below the fold.
- Use proper page breaks and margins.
- Prevent text clipping and overlapping.
- Maintain readable font sizes.
- Use clear headings and section separation.
- Support multi-page reports.
- Include event name and export date.
- Do not include the removed Verification Breakdown card.
- Do not include Deterministic Programmatic Checks in the Risk Report export.
- Ensure PDF generation works for long schedules and large checklists.

The exported PDF should look like a professional event-planning report, not a screenshot of the dashboard.

## 9. Final Testing

Verify:
- Logs opens the previous Agent Activity content.
- Events no longer contains duplicate Agent Activity.
- Risk Report sections appear in the requested order.
- Budget warnings expose Edit Budget and Rerun.
- Option B is no longer displayed.
- Verification Breakdown is removed from Overview.
- Strategic Objectives and Summary are readable.
- Export PDF contains all five requested sections.
- Existing event data, agent workflows and approval functionality remain intact.

IMPORTANT: Make only the requested changes. Do not redesign the entire platform or introduce unrelated features.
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
# TRIO AI – Production Debugging & Repair

The TRIO AI platform is already built. Do NOT rebuild the application or redesign its UI.

Your task is to inspect the existing codebase, identify the root causes of the following two errors, and fix them.

## ISSUE 1: Workhorse Gemini Connection Failure

Workhorse is not successfully connecting to the Gemini API.

Tasks:
1. Trace the complete Workhorse execution flow.
2. Inspect Gemini API configuration and model selection.
3. Verify that the user's configured Gemini API key is correctly passed to Workhorse.
4. Check environment variables, API headers, request payloads and endpoint configuration.
5. Verify that Workhorse receives the output from Mastermind correctly.
6. Inspect Gemini responses and backend errors.
7. Implement proper error handling with meaningful error messages.
8. Verify that Workhorse can successfully generate its assigned event-planning output.

Do not hardcode API keys. Preserve the existing user-provided Gemini API key functionality.

## ISSUE 2: HTTP 429 – Too Many Requests

Error:
GET /api/events/:eventId/agents → 429

Tasks:
1. Trace every frontend component calling the agents endpoint.
2. Inspect React useEffect dependencies and component mounting behaviour.
3. Identify duplicate API calls, unnecessary polling and infinite retry loops.
4. Inspect backend rate-limiting middleware.
5. Determine whether the 429 originates from the application or an upstream API.
6. Prevent duplicate simultaneous requests for the same event.
7. Implement appropriate request deduplication and caching.
8. Use sensible retry logic with exponential backoff only where appropriate.
9. Ensure that changing events or unmounting components cancels outdated requests.
10. Keep legitimate rate limiting and security protections intact.

## CRITICAL REQUIREMENTS

- Do not redesign the UI.
- Do not replace the existing backend architecture.
- Do not remove any existing features.
- Do not delete or reset existing event data.
- Do not change the Mastermind or Devil's Advocate workflow unnecessarily.
- Preserve all existing scheduling rules and event constraints.
- Do not introduce mock Gemini responses as a permanent fix.
- Never expose API keys in frontend logs or browser responses.

## TESTING

After implementing fixes, verify:

1. Mastermind connects to Gemini.
2. Workhorse connects to Gemini.
3. Devil's Advocate connects to Gemini.
4. All three agents exchange the correct data.
5. Agents endpoint does not get repeatedly called.
6. Multiple event pages work independently.
7. Refreshing the page does not trigger request loops.
8. API failures display meaningful messages.
9. Existing event data remains intact.

## FINAL REPORT

Provide:
- Root cause of Workhorse connection failure.
- Root cause of HTTP 429.
- Files modified.
- Changes implemented.
- Tests performed and their results.
- Any remaining errors.

First investigate, then fix. Do not make speculative changes before identifying the root causes.
```

</details>

### I. Additional Prompts

Purpose: Expandable space for future prompts, refinements, or prompt experiments.

<details>
<summary>Click to view or paste Additional Prompts</summary>

```text
## GEMINI API KEY CONFIGURATION — USER-OWNED API KEY

Implement a dedicated Gemini API configuration system in TRIO AI.

### 1. API Key Setup

On the first launch, if no Gemini API key is configured, show a simple setup screen:

Title: Connect Your Gemini API

Description: Connect your own Google Gemini API key to activate TRIO's three AI agents.

Include:
- Gemini API key input field.
- Show/hide password toggle.
- Save and Connect button.
- Test API Connection button.
- Link to Google AI Studio: https://aistudio.google.com/apikey
- Short instructions explaining how to obtain an API key.

Allow users to skip setup and explore the application in demo mode, but clearly indicate that AI generation requires a configured key.

### 2. Settings Integration

Add a dedicated AI Configuration section under Settings.

Features:
- Enter Gemini API key.
- Update existing API key.
- Replace API key.
- Test connection.
- Remove API key.
- Display connection status.

Statuses:
- Not configured.
- Connected.
- Connection failed.
- Invalid API key.

Never display the complete saved key. Show only a masked representation.

### 3. Secure Key Management

IMPORTANT SECURITY REQUIREMENTS:

- Never store API keys in frontend source code.
- Never expose API keys through browser network responses.
- Never commit API keys to GitHub.
- Do not place API keys in public configuration files.
- Avoid localStorage and sessionStorage for API keys.
- Use secure server-side storage.
- If user-provided keys are stored, encrypt them at rest using a secure encryption key held in backend environment variables.
- Never log API keys.
- Do not return the actual key to the frontend after saving.

For a simple single-user deployment, allow configuring GEMINI_API_KEY through backend environment variables as an alternative.

For multiple users, associate encrypted keys with their user accounts and enforce access controls.

### 4. Agent Integration

All three agents must use the configured Gemini API credentials.

Mastermind:
Uses Gemini to plan the event.

Workhorse:
Uses Gemini to generate schedules, budgets and checklists.

Devil's Advocate:
Uses Gemini to independently audit and challenge the plan.

If no key is configured:
- Disable actual AI generation.
- Show a clear configuration message.
- Never generate fake AI results.
- Allow users to explore the interface in demo mode.

### 5. Connection Testing

When the user clicks Test Connection:
- Send a secure backend request.
- Validate the API key against Gemini.
- Display success or failure.
- Handle invalid keys, quota errors, network errors and unavailable models.

Do not expose sensitive error information.

### 6. User Experience

Make API configuration simple enough for a beginner.

Provide a visible AI connection indicator in the application header.

Example:
- Green: Gemini Connected.
- Grey: API Key Not Configured.
- Red: Connection Error.

FINAL REQUIREMENT:

TRIO AI must allow users to enter, test, securely save, update and remove their own Gemini API key. All three agents must use the configured credentials.
```

</details>
