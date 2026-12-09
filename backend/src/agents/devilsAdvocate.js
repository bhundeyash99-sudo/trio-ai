import {
  DEVILS_ADVOCATE_RESPONSE_SCHEMA,
  DEVILS_ADVOCATE_SYSTEM_INSTRUCTION
} from '../prompts/agentPrompts.js';
import { devilsAdvocateOutputSchema } from '../schemas/agentOutputSchemas.js';
import { generateStructuredAgentResponse } from '../services/geminiService.js';

export async function runDevilsAdvocate(
  {
    normalizedInput,
    mastermindOutput,
    workhorseOutput,
    programmaticScheduleCheck,
    programmaticBudgetCheck,
    cycle = 0
  },
  llmGenerate = generateStructuredAgentResponse,
  authContext = {}
) {
  const userPrompt = `Independently audit Workhorse's execution plan (Audit Cycle #${cycle + 1}).

ORIGINAL USER REQUIREMENTS:
${JSON.stringify(normalizedInput, null, 2)}

MASTERMIND STRATEGY:
${JSON.stringify(mastermindOutput, null, 2)}

WORKHORSE EXECUTION PLAN TO AUDIT:
${JSON.stringify(workhorseOutput, null, 2)}

DETERMINISTIC PRE-CHECK RESULTS:
Schedule Check: ${JSON.stringify(programmaticScheduleCheck, null, 2)}
Budget Check: ${JSON.stringify(programmaticBudgetCheck, null, 2)}

AUDIT INSTRUCTIONS:
- Verify all deterministic errors/warnings are captured as formal issues if unresolved.
- Inspect activity durations against guest count (${normalizedInput.guestCount}) and event type (${normalizedInput.eventType}).
- Verify fixed activities, breaks, setup, cleanup, transition gaps, dependencies, and budget sufficiency.
- Never rubber-stamp. Only return overallAssessment="APPROVED" if zero mandatory revisions remain.`;

  const result = await llmGenerate({
    agentName: "DEVIL'S ADVOCATE",
    systemInstruction: DEVILS_ADVOCATE_SYSTEM_INSTRUCTION,
    userPrompt,
    responseSchema: DEVILS_ADVOCATE_RESPONSE_SCHEMA,
    zodSchema: devilsAdvocateOutputSchema,
    temperature: 0.2,
    ...authContext
  });

  return result;
}
