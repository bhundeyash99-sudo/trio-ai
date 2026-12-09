import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { KeyManager, AI_CONNECTION_STATUS, maskApiKey } from '../src/services/keyManager.js';
import { classifyGeminiError, testGeminiApiKey } from '../src/services/geminiService.js';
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
    enableRateLimit: false
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  return {
    baseUrl,
    keysPath,
    keyManager,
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

  const { baseUrl, close } = await setupEphemeralServer({ testKeyFn: stubTestKey });

  try {
    // 1. Initial status
    const initRes = await fetch(`${baseUrl}/ai/status`);
    const initBody = await initRes.json();
    assert.equal(initRes.status, 200);
    if (initBody.source === 'none') {
      assert.equal(initBody.configured, false);
      assert.equal(initBody.status, 'not_configured');
    }

    // 2. Reject invalid key without saving
    const badRes = await fetch(`${baseUrl}/ai/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: invalidKey })
    });
    const badBody = await badRes.json();
    assert.equal(badRes.status, 400);
    assert.equal(badBody.saved, false);
    assert.equal(badBody.status, 'invalid_key');

    // 3. Save valid key and verify response never contains raw key
    const saveRes = await fetch(`${baseUrl}/ai/key`, {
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
    const testSavedRes = await fetch(`${baseUrl}/ai/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    const testSavedBody = await testSavedRes.json();
    assert.equal(testSavedRes.status, 200);
    assert.equal(testSavedBody.ok, true);
    assert.equal(JSON.stringify(testSavedBody).includes(validKey), false);

    // 5. Replace key
    const replaceRes = await fetch(`${baseUrl}/ai/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: replacementKey })
    });
    const replaceBody = await replaceRes.json();
    assert.equal(replaceRes.status, 200);
    assert.equal(replaceBody.maskedKey, maskApiKey(replacementKey));
    assert.equal(JSON.stringify(replaceBody).includes(replacementKey), false);

    // 6. Update model preferences across the 3 supported models
    const modRes = await fetch(`${baseUrl}/ai/models`, {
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
    const delRes = await fetch(`${baseUrl}/ai/key`, { method: 'DELETE' });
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
