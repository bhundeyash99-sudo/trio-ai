import { z } from 'zod';

export const mastermindOutputSchema = z.object({
  eventObjectives: z.array(z.string().min(1)).min(1),
  activities: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        category: z.string().default('General'),
        dayPreference: z.number().int().min(1).max(14).default(1),
        estimatedDurationMinutes: z.number().int().min(5).max(720),
        isEstimatedDuration: z.boolean().default(true),
        isFixed: z.boolean().default(false),
        fixedStartTime: z.string().nullable().optional().default(null),
        dependencies: z.array(z.string()).default([]),
        priority: z.enum(['Critical', 'High', 'Medium', 'Low']).default('Medium'),
        requiredResources: z.array(z.string()).default([]),
        suggestedResponsibility: z.string().default('Event Coordinator'),
        canRunInParallel: z.boolean().default(false),
        notes: z.string().default('')
      })
    )
    .min(1),
  taskBreakdown: z
    .array(
      z.object({
        phase: z.enum(['Before', 'During', 'After']).default('Before'),
        taskName: z.string().min(1),
        description: z.string().default(''),
        priority: z.enum(['Critical', 'High', 'Medium', 'Low']).default('Medium'),
        estimatedMinutes: z.number().int().min(5).max(1440).default(30)
      })
    )
    .default([]),
  preparationRequirements: z.array(z.string()).default([]),
  schedulingConstraints: z.array(z.string()).default([]),
  dayDistributionStrategy: z.string().default('')
});

export const workhorseScheduleItemSchema = z.object({
  id: z.string().min(1),
  activityId: z.string().nullable().optional().default(null),
  name: z.string().min(1),
  type: z.enum(['activity', 'break', 'transition', 'setup', 'cleanup']).default('activity'),
  startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  durationMinutes: z.number().int().min(1).max(720),
  responsibility: z.string().default('Event Team'),
  requiredResources: z.array(z.string()).default([]),
  notes: z.string().default(''),
  isEstimated: z.boolean().default(true)
});

export const workhorseOutputSchema = z.object({
  executionSummary: z.string().default(''),
  dayWiseSchedule: z
    .array(
      z.object({
        dayNumber: z.number().int().min(1).max(14),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        items: z.array(workhorseScheduleItemSchema)
      })
    )
    .min(1),
  budgetAllocation: z
    .array(
      z.object({
        category: z.string().min(1),
        allocatedAmount: z.number().nonnegative(),
        rationale: z.string().default(''),
        isEstimate: z.boolean().default(true)
      })
    )
    .min(1),
  preparationChecklist: z
    .array(
      z.object({
        id: z.string().min(1),
        taskName: z.string().min(1),
        description: z.string().default(''),
        category: z
          .enum(['Before the event', 'During the event', 'After the event'])
          .default('Before the event'),
        priority: z.enum(['Critical', 'High', 'Medium', 'Low']).default('Medium'),
        assignedResponsibility: z.string().default('Operations Lead'),
        deadlineDaysBefore: z.number().int().min(-7).max(180).default(3),
        deadlineLabel: z.string().default('3 days before event')
      })
    )
    .default([]),
  assignedResponsibilities: z
    .array(
      z.object({
        role: z.string().min(1),
        ownerLabel: z.string().default('TBD'),
        tasks: z.array(z.string()).default([])
      })
    )
    .default([]),
  potentialExecutionRisks: z
    .array(
      z.object({
        riskId: z.string().min(1),
        description: z.string().min(1),
        severity: z.enum(['Critical', 'High', 'Medium', 'Low']).default('Medium'),
        mitigation: z.string().default('')
      })
    )
    .default([]),
  alternativeArrangements: z.array(z.string()).default([])
});

export const devilsAdvocateIssueSchema = z.object({
  issueId: z.string().min(1),
  issueDescription: z.string().min(1),
  severity: z.enum(['Critical', 'High', 'Medium', 'Low']),
  affectedTask: z.string().default('General Schedule / Budget'),
  reason: z.string().min(1),
  suggestedCorrection: z.string().min(1),
  mandatoryRevision: z.boolean()
});

export const devilsAdvocateOutputSchema = z.object({
  auditSummary: z.string().min(1),
  overallAssessment: z.enum(['APPROVED', 'REVISIONS_REQUIRED', 'CRITICAL_CONCERNS']),
  issues: z.array(devilsAdvocateIssueSchema).default([]),
  checkedAreas: z
    .object({
      budgetMath: z.string().default('Checked'),
      scheduleOverlaps: z.string().default('Checked'),
      timeRestrictions: z.string().default('Checked'),
      breaksAndTransitions: z.string().default('Checked'),
      dependenciesAndResources: z.string().default('Checked')
    })
    .optional()
});
