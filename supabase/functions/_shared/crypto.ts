/**
 * AES-256-GCM encryption/decryption using Web Crypto API (Deno & Node 20+ compatible).
 * Wire-compatible with Node backend KeyManager payloads (`{ algorithm, iv, tag, ciphertext }`)
 * using SHA-256(KEY_ENCRYPTION_SECRET) so existing encrypted keys remain decryptable.
 */

export interface EncryptedKeyPayload {
  algorithm: 'aes-256-gcm';
  iv: string;
  tag: string;
  ciphertext: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(encryptionSecret: string): Promise<CryptoKey> {
  if (!encryptionSecret || encryptionSecret.trim().length < 16) {
    throw new Error('KEY_ENCRYPTION_SECRET (at least 16 chars) is required.');
  }
  const encoded = new TextEncoder().encode(encryptionSecret.trim());
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt'
  ]);
}

export async function encryptApiKey(
  plaintext: string,
  encryptionSecret: string
): Promise<EncryptedKeyPayload> {
  const key = await deriveAesKey(encryptionSecret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);

  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, tagLength: 128 },
    key,
    encoded
  );
  const combined = new Uint8Array(encryptedBuffer);
  const tagStart = combined.length - 16;
  const ciphertext = combined.slice(0, tagStart);
  const tag = combined.slice(tagStart);

  return {
    algorithm: 'aes-256-gcm',
    iv: bytesToBase64(iv),
    tag: bytesToBase64(tag),
    ciphertext: bytesToBase64(ciphertext)
  };
}

export async function decryptApiKey(
  payload: EncryptedKeyPayload,
  encryptionSecret: string
): Promise<string> {
  const key = await deriveAesKey(encryptionSecret);
  const iv = base64ToBytes(payload.iv);
  const ciphertext = base64ToBytes(payload.ciphertext);
  const tag = base64ToBytes(payload.tag);

  const combined = new Uint8Array(ciphertext.length + tag.length);
  combined.set(ciphertext, 0);
  combined.set(tag, ciphertext.length);

  const decryptedBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, tagLength: 128 },
    key,
    combined
  );
  return new TextDecoder().decode(decryptedBuffer);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
