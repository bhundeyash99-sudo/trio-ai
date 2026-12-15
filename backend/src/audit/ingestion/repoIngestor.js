import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { extractZipBufferSafely } from './zipSafeExtractor.js';
import { validatePublicTargetUrl } from '../security/ssrfGuard.js';

const execFileAsync = promisify(execFile);

const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  'coverage',
  'venv',
  '.venv',
  '__pycache__',
  'vendor',
  'target',
  '.turbo',
  '.cache'
]);

const CODE_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
  '.ts',
  '.tsx',
  '.py',
  '.java',
  '.php',
  '.rb',
  '.go',
  '.sql',
  '.prisma',
  '.json',
  '.yml',
  '.yaml',
  '.toml',
  '.md',
  '.env',
  '.html',
  '.css',
  '.scss',
  '.rules'
]);

export function validateSafeGitRepoUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.startsWith('-')) {
    const err = new Error('Invalid Git repository URL.');
    err.code = 'INVALID_REPO_URL';
    err.statusCode = 400;
    throw err;
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:') {
    const err = new Error('Only HTTPS public Git repository URLs are permitted.');
    err.code = 'UNSAFE_REPO_URL';
    err.statusCode = 400;
    throw err;
  }
  return validatePublicTargetUrl(trimmed);
}

async function walkSourceTree(rootDir, { maxFiles = 1500, maxFileBytes = 512 * 1024 } = {}) {
  const files = [];

  async function visit(dir) {
    if (files.length >= maxFiles) return;
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      if (IGNORE_DIRS.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue; // Never traverse untrusted symlinks
      if (entry.isDirectory()) {
        await visit(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        const isConfig = entry.name.startsWith('.') || entry.name === 'Dockerfile';
        if (!CODE_EXTENSIONS.has(ext) && !isConfig) continue;
        const stat = await fs.stat(fullPath);
        if (stat.size > maxFileBytes) continue;
        const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
        const content = await fs.readFile(fullPath, 'utf-8').catch(() => '');
        files.push({
          relPath,
          ext: ext || entry.name,
          size: stat.size,
          lines: content ? content.split(/\r?\n/).length : 0,
          content
        });
      }
    }
  }

  await visit(rootDir);
  return files;
}

export function detectStackFromRepository(files = []) {
  const stack = new Set();
  const manifests = { packageJsons: [], requirements: [], composer: [], pom: [], goMod: [] };

  for (const f of files) {
    const base = path.posix.basename(f.relPath);
    if (base === 'package.json') {
      try {
        const pkg = JSON.parse(f.content);
        manifests.packageJsons.push({ relPath: f.relPath, pkg });
        const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        if (allDeps.react) stack.add('React');
        if (allDeps.next) stack.add('Next.js');
        if (allDeps.vue) stack.add('Vue');
        if (allDeps['@angular/core']) stack.add('Angular');
        if (allDeps.express) stack.add('Express.js');
        if (allDeps.fastify) stack.add('Fastify');
        if (allDeps.pg || allDeps.postgres) stack.add('PostgreSQL');
        if (allDeps.mysql || allDeps.mysql2) stack.add('MySQL');
        if (allDeps.mongoose || allDeps.mongodb) stack.add('MongoDB');
        if (allDeps.prisma || allDeps['@prisma/client']) stack.add('Prisma');
        if (allDeps['@supabase/supabase-js']) stack.add('Supabase');
        if (allDeps.firebase || allDeps['firebase-admin']) stack.add('Firebase');
        if (allDeps.tailwindcss) stack.add('Tailwind CSS');
        if (allDeps.typescript) stack.add('TypeScript');
        if (allDeps.eslint) stack.add('ESLint');
        if (allDeps.vitest || allDeps.jest || allDeps.mocha) stack.add('JS Test Runner');
      } catch {
        // Ignore malformed package.json (will be flagged by CodeQualityEngine)
      }
    } else if (base === 'requirements.txt' || base === 'pyproject.toml') {
      stack.add('Python');
      manifests.requirements.push({ relPath: f.relPath, content: f.content });
      if (/fastapi/i.test(f.content)) stack.add('FastAPI');
      if (/django/i.test(f.content)) stack.add('Django');
      if (/flask/i.test(f.content)) stack.add('Flask');
      if (/sqlalchemy/i.test(f.content)) stack.add('SQLAlchemy');
    } else if (base === 'composer.json') {
      stack.add('PHP');
      if (/laravel\/framework/i.test(f.content)) stack.add('Laravel');
      manifests.composer.push(f.relPath);
    } else if (base === 'pom.xml' || base === 'build.gradle') {
      stack.add('Java');
      if (/spring-boot/i.test(f.content)) stack.add('Spring Boot');
      manifests.pom.push(f.relPath);
    } else if (base === 'go.mod') {
      stack.add('Go');
      manifests.goMod.push(f.relPath);
    } else if (base === 'Dockerfile') {
      stack.add('Docker');
    } else if (base === 'railway.json') {
      stack.add('Railway');
    } else if (base === 'vercel.json') {
      stack.add('Vercel');
    } else if (base === 'netlify.toml') {
      stack.add('Netlify');
    } else if (base === 'render.yaml') {
      stack.add('Render');
    } else if (f.relPath.startsWith('.github/workflows/')) {
      stack.add('GitHub Actions');
    }
  }

  return { stack: [...stack], manifests };
}

export async function runRepoIngestionEngine(context) {
  const { repoSource, signal } = context;
  if (!repoSource) {
    return { checks: [] };
  }

  let rootDir = '';
  let cleanupDir = null;

  if (repoSource.type === 'localPath') {
    rootDir = path.resolve(repoSource.localPath);
  } else if (repoSource.type === 'zipBuffer') {
    cleanupDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trio-audit-zip-'));
    const buffer = Buffer.isBuffer(repoSource.buffer)
      ? repoSource.buffer
      : Buffer.from(repoSource.base64, 'base64');
    await extractZipBufferSafely(buffer, cleanupDir);
    rootDir = cleanupDir;
  } else if (repoSource.type === 'gitUrl') {
    await validateSafeGitRepoUrl(repoSource.repoUrl);
    cleanupDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trio-audit-git-'));
    await execFileAsync(
      'git',
      [
        'clone',
        '--depth=1',
        '--single-branch',
        '-c',
        'core.hooksPath=/dev/null',
        '-c',
        'protocol.file.allow=never',
        '--',
        repoSource.repoUrl,
        cleanupDir
      ],
      {
        timeout: 45000,
        signal,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
      }
    );
    rootDir = cleanupDir;
  } else {
    const err = new Error(`Unsupported repository source type: ${repoSource.type}`);
    err.code = 'INVALID_REPO_SOURCE';
    err.statusCode = 400;
    throw err;
  }

  if (cleanupDir) {
    context.cleanup = async () => {
      await fs.rm(cleanupDir, { recursive: true, force: true });
    };
  }

  const files = await walkSourceTree(rootDir);
  const { stack, manifests } = detectStackFromRepository(files);

  return {
    techStack: stack,
    checks: [],
    artifacts: {
      repoSummary: {
        sourceType: repoSource.type,
        rootDir,
        fileCount: files.length,
        totalLines: files.reduce((s, f) => s + f.lines, 0),
        manifests,
        files,
        untrustedExecutionNote:
          'Repository files are analyzed strictly as untrusted static input without running postinstall or untrusted package scripts.'
      }
    }
  };
}
