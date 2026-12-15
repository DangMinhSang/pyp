import path from 'node:path';
import fs from 'node:fs';

/**
 * Sanitize a filename to prevent directory traversal and header injection.
 */
export function sanitizeFilename(raw: string, fallback = 'download.bin'): string {
  const base = path.basename(String(raw || '').replace(/\\/g, '/'));
  const cleaned = base.replace(/[\r\n"<>|?*\x00-\x1f]/g, '_').trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return fallback;
  }
  return cleaned;
}

/**
 * Resolve a resource file path safely inside `<workspaceDir>/resources/`.
 */
export function resolveSafeResourcePath(workspaceDir: string, filename: string): {
  resourcesDir: string;
  fileName: string;
  fullPath: string;
} {
  const resourcesDir = path.resolve(workspaceDir, 'resources');
  const fileName = sanitizeFilename(filename, 'resource.bin');
  const fullPath = path.resolve(resourcesDir, fileName);
  const rel = path.relative(resourcesDir, fullPath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Invalid resource filename: ${filename}`);
  }
  return { resourcesDir, fileName, fullPath };
}

/**
 * Parse a query/body string or primitive value into the expected parameter type.
 */
export function coerceParamValue(
  raw: unknown,
  paramType?: string
): string | number | boolean | Buffer | Uint8Array | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (Buffer.isBuffer(raw) || raw instanceof Uint8Array) {
    return raw;
  }
  if (paramType === 'boolean') {
    if (typeof raw === 'boolean') return raw;
    const lower = String(raw).trim().toLowerCase();
    if (lower === '') return undefined;
    if (lower === 'true' || lower === '1' || lower === 'yes') return true;
    if (lower === 'false' || lower === '0' || lower === 'no') return false;
  }
  if (paramType === 'integer' || paramType === 'number') {
    if (typeof raw === 'number' && !Number.isNaN(raw)) return raw;
    const trimmed = String(raw).trim();
    if (trimmed === '') return undefined;
    const n = Number(trimmed);
    if (!Number.isNaN(n)) return n;
  }
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v)).join(',');
  }
  if (typeof raw === 'object') {
    return JSON.stringify(raw);
  }
  return String(raw);
}

/**
 * Determine a sensible download filename and Content-Type for Polygon download endpoints.
 */
export function inferDownloadMeta(
  method: string,
  params: Record<string, unknown>,
  explicitFilename?: string
): { filename: string; contentType: string } {
  if (method === 'problem.package') {
    const pid = params.problemId ?? 'problem';
    const pkgId = params.packageId ?? 'pkg';
    const type = params.type ? `-${params.type}` : '';
    return {
      filename: sanitizeFilename(explicitFilename || `problem-${pid}-package-${pkgId}${type}.zip`, 'package.zip'),
      contentType: 'application/zip',
    };
  }
  if (method === 'problem.viewFile') {
    const name = String(params.name || 'file.txt');
    return {
      filename: sanitizeFilename(explicitFilename || name, 'file.txt'),
      contentType: guessContentType(name),
    };
  }
  if (method === 'problem.viewSolution') {
    const name = String(params.name || 'solution.cpp');
    return {
      filename: sanitizeFilename(explicitFilename || name, 'solution.cpp'),
      contentType: 'text/plain; charset=utf-8',
    };
  }
  if (method === 'problem.testInput') {
    const idx = params.testIndex ?? '1';
    const ts = params.testset ?? 'tests';
    return {
      filename: sanitizeFilename(explicitFilename || `${ts}-${idx}.in`, 'test.in'),
      contentType: 'text/plain; charset=utf-8',
    };
  }
  if (method === 'problem.testAnswer') {
    const idx = params.testIndex ?? '1';
    const ts = params.testset ?? 'tests';
    return {
      filename: sanitizeFilename(explicitFilename || `${ts}-${idx}.ans`, 'test.ans'),
      contentType: 'text/plain; charset=utf-8',
    };
  }
  if (method === 'problem.script') {
    const ts = params.testset ?? 'tests';
    return {
      filename: sanitizeFilename(explicitFilename || `${ts}-script.txt`, 'script.txt'),
      contentType: 'text/plain; charset=utf-8',
    };
  }
  return {
    filename: sanitizeFilename(explicitFilename || `${method}.dat`, 'download.dat'),
    contentType: 'application/octet-stream',
  };
}

export function guessContentType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  switch (ext) {
    case '.zip':
      return 'application/zip';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.gif':
      return 'image/gif';
    case '.svg':
      return 'image/svg+xml';
    case '.pdf':
      return 'application/pdf';
    case '.json':
      return 'application/json; charset=utf-8';
    case '.txt':
    case '.cpp':
    case '.cc':
    case '.c':
    case '.h':
    case '.hpp':
    case '.py':
    case '.java':
    case '.js':
    case '.ts':
    case '.tex':
    case '.md':
    case '.xml':
    case '.in':
    case '.out':
    case '.ans':
      return 'text/plain; charset=utf-8';
    default:
      return 'application/octet-stream';
  }
}

/**
 * Find default static directory for `@pyp/web` built output (`packages/web/dist`).
 */
export function resolveDefaultStaticDir(fromDir: string): string | undefined {
  const candidates = [
    path.resolve(fromDir, '../../web/dist'),
    path.resolve(fromDir, '../../../packages/web/dist'),
    path.resolve(fromDir, '../packages/web/dist'),
    path.resolve(process.cwd(), 'packages/web/dist'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return undefined;
}
