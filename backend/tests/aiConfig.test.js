import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { z } from 'zod';
import { KeyManager, AI_CONNECTION_STATUS, maskApiKey } from '../src/services/keyManager.js';
import {
  classifyGeminiError,
  generateStructuredAgentResponse,
  testGeminiApiKey
} from '../src/services/geminiService.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { env } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { EventStore } from '../src/storage/eventStore.js';

async function setupEphemeralServer({ testKeyFn } = {}) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trio-ai-key-test-'));
  const keysPath = path.join(tmpDir, 'ai-keys.json');
  const masterKeyPath = path.join(tmpDir, '.master.key');
  const keyManager = new KeyManager({
    keysFilePath: keysPath,
    masterKeyPath,
    encryptionSecret: 'test-encryption-secret-at-least-32-chars'
  });
  const store = new EventStore(path.join(tmpDir, 'events.json'));

  const app = createApp({
    store,
    keyManager,
    testKeyFn,
    enableRateLimit: false,
    verifyIdToken: async (token) => ({
      uid: token || 'test-user-a',
      email: 'test@example.com',
      email_verified: true
    })
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  const authFetch = (url, init = {}) =>
    fetch(url, {
      ...init,
      headers: {
        Authorization: 'Bearer test-user-a',
        ...(init.headers || {})
      }
    });

  return {
    baseUrl,
    keysPath,
    keyManager,
    authFetch,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  };
}

test('KeyManager encrypts API key at rest and never stores or returns plaintext', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trio-km-'));
  const keysPath = path.join(tmpDir, 'ai-keys.json');
  const km = new KeyManager({
    keysFilePath: keysPath,
    masterKeyPath: path.join(tmpDir, '.master.key'),
    encryptionSecret: 'super-strong-backend-secret-for-tests'
  });

  const secretKey = 'AIzaSyTestSecretKeyValue1234567890';
  try {
    const publicStatus = await km.saveUserKey('user-alpha', secretKey, {
      status: AI_CONNECTION_STATUS.CONNECTED
    });

    assert.equal(publicStatus.configured, true);
    assert.equal(publicStatus.maskedKey, 'AIza••••••••7890');
    assert.equal(JSON.stringify(publicStatus).includes(secretKey), false);

    // Verify encrypted file on disk does NOT contain plaintext API key
    const diskRaw = await fs.readFile(keysPath, 'utf-8');
    assert.equal(diskRaw.includes(secretKey), false);
    assert.ok(diskRaw.includes('aes-256-gcm'));

    // Multi-user isolation: user-beta cannot read user-alpha's key
    const alphaActive = await km.getActiveApiKey('user-alpha');
    const betaActive = await km.getActiveApiKey('user-beta');
    assert.equal(alphaActive.apiKey, secretKey);
    assert.notEqual(betaActive.apiKey, secretKey);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('AI config routes validate, save, mask, test, update, and remove Gemini API key securely', async () => {
  const validKey = 'AIzaSyValidUserKeyExample99887766';
  const replacementKey = 'AIzaSyReplacementKeyExample554433';
  const invalidKey = 'AIzaSyInvalidKeyExample00000000';

  const stubTestKey = async ({ apiKey, model = 'gemini-3.8-flash' }) => {
    if (apiKey === invalidKey) {
      return {
        ok: false,
        status: AI_CONNECTION_STATUS.INVALID_KEY,
        code: 'INVALID_API_KEY',
        message: 'The provided Gemini API key is invalid or lacks permission.',
        model,
        checkedAt: new Date().toISOString()
      };
    }
    return {
      ok: true,
      status: AI_CONNECTION_STATUS.CONNECTED,
      code: 'CONNECTED',
      message: `Connected to Google Gemini (${model}).`,
      model,
      checkedAt: new Date().toISOString()
    };
  };

  const { baseUrl, authFetch, close } = await setupEphemeralServer({ testKeyFn: stubTestKey });

  try {
    // 1. Initial status
    const initRes = await authFetch(`${baseUrl}/ai/status`);
    const initBody = await initRes.json();
    assert.equal(initRes.status, 200);
    if (initBody.source === 'none') {
      assert.equal(initBody.configured, false);
      assert.equal(initBody.status, 'not_configured');
    }

    // 2. Reject invalid key without saving
    const badRes = await authFetch(`${baseUrl}/ai/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: invalidKey })
    });
    const badBody = await badRes.json();
    assert.equal(badRes.status, 400);
    assert.equal(badBody.saved, false);
    assert.equal(badBody.status, 'invalid_key');

    // 3. Save valid key and verify response never contains raw key
    const saveRes = await authFetch(`${baseUrl}/ai/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: validKey })
    });
    const saveBody = await saveRes.json();
    assert.equal(saveRes.status, 200);
    assert.equal(saveBody.saved, true);
    assert.equal(saveBody.configured, true);
    assert.equal(saveBody.status, 'connected');
    assert.equal(saveBody.maskedKey, maskApiKey(validKey));
    assert.equal(JSON.stringify(saveBody).includes(validKey), false);

    // 4. Test saved connection without sending key in body
    const testSavedRes = await authFetch(`${baseUrl}/ai/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    const testSavedBody = await testSavedRes.json();
    assert.equal(testSavedRes.status, 200);
    assert.equal(testSavedBody.ok, true);
    assert.equal(JSON.stringify(testSavedBody).includes(validKey), false);

    // 5. Replace key
    const replaceRes = await authFetch(`${baseUrl}/ai/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: replacementKey })
    });
    const replaceBody = await replaceRes.json();
    assert.equal(replaceRes.status, 200);
    assert.equal(replaceBody.maskedKey, maskApiKey(replacementKey));
    assert.equal(JSON.stringify(replaceBody).includes(replacementKey), false);

    // 6. Update model preferences across the 3 supported models
    const modRes = await authFetch(`${baseUrl}/ai/models`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        defaultModel: 'gemini-3.5-flash-lite',
        agentModels: {
          mastermind: 'gemini-4-hydrogen',
          workhorse: 'gemini-3.8-flash',
          devilsAdvocate: 'gemini-3.5-flash-lite'
        }
      })
    });
    const modBody = await modRes.json();
    assert.equal(modRes.status, 200);
    assert.equal(modBody.model, 'gemini-3.5-flash-lite');
    assert.equal(modBody.agentModels.mastermind, 'gemini-4-hydrogen');
    assert.equal(modBody.agentModels.workhorse, 'gemini-3.8-flash');
    assert.equal(modBody.agentModels.devilsAdvocate, 'gemini-3.5-flash-lite');

    // 7. Remove key
    const delRes = await authFetch(`${baseUrl}/ai/key`, { method: 'DELETE' });
    const delBody = await delRes.json();
    assert.equal(delRes.status, 200);
    assert.equal(delBody.removed, true);
  } finally {
    await close();
  }
});

test('classifyGeminiError redacts keys and classifies quota/network/invalid errors safely', async () => {
  const key = 'AIzaSySensitiveRawKeyMustBeRedacted';
  const quotaErr = classifyGeminiError(
    { status: 429, message: `RESOURCE_EXHAUSTED for ${key}` },
    key
  );
  assert.equal(quotaErr.status, AI_CONNECTION_STATUS.CONNECTION_FAILED);
  assert.equal(quotaErr.code, 'GEMINI_QUOTA_EXCEEDED');
  assert.equal(quotaErr.message.includes(key), false);

  const overloadErr = classifyGeminiError(
    { status: 503, message: 'This model is currently experiencing high demand. UNAVAILABLE' },
    key,
    'gemini-3.8-flash'
  );
  assert.equal(overloadErr.code, 'GEMINI_MODEL_OVERLOADED');
  assert.equal(overloadErr.httpStatus, 503);
  assert.ok(overloadErr.message.includes('gemini-3.8-flash'));

  const testRes = await testGeminiApiKey({
    apiKey: key,
    clientFactory: () => ({
      models: {
        generateContent: async () => {
          const e = new Error(`API_KEY_INVALID: bad key ${key}`);
          e.status = 400;
          throw e;
        }
      }
    })
  });
  assert.equal(testRes.ok, false);
  assert.equal(testRes.status, AI_CONNECTION_STATUS.INVALID_KEY);
  assert.equal(testRes.message.includes(key), false);
});

async function makeTestKeyManager(rawKey = 'AIzaSyTestStructuredAgentKey1234567890', userId = 'unit-test-uid') {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trio-gemini-unit-'));
  const manager = new KeyManager({
    keysFilePath: path.join(tmpDir, 'ai-keys.json'),
    masterKeyPath: path.join(tmpDir, '.master.key'),
    encryptionSecret: 'unit-test-encryption-secret-32-chars'
  });
  await manager.saveUserKey(userId, rawKey);
  return {
    userId,
    manager,
    cleanup: () => fs.rm(tmpDir, { recursive: true, force: true })
  };
}

test('generateStructuredAgentResponse retries malformed JSON and Zod schema errors before succeeding', async () => {
  const { manager, userId, cleanup } = await makeTestKeyManager();
  const sampleSchema = z.object({ title: z.string(), count: z.number().int().positive() });

  try {
    // 1. Malformed JSON on attempt 1 -> valid JSON on attempt 2
    let jsonCalls = 0;
    const jsonRes = await generateStructuredAgentResponse({
      agentName: 'MASTERMIND',
      systemInstruction: 'Plan event',
      userPrompt: 'Plan JSON',
      zodSchema: sampleSchema,
      model: 'gemini-3.8-flash',
      userId,
      manager,
      clientFactory: () => ({
        models: {
          generateContent: async () => {
            jsonCalls++;
            if (jsonCalls === 1) return { text: '{broken-json' };
            return { text: '```json\n{"title":"Retried Summit","count":2}\n```' };
          }
        }
      })
    });
    assert.equal(jsonCalls, 2);
    assert.equal(jsonRes.data.title, 'Retried Summit');
    assert.equal(jsonRes.attempt, 2);

    // 2. Schema failure on attempt 1 -> retry prompt includes validation error -> succeeds on attempt 2
    let schemaCalls = 0;
    let secondPrompt = '';
    const schemaRes = await generateStructuredAgentResponse({
      agentName: 'WORKHORSE',
      systemInstruction: 'Build schedule',
      userPrompt: 'Initial prompt',
      zodSchema: sampleSchema,
      model: 'gemini-3.8-flash',
      userId,
      manager,
      clientFactory: () => ({
        models: {
          generateContent: async ({ contents }) => {
            schemaCalls++;
            if (schemaCalls === 1) return { text: JSON.stringify({ title: 'Bad Count', count: -5 }) };
            secondPrompt = contents;
            return { text: JSON.stringify({ title: 'Fixed Plan', count: 3 }) };
          }
        }
      })
    });
    assert.equal(schemaCalls, 2);
    assert.ok(secondPrompt.includes('failed schema validation'));
    assert.equal(schemaRes.data.count, 3);
  } finally {
    await cleanup();
  }
});

test('generateStructuredAgentResponse handles 503 fallback, immediate invalid-key abort, and timeout without key leaks', async () => {
  const rawKey = 'AIzaSySecretKeyNeverLeakInErrors123456';
  const { manager, userId, cleanup } = await makeTestKeyManager(rawKey);
  const sampleSchema = z.object({ ok: z.boolean() });

  try {
    // 1. Primary 503 -> falls back to secondary model
    const attemptedModels = [];
    const fallbackRes = await generateStructuredAgentResponse({
      agentName: "DEVIL'S ADVOCATE",
      systemInstruction: 'Audit plan',
      userPrompt: 'Audit',
      zodSchema: sampleSchema,
      model: 'gemini-3.8-flash',
      fallbackModels: ['gemini-3.5-flash-lite'],
      userId,
      manager,
      clientFactory: () => ({
        models: {
          generateContent: async ({ model }) => {
            attemptedModels.push(model);
            if (model === 'gemini-3.8-flash') {
              const e = new Error('503 Service Unavailable - high demand');
              e.status = 503;
              throw e;
            }
            return { text: JSON.stringify({ ok: true }) };
          }
        }
      })
    });
    assert.deepEqual(attemptedModels, ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
    assert.equal(fallbackRes.modelUsed, 'gemini-3.5-flash-lite');
    assert.equal(fallbackRes.fallbackFrom, 'gemini-3.8-flash');

    // 2. Invalid key aborts immediately without trying fallback models and redacts raw key
    let invalidCalls = 0;
    await assert.rejects(
      () =>
        generateStructuredAgentResponse({
          agentName: 'WORKHORSE',
          systemInstruction: 'Execute',
          userPrompt: 'Run',
          zodSchema: sampleSchema,
          model: 'gemini-4-hydrogen',
          fallbackModels: ['gemini-3.8-flash'],
          userId,
          manager,
          clientFactory: () => ({
            models: {
              generateContent: async () => {
                invalidCalls++;
                const e = new Error(`API_KEY_INVALID for ${rawKey}`);
                e.status = 400;
                throw e;
              }
            }
          })
        }),
      (err) => {
        assert.equal(err.code, 'INVALID_API_KEY');
        assert.equal(err.message.includes(rawKey), false);
        return true;
      }
    );
    assert.equal(invalidCalls, 1);

    // 3. Request timeout aborts cleanly with GEMINI_TIMEOUT (504)
    await assert.rejects(
      () =>
        generateStructuredAgentResponse({
          agentName: 'MASTERMIND',
          systemInstruction: 'Plan',
          userPrompt: 'Run',
          zodSchema: sampleSchema,
          model: 'gemini-4-hydrogen',
          timeoutMsOverride: 30,
          userId,
          manager,
          clientFactory: () => ({
            models: {
              generateContent: async ({ config }) =>
                new Promise((_, reject) => {
                  config.abortSignal.addEventListener('abort', () => {
                    const abortErr = new Error(`Aborted request for ${rawKey}`);
                    abortErr.name = 'AbortError';
                    reject(abortErr);
                  });
                })
            }
          })
        }),
      (err) => {
        assert.equal(err.code, 'GEMINI_TIMEOUT');
        assert.equal(err.statusCode, 504);
        assert.equal(err.message.includes(rawKey), false);
        return true;
      }
    );
  } finally {
    await cleanup();
  }
});

test('errorHandler masks internal 500 details in production and redacts AIza secrets', () => {
  const originalEnv = env.nodeEnv;
  const origConsoleError = console.error;
  console.error = () => {};

  const makeMockRes = () => {
    const out = { statusCode: 0, body: null };
    return {
      out,
      status(code) {
        out.statusCode = code;
        return this;
      },
      json(payload) {
        out.body = payload;
        return this;
      }
    };
  };

  try {
    env.nodeEnv = 'production';
    const resProd = makeMockRes();
    errorHandler(
      new Error('SQL panic AIzaSyLeakSecret987654321'),
      { method: 'GET', originalUrl: '/api/test' },
      resProd.out ? resProd : resProd,
      () => {}
    );
    assert.equal(resProd.out.statusCode, 500);
    assert.equal(resProd.out.body.error, 'Internal server error');
    assert.equal(JSON.stringify(resProd.out.body).includes('AIza'), false);

    // Client-exposed error (status < 500) preserves message with secret redacted
    const resClient = makeMockRes();
    const badReq = new Error('Rejected key AIzaSyLeakSecret987654321');
    badReq.statusCode = 400;
    errorHandler(badReq, { method: 'POST', originalUrl: '/api/test' }, resClient, () => {});
    assert.equal(resClient.out.statusCode, 400);
    assert.equal(resClient.out.body.error, 'Rejected key [REDACTED]');
  } finally {
    env.nodeEnv = originalEnv;
    console.error = origConsoleError;
  }
});

test('POST /ai/test returns 200 diagnostic result on failed checks and defaults to gemini-4-hydrogen', async () => {
  if (!process.env.GEMINI_MODEL) {
    assert.equal(env.geminiModel, 'gemini-4-hydrogen');
  }
  if (!process.env.WORKHORSE_MODEL) {
    assert.equal(env.defaultAgentModels.workhorse, 'gemini-4-hydrogen');
  }

  const invalidKey = 'AIzaSyInvalidDiagnosticKey0000000';
  const validKey = 'AIzaSyValidDiagnosticKey111111111';

  const stubTestKey = async ({ apiKey, model }) => {
    if (apiKey === invalidKey) {
      return {
        ok: false,
        status: AI_CONNECTION_STATUS.INVALID_KEY,
        code: 'INVALID_API_KEY',
        message: 'The provided Gemini API key is invalid or lacks permission.',
        model,
        checkedAt: new Date().toISOString()
      };
    }
    return {
      ok: true,
      status: AI_CONNECTION_STATUS.CONNECTED,
      code: 'CONNECTED',
      message: `Connected to Google Gemini (${model}).`,
      model,
      checkedAt: new Date().toISOString()
    };
  };

  const { baseUrl, authFetch, close } = await setupEphemeralServer({ testKeyFn: stubTestKey });
  try {
    // 1. No key configured returns 200 with ok: false instead of 400 Bad Request
    const unconfiguredRes = await authFetch(`${baseUrl}/ai/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    const unconfiguredBody = await unconfiguredRes.json();
    assert.equal(unconfiguredRes.status, 200);
    assert.equal(unconfiguredBody.ok, false);
    assert.equal(unconfiguredBody.status, 'not_configured');

    // 2. Invalid key diagnostic returns 200 with ok: false and INVALID_API_KEY
    const badRes = await authFetch(`${baseUrl}/ai/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: invalidKey })
    });
    const badBody = await badRes.json();
    assert.equal(badRes.status, 200);
    assert.equal(badBody.ok, false);
    assert.equal(badBody.code, 'INVALID_API_KEY');

    // 3. Omitting model defaults to gemini-4-hydrogen
    const okRes = await authFetch(`${baseUrl}/ai/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: validKey })
    });
    const okBody = await okRes.json();
    assert.equal(okRes.status, 200);
    assert.equal(okBody.ok, true);
    assert.equal(okBody.model, 'gemini-4-hydrogen');
  } finally {
    await close();
  }
});

test('testGeminiApiKey falls back on unavailable model (404/503) without retrying invalid keys', async () => {
  const validKey = 'AIzaSyTestFallbackKeyValue1234567890';
  const attempted = [];

  const res = await testGeminiApiKey({
    apiKey: validKey,
    model: 'gemini-3.8-flash',
    clientFactory: () => ({
      models: {
        generateContent: async ({ model }) => {
          attempted.push(model);
          if (model === 'gemini-3.8-flash') {
            const err = new Error('Model is NOT_FOUND');
            err.status = 404;
            throw err;
          }
          return { text: 'OK' };
        }
      }
    })
  });

  assert.equal(res.ok, true);
  assert.deepEqual(attempted, ['gemini-3.8-flash', 'gemini-4-hydrogen']);
  assert.equal(res.model, 'gemini-4-hydrogen');
  assert.equal(res.fallbackFrom, 'gemini-3.8-flash');
});
