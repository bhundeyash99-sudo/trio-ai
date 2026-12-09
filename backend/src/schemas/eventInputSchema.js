import { z } from 'zod';
import { computeConsecutiveDates, parseTimeToMinutes } from '../engines/timeUtils.js';

export const EVENT_TYPES = [
  'College Fest',
  'Birthday',
  'Workshop',
  'Conference',
  'Seminar',
  'Hackathon',
  'Wedding',
  'Corporate Event',
  'Concert',
  'Other'
];

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'];

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const timeString = z.string().regex(timeRegex, 'Time must be in HH:MM (24-hour) format');
const optionalTimeString = z
  .union([timeString, z.literal(''), z.null(), z.undefined()])
  .transform((val) => (val && val.length > 0 ? val : undefined));

export const dayRestrictionSchema = z.object({
  dayNumber: z.coerce.number().int().min(1).max(14),
  date: z.string().regex(dateRegex).optional(),
  earliestPermittedStart: timeString,
  latestPermittedFinish: timeString,
  preferredStartTime: optionalTimeString,
  preferredEndTime: optionalTimeString,
  preferredTimingsFlexible: z.boolean().optional()
});

export const fixedActivitySchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, 'Activity name is required').max(120),
  dayNumber: z.coerce.number().int().min(1).max(14).default(1),
  startTime: timeString,
  durationMinutes: z.coerce.number().int().min(5).max(720),
  requiredResources: z.array(z.string().trim().min(1)).optional().default([]),
  notes: z.string().max(300).optional().default('')
});

export const knownDurationSchema = z.object({
  activityName: z.string().trim().min(1).max(120),
  durationMinutes: z.coerce.number().int().min(5).max(720)
});

export const sequentialRuleSchema = z.object({
  beforeActivity: z.string().trim().min(1).max(120),
  afterActivity: z.string().trim().min(1).max(120)
});

export const eventInputSchema = z
  .object({
    // Step 1: Basic Info
    eventName: z.string().trim().min(2, 'Event name must be at least 2 characters').max(120),
    eventType: z.enum(EVENT_TYPES),
    startDate: z.string().regex(dateRegex, 'Start date must be YYYY-MM-DD'),
    guestCount: z.coerce.number().int().min(1, 'At least 1 guest required').max(1000000),
    totalBudget: z.coerce.number().positive('Total budget must be greater than 0').max(1000000000),
    currency: z.enum(CURRENCIES).default('INR'),

    // Step 2: Event Duration
    durationDays: z.coerce.number().int().min(1).max(14).default(1),

    // Step 3: Scheduling Preference
    schedulingMode: z.enum(['USER_DEFINED', 'TRIO_OPTIMIZED']).default('TRIO_OPTIMIZED'),
    preferredStartTime: optionalTimeString,
    preferredEndTime: optionalTimeString,
    preferredTimingsFlexible: z.boolean().default(true),
    earliestPermittedStart: timeString.default('07:00'),
    latestPermittedFinish: timeString.default('22:00'),
    dayRestrictions: z.array(dayRestrictionSchema).optional().default([]),

    // Step 4: Additional Requirements
    guestArrivalTime: optionalTimeString,
    actualEventStartTime: optionalTimeString,
    fixedActivities: z.array(fixedActivitySchema).optional().default([]),
    knownActivityDurations: z.array(knownDurationSchema).optional().default([]),
    requireLunchBreak: z.boolean().default(true),
    lunchBreakMinutes: z.coerce.number().int().min(15).max(180).default(45),
    requireDinnerBreak: z.boolean().default(false),
    dinnerBreakMinutes: z.coerce.number().int().min(15).max(180).default(60),
    requireRefreshmentBreaks: z.boolean().default(true),
    refreshmentBreakMinutes: z.coerce.number().int().min(10).max(60).default(15),
    setupTimeMinutes: z.coerce.number().int().min(0).max(360).default(30),
    cleanupTimeMinutes: z.coerce.number().int().min(0).max(360).default(30),
    minTransitionMinutes: z.coerce.number().int().min(0).max(120).default(10),
    sequentialRules: z.array(sequentialRuleSchema).optional().default([]),
    allowParallelSessions: z.boolean().default(false),
    availableParallelTracks: z.coerce.number().int().min(1).max(20).default(1),
    availableResources: z.array(z.string().trim().min(1)).optional().default([]),
    venueRestrictions: z.string().max(1000).optional().default(''),
    specialRequirements: z.string().max(2000).optional().default('')
  })
  .superRefine((data, ctx) => {
    const earliest = parseTimeToMinutes(data.earliestPermittedStart);
    const latest = parseTimeToMinutes(data.latestPermittedFinish);
    if (earliest !== null && latest !== null && latest <= earliest) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['latestPermittedFinish'],
        message: 'Latest permitted finish must be after earliest permitted start'
      });
    }

    if (data.schedulingMode === 'USER_DEFINED') {
      if (!data.preferredStartTime || !data.preferredEndTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['preferredStartTime'],
          message: 'Preferred start and finish times are required in User-Defined timing mode'
        });
      } else {
        const pStart = parseTimeToMinutes(data.preferredStartTime);
        const pEnd = parseTimeToMinutes(data.preferredEndTime);
        if (pEnd <= pStart) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['preferredEndTime'],
            message: 'Preferred finish time must be after preferred start time'
          });
        }
        if (earliest !== null && pStart < earliest) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['preferredStartTime'],
            message: 'Preferred start time cannot be earlier than earliest permitted start'
          });
        }
        if (latest !== null && pEnd > latest) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['preferredEndTime'],
            message: 'Preferred finish time cannot be later than latest permitted finish'
          });
        }
      }
    }

    for (const dr of data.dayRestrictions || []) {
      if (dr.dayNumber > data.durationDays) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['dayRestrictions'],
          message: `Day ${dr.dayNumber} restriction exceeds duration (${data.durationDays} days)`
        });
      }
      const dEarliest = parseTimeToMinutes(dr.earliestPermittedStart);
      const dLatest = parseTimeToMinutes(dr.latestPermittedFinish);
      if (dLatest <= dEarliest) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['dayRestrictions'],
          message: `Day ${dr.dayNumber} latest permitted finish must be after earliest permitted start`
        });
      }
    }

    for (const fa of data.fixedActivities || []) {
      if (fa.dayNumber > data.durationDays) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['fixedActivities'],
          message: `Fixed activity "${fa.name}" is on Day ${fa.dayNumber}, which exceeds event duration`
        });
      }
    }
  });

export function normalizeEventInput(parsedInput) {
  const eventDates = computeConsecutiveDates(parsedInput.startDate, parsedInput.durationDays);
  const dayRestrictionsMap = new Map(
    (parsedInput.dayRestrictions || []).map((d) => [d.dayNumber, d])
  );

  const normalizedDayWindows = eventDates.map((date, idx) => {
    const dayNumber = idx + 1;
    const override = dayRestrictionsMap.get(dayNumber);
    return {
      dayNumber,
      date,
      earliestPermittedStart:
        override?.earliestPermittedStart || parsedInput.earliestPermittedStart,
      latestPermittedFinish:
        override?.latestPermittedFinish || parsedInput.latestPermittedFinish,
      preferredStartTime:
        override?.preferredStartTime ?? parsedInput.preferredStartTime ?? null,
      preferredEndTime:
        override?.preferredEndTime ?? parsedInput.preferredEndTime ?? null,
      preferredTimingsFlexible:
        override?.preferredTimingsFlexible ?? parsedInput.preferredTimingsFlexible
    };
  });

  return {
    ...parsedInput,
    eventDates,
    normalizedDayWindows
  };
}
