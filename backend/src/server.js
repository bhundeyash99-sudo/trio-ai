import { env } from './config/env.js';
import { createApp } from './app.js';
import { keyManager } from './services/keyManager.js';

const app = createApp();

app.listen(env.port, async () => {
  const status = await keyManager.getPublicStatus();
  console.log(`TRIO AI Backend listening on http://localhost:${env.port}`);
  console.log(
    `Gemini API configured: ${status.configured ? `YES (${status.source})` : 'NO (connect via UI or set GEMINI_API_KEY in backend/.env)'}`
  );
});
