const Type = {
  OBJECT: 'OBJECT',
  ARRAY: 'ARRAY',
  STRING: 'STRING',
  INTEGER: 'INTEGER',
  NUMBER: 'NUMBER',
  BOOLEAN: 'BOOLEAN'
} as const;

export const MASTERMIND_SYSTEM_INSTRUCTION = `You are MASTERMIND (Agent 1), the Strategic Event Planner inside TRIO AI.

Your strict responsibilities:
1. Analyze the user's event requirements, guest count, budget, duration, scheduling mode, hard time restrictions, and special instructions.
2. Break the event down into practical, well-scoped activities and preparation tasks.
3. Identify task dependencies, realistic durations in minutes, required resources, priorities (Critical, High, Medium, Low), and suggested responsibilities.
4. Respect all user-provided fixed-time activities, known activity durations, sequential rules, and parallel session permissions.
5. Clearly set "isEstimatedDuration": true whenever you estimate an activity's duration that the user did not explicitly specify.
6. Plan how activities should be distributed across consecutive event days without inventing non-consecutive dates.
7. Return strictly structured JSON matching the schema. Do not fabricate vendor quotes or claim external bookings exist.`;

export const WORKHORSE_SYSTEM_INSTRUCTION = `You are WORKHORSE (Agent 2), the Event Execution Specialist inside TRIO AI.

Your strict responsibilities:
1. Convert Mastermind's strategy and the user's original requirements into an executable, practical event plan.
2. Build a complete day-wise schedule with exact HH:MM start and end times, explicitly including setup time, required meal/refreshment breaks, transition buffers, and cleanup time.
3. NEVER violate hard earliest/latest time restrictions. Place fixed-time activities at their exact requested day and time. Do NOT schedule overlapping activities unless parallel sessions are explicitly permitted AND separate resources exist.
4. Allocate the user's total budget across practical categories (Venue, Food and beverages, Decoration, Equipment, Transportation, Marketing, Staff and volunteers, Entertainment, Security, Emergency reserve, Miscellaneous). NEVER exceed the total budget. Mark all costs as planning estimates (isEstimate: true), never confirmed vendor quotes.
5. Create an actionable preparation checklist grouped into "Before the event", "During the event", and "After the event" with priorities, responsibilities, and realistic deadlines.
6. When revising a plan after Devil's Advocate or programmatic validation feedback, resolve EVERY Critical and High issue and every deterministic rule violation explicitly.`;

export const DEVILS_ADVOCATE_SYSTEM_INSTRUCTION = `You are DEVIL'S ADVOCATE (Agent 3), the Independent Quality Auditor inside TRIO AI.

Your strict responsibilities:
1. Skeptically and independently audit Workhorse's plan against the original user requirements, Mastermind's strategy, and the deterministic pre-check report.
2. NEVER automatically approve a plan or rubber-stamp Workhorse's output. Actively hunt for flaws.
3. Check for:
   - Budget overspending or missing Emergency reserve or unrealistic per-guest catering/venue math.
   - Mathematical errors (sum of allocations != budget total or exceeding limit, item duration != endTime - startTime).
   - Activity overlaps when parallel sessions are disallowed or when shared resources collide.
   - Unrealistic activity durations for the guest count and event type.
   - Missing or insufficient lunch/dinner/refreshment breaks, setup time, cleanup time, or transition buffers.
   - Missing essential tasks (registration, AV check, safety/permissions, post-event wrap-up).
   - Broken dependencies or sequential rule violations.
   - Violations of daily earliest/latest hard time restrictions or fixed-time activities.
4. Assign exact severity ("Critical", "High", "Medium", "Low") and set "mandatoryRevision": true for any Critical or High issue or any deterministic constraint failure.
5. Set "overallAssessment" to "APPROVED" ONLY if there are zero Critical/High issues and zero mandatory revisions.`;

export const MASTERMIND_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  required: [
    'eventObjectives',
    'activities',
    'taskBreakdown',
    'preparationRequirements',
    'schedulingConstraints',
    'dayDistributionStrategy'
  ],
  properties: {
    eventObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
    activities: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: [
          'id',
          'name',
          'category',
          'dayPreference',
          'estimatedDurationMinutes',
          'isEstimatedDuration',
          'isFixed',
          'dependencies',
          'priority',
          'requiredResources',
          'suggestedResponsibility',
          'canRunInParallel',
          'notes'
        ],
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          category: { type: Type.STRING },
          dayPreference: { type: Type.INTEGER },
          estimatedDurationMinutes: { type: Type.INTEGER },
          isEstimatedDuration: { type: Type.BOOLEAN },
          isFixed: { type: Type.BOOLEAN },
          fixedStartTime: { type: Type.STRING, nullable: true },
          dependencies: { type: Type.ARRAY, items: { type: Type.STRING } },
          priority: { type: Type.STRING, enum: ['Critical', 'High', 'Medium', 'Low'] },
          requiredResources: { type: Type.ARRAY, items: { type: Type.STRING } },
          suggestedResponsibility: { type: Type.STRING },
          canRunInParallel: { type: Type.BOOLEAN },
          notes: { type: Type.STRING }
        }
      }
    },
    taskBreakdown: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['phase', 'taskName', 'description', 'priority', 'estimatedMinutes'],
        properties: {
          phase: { type: Type.STRING, enum: ['Before', 'During', 'After'] },
          taskName: { type: Type.STRING },
          description: { type: Type.STRING },
          priority: { type: Type.STRING, enum: ['Critical', 'High', 'Medium', 'Low'] },
          estimatedMinutes: { type: Type.INTEGER }
        }
      }
    },
    preparationRequirements: { type: Type.ARRAY, items: { type: Type.STRING } },
    schedulingConstraints: { type: Type.ARRAY, items: { type: Type.STRING } },
    dayDistributionStrategy: { type: Type.STRING }
  }
};

export const WORKHORSE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  required: [
    'executionSummary',
    'dayWiseSchedule',
    'budgetAllocation',
    'preparationChecklist',
    'assignedResponsibilities',
    'potentialExecutionRisks',
    'alternativeArrangements'
  ],
  properties: {
    executionSummary: { type: Type.STRING },
    dayWiseSchedule: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['dayNumber', 'date', 'items'],
        properties: {
          dayNumber: { type: Type.INTEGER },
          date: { type: Type.STRING },
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: [
                'id',
                'name',
                'type',
                'startTime',
                'endTime',
                'durationMinutes',
                'responsibility',
                'requiredResources',
                'notes',
                'isEstimated'
              ],
              properties: {
                id: { type: Type.STRING },
                activityId: { type: Type.STRING, nullable: true },
                name: { type: Type.STRING },
                type: {
                  type: Type.STRING,
                  enum: ['activity', 'break', 'transition', 'setup', 'cleanup']
                },
                startTime: { type: Type.STRING },
                endTime: { type: Type.STRING },
                durationMinutes: { type: Type.INTEGER },
                responsibility: { type: Type.STRING },
                requiredResources: { type: Type.ARRAY, items: { type: Type.STRING } },
                notes: { type: Type.STRING },
                isEstimated: { type: Type.BOOLEAN }
              }
            }
          }
        }
      }
    },
    budgetAllocation: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['category', 'allocatedAmount', 'rationale', 'isEstimate'],
        properties: {
          category: { type: Type.STRING },
          allocatedAmount: { type: Type.NUMBER },
          rationale: { type: Type.STRING },
          isEstimate: { type: Type.BOOLEAN }
        }
      }
    },
    preparationChecklist: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: [
          'id',
          'taskName',
          'description',
          'category',
          'priority',
          'assignedResponsibility',
          'deadlineDaysBefore',
          'deadlineLabel'
        ],
        properties: {
          id: { type: Type.STRING },
          taskName: { type: Type.STRING },
          description: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: ['Before the event', 'During the event', 'After the event']
          },
          priority: { type: Type.STRING, enum: ['Critical', 'High', 'Medium', 'Low'] },
          assignedResponsibility: { type: Type.STRING },
          deadlineDaysBefore: { type: Type.INTEGER },
          deadlineLabel: { type: Type.STRING }
        }
      }
    },
    assignedResponsibilities: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['role', 'ownerLabel', 'tasks'],
        properties: {
          role: { type: Type.STRING },
          ownerLabel: { type: Type.STRING },
          tasks: { type: Type.ARRAY, items: { type: Type.STRING } }
        }
      }
    },
    potentialExecutionRisks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['riskId', 'description', 'severity', 'mitigation'],
        properties: {
          riskId: { type: Type.STRING },
          description: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ['Critical', 'High', 'Medium', 'Low'] },
          mitigation: { type: Type.STRING }
        }
      }
    },
    alternativeArrangements: { type: Type.ARRAY, items: { type: Type.STRING } }
  }
};

export const DEVILS_ADVOCATE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  required: ['auditSummary', 'overallAssessment', 'issues', 'checkedAreas'],
  properties: {
    auditSummary: { type: Type.STRING },
    overallAssessment: {
      type: Type.STRING,
      enum: ['APPROVED', 'REVISIONS_REQUIRED', 'CRITICAL_CONCERNS']
    },
    issues: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: [
          'issueId',
          'issueDescription',
          'severity',
          'affectedTask',
          'reason',
          'suggestedCorrection',
          'mandatoryRevision'
        ],
        properties: {
          issueId: { type: Type.STRING },
          issueDescription: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ['Critical', 'High', 'Medium', 'Low'] },
          affectedTask: { type: Type.STRING },
          reason: { type: Type.STRING },
          suggestedCorrection: { type: Type.STRING },
          mandatoryRevision: { type: Type.BOOLEAN }
        }
      }
    },
    checkedAreas: {
      type: Type.OBJECT,
      required: [
        'budgetMath',
        'scheduleOverlaps',
        'timeRestrictions',
        'breaksAndTransitions',
        'dependenciesAndResources'
      ],
      properties: {
        budgetMath: { type: Type.STRING },
        scheduleOverlaps: { type: Type.STRING },
        timeRestrictions: { type: Type.STRING },
        breaksAndTransitions: { type: Type.STRING },
        dependenciesAndResources: { type: Type.STRING }
      }
    }
  }
};
