import { env } from './config/env.js';
import { createApp } from './app.js';
import { keyManager } from './services/keyManager.js';
import { closeDatabase, initDatabase } from './storage/postgres.js';

async function startServer() {
  const dbInfo = await initDatabase();
  const app = createApp();

  const server = app.listen(env.port, env.host, async () => {
    const status = await keyManager.getPublicStatus();
    const publicOrigin = env.railwayPublicDomain
      ? `https://${env.railwayPublicDomain}`
      : `http://${env.host}:${env.port}`;

    console.log(`TRIO AI Backend listening on ${publicOrigin} (port ${env.port})`);
    console.log(`Storage engine: ${dbInfo.mode}`);
    console.log(
      `Gemini API configured: ${status.configured ? `YES (${status.source})` : 'NO (connect via UI or set GEMINI_API_KEY)'}`
    );
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Server] Received ${signal}, shutting down gracefully...`);

    const forceTimer = setTimeout(() => {
      console.error('[Server] Forced exit after shutdown timeout');
      process.exit(1);
    }, 10000);
    forceTimer.unref();

    server.close(async (err) => {
      if (err) {
        console.error('[Server] Error closing HTTP server:', err.message);
      }
      try {
        await closeDatabase();
      } catch (dbErr) {
        console.error('[Server] Error closing database pool:', dbErr.message);
      }
      clearTimeout(forceTimer);
      process.exit(err ? 1 : 0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('[Server] Fatal startup failure:', err);
  process.exit(1);
});
