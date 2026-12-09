import {
  WORKHORSE_RESPONSE_SCHEMA,
  WORKHORSE_SYSTEM_INSTRUCTION
} from '../prompts/agentPrompts.js';
import { workhorseOutputSchema } from '../schemas/agentOutputSchemas.js';
import { generateStructuredAgentResponse } from '../services/geminiService.js';

export async function runWorkhorse(
  {
    normalizedInput,
    mastermindOutput,
    scheduleBlueprint,
    previousWorkhorseOutput = null,
    devilsAdvocateFeedback = null,
    programmaticErrors = [],
    userRevisionInstructions = null,
    cycle = 0
  },
  llmGenerate = generateStructuredAgentResponse,
  authContext = {}
) {
  const isRevision = cycle > 0 || Boolean(userRevisionInstructions);

  const userPrompt = `Create ${isRevision ? 'a REVISED' : 'the'} complete execution plan for this event.

ORIGINAL USER REQUIREMENTS:
${JSON.stringify(normalizedInput)}

MASTERMIND STRATEGIC BREAKDOWN:
${JSON.stringify(mastermindOutput)}

DETERMINISTIC SCHEDULE REFERENCE (Option A adheres to user's requested duration/windows):
${JSON.stringify(scheduleBlueprint)}

${
  isRevision
    ? `PREVIOUS WORKHORSE PLAN:
${JSON.stringify(previousWorkhorseOutput)}

DEVIL'S ADVOCATE FINDINGS TO RESOLVE:
${JSON.stringify(devilsAdvocateFeedback)}

PROGRAMMATIC VALIDATION ERRORS THAT MUST BE FIXED:
${JSON.stringify(programmaticErrors)}

${userRevisionInstructions ? `ADDITIONAL USER REVISION REQUEST:\n${userRevisionInstructions}` : ''}`
    : ''
}

MANDATORY EXECUTION RULES:
- Use exact consecutive dates: ${normalizedInput.eventDates.join(', ')}.
- Ensure every schedule item has valid HH:MM startTime and endTime with durationMinutes = end - start.
- Never violate daily earliestPermittedStart / latestPermittedFinish hard limits.
- Never exceed totalBudget (${normalizedInput.totalBudget} ${normalizedInput.currency}). Include an Emergency reserve (at least 5-8%).
- Include setup, cleanup, required breaks (lunch/dinner/refreshments), and transition buffers.
- Mark all costs as estimates (isEstimate: true).`;

  const result = await llmGenerate({
    agentName: 'WORKHORSE',
    systemInstruction: WORKHORSE_SYSTEM_INSTRUCTION,
    userPrompt,
    responseSchema: WORKHORSE_RESPONSE_SCHEMA,
    zodSchema: workhorseOutputSchema,
    temperature: 0.2,
    ...authContext
  });

  return result;
}
