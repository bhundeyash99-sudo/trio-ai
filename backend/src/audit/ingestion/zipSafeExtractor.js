import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

function findEocdOffset(buf) {
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      return i;
    }
  }
  return -1;
}

/**
 * Pure-Node safe ZIP extractor with strict protections against ZIP slips (path traversal),
 * symlinks, uncompressed size bombs, high compression ratio bombs, and entry-count floods.
 */
export async function extractZipBufferSafely(
  zipBuffer,
  destDir,
  {
    maxEntries = 3000,
    maxSingleFileBytes = 5 * 1024 * 1024,
    maxTotalUncompressedBytes = 40 * 1024 * 1024,
    maxCompressionRatio = 50
  } = {}
) {
  if (!Buffer.isBuffer(zipBuffer) || zipBuffer.length < 22) {
    const err = new Error('Invalid or empty ZIP archive.');
    err.code = 'INVALID_ZIP';
    err.statusCode = 400;
    throw err;
  }

  const eocdOffset = findEocdOffset(zipBuffer);
  if (eocdOffset === -1) {
    const err = new Error('Malformed ZIP archive (missing End of Central Directory).');
    err.code = 'INVALID_ZIP';
    err.statusCode = 400;
    throw err;
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const cdSize = zipBuffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries > maxEntries) {
    const err = new Error(`ZIP archive exceeds maximum allowed file entries (${maxEntries}).`);
    err.code = 'ZIP_BOMB_DETECTED';
    err.statusCode = 400;
    throw err;
  }
  if (cdOffset + cdSize > eocdOffset) {
    const err = new Error('Malformed ZIP central directory bounds.');
    err.code = 'INVALID_ZIP';
    err.statusCode = 400;
    throw err;
  }

  const rootResolved = path.resolve(destDir);
  await fs.mkdir(rootResolved, { recursive: true });

  let cursor = cdOffset;
  let totalUncompressed = 0;
  const extractedFiles = [];

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cursor + 46 > zipBuffer.length || zipBuffer.readUInt32LE(cursor) !== CD_SIG) {
      const err = new Error('Corrupted ZIP central directory entry.');
      err.code = 'INVALID_ZIP';
      err.statusCode = 400;
      throw err;
    }

    const method = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
    const nameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const externalAttrs = zipBuffer.readUInt32LE(cursor + 38);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);

    const rawName = zipBuffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf-8');
    cursor += 46 + nameLen + extraLen + commentLen;

    // Reject POSIX symlinks (mode 0120000)
    const unixMode = (externalAttrs >>> 16) & 0o170000;
    if (unixMode === 0o120000) {
      const err = new Error(`Blocked symlink entry in ZIP archive: ${rawName}`);
      err.code = 'UNSAFE_ZIP_SYMLINK';
      err.statusCode = 400;
      throw err;
    }

    if (
      rawName.includes('\0') ||
      rawName.startsWith('/') ||
      rawName.startsWith('\\') ||
      /^[a-zA-Z]:/.test(rawName) ||
      rawName.split(/[/\\]/).includes('..')
    ) {
      const err = new Error(`Blocked path traversal entry in ZIP archive: ${rawName}`);
      err.code = 'ZIP_PATH_TRAVERSAL';
      err.statusCode = 400;
      throw err;
    }

    if (rawName.endsWith('/')) continue;

    if (uncompressedSize > maxSingleFileBytes) {
      const err = new Error(`ZIP entry "${rawName}" exceeds per-file limit (${maxSingleFileBytes} bytes).`);
      err.code = 'ZIP_BOMB_DETECTED';
      err.statusCode = 400;
      throw err;
    }

    if (
      uncompressedSize > 100 * 1024 &&
      (compressedSize === 0 || uncompressedSize / compressedSize > maxCompressionRatio)
    ) {
      const err = new Error(`Suspicious compression ratio (possible ZIP bomb) on "${rawName}".`);
      err.code = 'ZIP_BOMB_DETECTED';
      err.statusCode = 400;
      throw err;
    }

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > maxTotalUncompressedBytes) {
      const err = new Error(`ZIP total uncompressed payload exceeds limit (${maxTotalUncompressedBytes} bytes).`);
      err.code = 'ZIP_BOMB_DETECTED';
      err.statusCode = 400;
      throw err;
    }

    if (
      localHeaderOffset + 30 > zipBuffer.length ||
      zipBuffer.readUInt32LE(localHeaderOffset) !== LFH_SIG
    ) {
      const err = new Error(`Invalid local file header for "${rawName}".`);
      err.code = 'INVALID_ZIP';
      err.statusCode = 400;
      throw err;
    }

    const lfhNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const lfhExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length) {
      const err = new Error(`Truncated compressed payload for "${rawName}".`);
      err.code = 'INVALID_ZIP';
      err.statusCode = 400;
      throw err;
    }

    const compressedSlice = zipBuffer.subarray(dataStart, dataEnd);
    let content;
    if (method === 0) {
      content = compressedSlice;
    } else if (method === 8) {
      content = zlib.inflateRawSync(compressedSlice, { maxOutputLength: maxSingleFileBytes + 1024 });
    } else {
      continue; // Skip unsupported obscure compression methods safely
    }

    if (content.length > maxSingleFileBytes) {
      const err = new Error(`Inflated entry "${rawName}" exceeded safety limit (ZIP bomb).`);
      err.code = 'ZIP_BOMB_DETECTED';
      err.statusCode = 400;
      throw err;
    }

    const normalizedRel = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
    const destPath = path.resolve(rootResolved, normalizedRel);
    if (!destPath.startsWith(rootResolved + path.sep)) {
      const err = new Error(`ZIP entry escaped target directory: ${rawName}`);
      err.code = 'ZIP_PATH_TRAVERSAL';
      err.statusCode = 400;
      throw err;
    }

    await fs.mkdir(path.dirname(destPath), { recursive: true });
    await fs.writeFile(destPath, content);
    extractedFiles.push(normalizedRel);
  }

  return { rootDir: rootResolved, files: extractedFiles, totalBytes: totalUncompressed };
}
