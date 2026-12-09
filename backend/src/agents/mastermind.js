import {
  MASTERMIND_RESPONSE_SCHEMA,
  MASTERMIND_SYSTEM_INSTRUCTION
} from '../prompts/agentPrompts.js';
import { mastermindOutputSchema } from '../schemas/agentOutputSchemas.js';
import { generateStructuredAgentResponse } from '../services/geminiService.js';

export async function runMastermind(
  normalizedInput,
  llmGenerate = generateStructuredAgentResponse,
  authContext = {}
) {
  const userPrompt = `Plan the strategy and breakdown for this event:
${JSON.stringify(normalizedInput, null, 2)}

Requirements:
- Distribute activities across consecutive days (${normalizedInput.eventDates.join(', ')}).
- Include every fixed activity from fixedActivities as an activity with isFixed=true and fixedStartTime set.
- Respect knownActivityDurations exactly (with isEstimatedDuration=false) and mark AI-estimated durations with isEstimatedDuration=true.
- Respect sequentialRules in dependencies.`;

  const result = await llmGenerate({
    agentName: 'MASTERMIND',
    systemInstruction: MASTERMIND_SYSTEM_INSTRUCTION,
    userPrompt,
    responseSchema: MASTERMIND_RESPONSE_SCHEMA,
    zodSchema: mastermindOutputSchema,
    temperature: 0.25,
    ...authContext
  });

  return result;
}
