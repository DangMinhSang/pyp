import path from 'node:path';
import fs from 'node:fs';

/**
 * Official Polygon API method pattern: `<namespace>.<methodName>`, e.g. `problems.list`, `problem.saveStatement`.
 */
export const POLYGON_METHOD_RE = /^[a-zA-Z][a-zA-Z0-9]*\.[a-zA-Z][a-zA-Z0-9]*$/;

/**
 * Polygon `problem.saveFile` parameters that require semicolon (`;`) separators instead of commas.
 */
export const SEMICOLON_ARRAY_PARAMS = new Set(['forTypes', 'stages', 'assets']);

/**
 * Validate that a Polygon API method name matches `<namespace>.<method>` with no traversal characters.
 */
export function isValidPolygonMethod(method: string): boolean {
  return typeof method === 'string' && POLYGON_METHOD_RE.exec(method)?.[0] === method;
}

/**
 * Sanitize a filename to prevent directory traversal and header injection.
 */
export function sanitizeFilename(raw: string, fallback = 'download.bin'): string {
  const base = path.basename(Buffer.from(String(raw || ''), 'utf8').toString('utf8').replace(/\\/g, '/'));
  const cleaned = base.replace(/[:"<>|?*\x00-\x1f\x7f]/g, '_').trim().replace(/[. ]+$/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return fallback;
  }
  return /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(cleaned) ? `_${cleaned}` : cleaned;
}

export function decodeMultipartFilename(filename: string): string {
  if ([...filename].some((character) => character.charCodeAt(0) > 255)) return filename;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(filename, 'latin1'));
  } catch {
    return filename;
  }
}

/**
 * Convert a filename to a printable ASCII fallback safe for HTTP `Content-Disposition: filename="..."`.
 */
export function toAsciiHeaderFilename(raw: string, fallback = 'download.bin'): string {
  const safe = sanitizeFilename(raw, fallback);
  const ascii = safe
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\;]/g, '_')
    .trim();

  if (!ascii || ascii === '.' || ascii === '..' || /^_+(?:\.[a-zA-Z0-9_-]+)?$/.test(ascii)) {
    const ext = path.extname(safe).replace(/[^\x20-\x7e]/g, '').replace(/["\\;]/g, '');
    const fallbackBase = path.basename(fallback, path.extname(fallback)) || 'download';
    return ext ? `${fallbackBase}${ext}` : fallback;
  }
  return ascii;
}

/**
 * Build an RFC 6266 / RFC 5987 Content-Disposition header that never throws ERR_INVALID_CHAR
 * for Unicode filenames (Vietnamese, Chinese, Japanese, Russian, etc.).
 */
export function buildContentDispositionHeader(filename: string, fallback = 'download.bin'): string {
  const safeUtf8 = sanitizeFilename(filename, fallback);
  const asciiFallback = toAsciiHeaderFilename(safeUtf8, fallback);
  const encodedUtf8 = encodeURIComponent(safeUtf8).replace(/[!'()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

/**
 * Check whether `targetPath` is equal to or contained inside `rootDir` (cross-platform, case-insensitive on Windows).
 */
export function isPathInsideRoot(targetPath: string, rootDir: string): boolean {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedRoot = path.resolve(rootDir);
  const normTarget = process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget;
  const normRoot = process.platform === 'win32' ? resolvedRoot.toLowerCase() : resolvedRoot;
  const rel = path.relative(normRoot, normTarget);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

export function resolveRealPath(targetPath: string): string {
  let ancestor = path.resolve(targetPath);
  const missing: string[] = [];
  for (;;) {
    try {
      fs.lstatSync(ancestor);
      return path.join(fs.realpathSync(ancestor), ...missing.reverse());
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      try {
        if (fs.lstatSync(ancestor).isSymbolicLink()) throw new Error('Broken workspace symlink');
      } catch (linkError) {
        if ((linkError as NodeJS.ErrnoException).code !== 'ENOENT') throw linkError;
      }
      const parent = path.dirname(ancestor);
      if (parent === ancestor) throw error;
      missing.push(path.basename(ancestor));
      ancestor = parent;
    }
  }
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/**
 * Extract the lowercase hostname (without port) from an HTTP `Host` header.
 */
export function extractHostnameFromHostHeader(hostHeader: string | undefined): string | null {
  if (!hostHeader || typeof hostHeader !== 'string') return null;
  const trimmed = hostHeader.trim().toLowerCase();
  if (!trimmed || /[\s/\\@]/.test(trimmed)) return null;
  if (trimmed.startsWith('[')) {
    const closeIdx = trimmed.indexOf(']');
    if (closeIdx === -1) return null;
    const rest = trimmed.slice(closeIdx + 1);
    if (rest && !/^:\d+$/.test(rest)) return null;
    return trimmed.slice(0, closeIdx + 1);
  }
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx !== -1) {
    const portPart = trimmed.slice(colonIdx + 1);
    if (!/^\d+$/.test(portPart)) return null;
    return trimmed.slice(0, colonIdx);
  }
  return trimmed;
}

/**
 * Validate HTTP `Host` header against loopback hosts (blocks DNS rebinding attacks).
 */
export function isAllowedHostHeader(
  hostHeader: string | undefined,
  extraAllowedHosts: ReadonlyArray<string> = []
): boolean {
  const hostname = extractHostnameFromHostHeader(hostHeader);
  if (!hostname) return false;
  if (LOOPBACK_HOSTS.has(hostname)) return true;
  for (const extra of extraAllowedHosts) {
    const normalized = extra.trim().toLowerCase();
    if (normalized && normalized !== '0.0.0.0' && normalized !== '::' && hostname === normalized) {
      return true;
    }
  }
  return false;
}

/**
 * Validate an HTTP `Origin` header for CORS (strictly local loopback origins or explicitly configured origins).
 */
export function isAllowedCorsOrigin(
  origin: string | undefined,
  extraAllowedOrigins: ReadonlyArray<string> = [],
  requestOrigin?: string
): boolean {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== origin) return false;
    return origin === requestOrigin || extraAllowedOrigins.some((allowed) => allowed === origin);
  } catch {
    return false;
  }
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
  paramType?: string,
  paramName?: string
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
    if (paramType === 'json') {
      return JSON.stringify(raw);
    }
    const separator = paramName && SEMICOLON_ARRAY_PARAMS.has(paramName) ? ';' : ',';
    return raw.map((v) => String(v)).join(separator);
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
 * Find built Web UI relative to the installed CLI bundle or workspace server module.
 */
export function resolveDefaultStaticDir(fromDir: string): string | undefined {
  const dir = path.basename(fromDir) === 'bin'
    ? path.resolve(fromDir, 'web')
    : path.resolve(fromDir, '../../web/dist');
  return fs.statSync(path.join(dir, 'index.html'), { throwIfNoEntry: false })?.isFile() ? dir : undefined;
}
