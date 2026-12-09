# TRIO AI: AI Prompts & Development Documentation

This file publicly documents the prompts and agent instructions used to build and iterate on TRIO AI. Each section below is intentionally empty. Paste your prompts inside the code block of the matching section.

[Back to README](README.md)

## Table of Contents

- [A. Master Development Prompt](#a-master-development-prompt)
- [B. Frontend & UI Development Prompts](#b-frontend--ui-development-prompts)
- [C. Mastermind Agent Prompt](#c-mastermind-agent-prompt)
- [D. Workhorse Agent Prompt](#d-workhorse-agent-prompt)
- [E. Devil's Advocate Agent Prompt](#e-devils-advocate-agent-prompt)
- [F. Scheduling Engine Prompts](#f-scheduling-engine-prompts)
- [G. Budget & Risk Analysis Prompts](#g-budget--risk-analysis-prompts)
- [H. Debugging & Improvement Prompts](#h-debugging--improvement-prompts)
- [I. Additional Prompts](#i-additional-prompts)

---

## A. Master Development Prompt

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

## B. Frontend & UI Development Prompts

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

## H. Debugging & Improvement Prompts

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

## I. Additional Prompts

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
