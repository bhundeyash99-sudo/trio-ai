import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import zlib from 'node:zlib';
import { extractZipBufferSafely } from '../src/audit/ingestion/zipSafeExtractor.js';
import { runRepoIngestionEngine, validateSafeGitRepoUrl } from '../src/audit/ingestion/repoIngestor.js';
import { runCodeQualityEngine } from '../src/audit/engines/codeQualityEngine.js';
import { ALL_CATEGORY_IDS, CHECK_STATUS } from '../src/audit/config/categories.js';

function buildMinimalZip(entries) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf-8');
    const rawData = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf-8');
    const compressed = entry.deflate ? zlib.deflateRawSync(rawData) : rawData;
    const method = entry.deflate ? 8 : 0;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(compressed.length, 18);
    lfh.writeUInt32LE(rawData.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);

    localParts.push(lfh, nameBuf, compressed);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(compressed.length, 20);
    cd.writeUInt32LE(rawData.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);

    cdParts.push(cd, nameBuf);
    offset += 30 + nameBuf.length + compressed.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

test('zipSafeExtractor extracts clean ZIPs and rejects path traversal and ZIP bombs', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'trio-zip-test-'));
  try {
    // 1. Path traversal rejected
    const evilZip = buildMinimalZip([{ name: '../../etc/evil.txt', data: 'bad' }]);
    await assert.rejects(
      () => extractZipBufferSafely(evilZip, path.join(tmpRoot, 'bad1')),
      { code: 'ZIP_PATH_TRAVERSAL' }
    );

    // 2. High-ratio ZIP bomb rejected
    const repeatedZeros = Buffer.alloc(256 * 1024, 'A');
    const bombZip = buildMinimalZip([{ name: 'bomb.txt', data: repeatedZeros, deflate: true }]);
    await assert.rejects(
      () => extractZipBufferSafely(bombZip, path.join(tmpRoot, 'bad2'), { maxCompressionRatio: 20 }),
      { code: 'ZIP_BOMB_DETECTED' }
    );

    // 3. Valid compressed archive extracts cleanly
    const goodZip = buildMinimalZip([
      {
        name: 'package.json',
        data: JSON.stringify({
          name: 'sample-app',
          scripts: { test: 'node --test' },
          dependencies: { react: '^19.0.0', express: '^4.21.0' }
        }),
        deflate: true
      },
      { name: 'src/routes/users.js', data: 'export const users = [];', deflate: true },
      { name: 'tests/users.test.js', data: 'assert.equal(1, 1);', deflate: true },
      { name: '.gitignore', data: '.env\nnode_modules\n', deflate: true },
      { name: 'README.md', data: '# Sample App', deflate: true }
    ]);

    const res = await extractZipBufferSafely(goodZip, path.join(tmpRoot, 'ok'));
    assert.equal(res.files.length, 5);
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

test('validateSafeGitRepoUrl blocks local/option-injection repo URLs and RepoIngestor + CodeQualityEngine analyze project', async () => {
  assert.throws(() => validateSafeGitRepoUrl('--upload-pack=calc'), { code: 'INVALID_REPO_URL' });
  assert.throws(() => validateSafeGitRepoUrl('file:///tmp/repo'), { code: 'UNSAFE_REPO_URL' });

  const tmpRepo = await fs.mkdtemp(path.join(os.tmpdir(), 'trio-code-quality-'));
  try {
    await fs.mkdir(path.join(tmpRepo, 'src', 'routes'), { recursive: true });
    await fs.mkdir(path.join(tmpRepo, 'tests'), { recursive: true });
    await fs.mkdir(path.join(tmpRepo, '.github', 'workflows'), { recursive: true });
    await fs.writeFile(
      path.join(tmpRepo, 'package.json'),
      JSON.stringify({
        name: 'clean-service',
        scripts: { test: 'node --test' },
        dependencies: { express: '^4.21.0', pg: '^8.12.0' }
      })
    );
    await fs.writeFile(path.join(tmpRepo, '.gitignore'), '.env\nnode_modules\n');
    await fs.writeFile(path.join(tmpRepo, 'README.md'), '# Clean Service');
    await fs.writeFile(path.join(tmpRepo, 'eslint.config.js'), 'export default [];');
    await fs.writeFile(path.join(tmpRepo, '.github', 'workflows', 'ci.yml'), 'name: CI');
    await fs.writeFile(
      path.join(tmpRepo, 'src', 'routes', 'health.js'),
      'export function health(req, res) { res.json({ ok: true }); }'
    );
    await fs.writeFile(
      path.join(tmpRepo, 'tests', 'health.test.js'),
      'import assert from "node:assert/strict"; assert.equal(1, 1);'
    );
    await fs.writeFile(
      path.join(tmpRepo, 'tests', 'auth.test.js'),
      'import assert from "node:assert/strict"; assert.equal(true, true);'
    );

    const ctx = {
      repoSource: { type: 'localPath', localPath: tmpRepo },
      categorySet: new Set(ALL_CATEGORY_IDS),
      artifacts: {}
    };
    const ingest = await runRepoIngestionEngine(ctx);
    ctx.artifacts = { ...ctx.artifacts, ...ingest.artifacts };

    assert.ok(ingest.techStack.includes('Express.js'));
    assert.ok(ingest.techStack.includes('PostgreSQL'));
    assert.ok(ingest.techStack.includes('GitHub Actions'));

    const quality = await runCodeQualityEngine(ctx);
    assert.ok(quality.checks.every((c) => c.status === CHECK_STATUS.PASS));
  } finally {
    await fs.rm(tmpRepo, { recursive: true, force: true });
  }
});
