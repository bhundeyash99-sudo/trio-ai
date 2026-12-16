export interface GeminiModelInfo {
  id: string;
  label: string;
  description: string;
}

export const AVAILABLE_GEMINI_MODELS: GeminiModelInfo[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'Default high-capability reasoning for strategy, scheduling, and critical audits'
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    description: 'Fast, balanced reasoning and reliable structured execution'
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    description: 'Ultra-fast, lightweight model for rapid passes and checks'
  }
];

export const VALID_GEMINI_MODEL_IDS = AVAILABLE_GEMINI_MODELS.map((m) => m.id) as [
  string,
  ...string[]
];

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

export const DEFAULT_AGENT_MODELS = {
  mastermind: 'gemini-4-hydrogen',
  workhorse: 'gemini-4-hydrogen',
  devilsAdvocate: 'gemini-4-hydrogen'
};

export const AI_CONNECTION_STATUS = {
  NOT_CONFIGURED: 'not_configured',
  CONNECTED: 'connected',
  CONNECTION_FAILED: 'connection_failed',
  INVALID_KEY: 'invalid_key'
} as const;

export function isValidKeyShape(key: unknown): boolean {
  return Boolean(
    typeof key === 'string' &&
      key.trim().length >= 16 &&
      key.trim() !== 'your_gemini_api_key_here'
  );
}

export function maskApiKey(apiKey: string | null | undefined): string | null {
  if (!apiKey || typeof apiKey !== 'string') return null;
  const trimmed = apiKey.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••••••${trimmed.slice(-4)}`;
}
