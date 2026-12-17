import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import multer from 'multer';
import {
  POLYGON_API_CATALOG,
  PolygonApiError,
  PolygonClient,
  ProfileStore,
  getPolygonApiMethod,
  hasProblemWorkspace,
  initProblemWorkspace,
  loadProblemWorkspace,
  publishProblemWorkspace,
  pullProblemFromPolygon,
  pushProblemToPolygon,
  readMcpAuditHistory,
  saveProblemWorkspace,
  saveWorkspaceResourceFile,
  type InitWorkspaceOptions,
  type PolygonClientOptions,
  type PolygonParams,
  type ProblemWorkspace,
  type PublishWorkspaceOptions,
  type PushSection,
} from '@pyp/core';
import {
  buildContentDispositionHeader,
  coerceParamValue,
  decodeMultipartFilename,
  inferDownloadMeta,
  isAllowedCorsOrigin,
  isAllowedHostHeader,
  isPathInsideRoot,
  isValidPolygonMethod,
  resolveDefaultStaticDir,
  resolveRealPath,
  sanitizeFilename,
} from './utils.js';

export const SERVER_VERSION = '1.2.0';

export interface ServerOptions {
  /** Port to listen on when using `startServer` (default: 3847). */
  port?: number;
  /** Host to bind when using `startServer` (default: '127.0.0.1'). */
  host?: string;
  /** Initial local problem workspace directory (default: config workspaceDir or process.cwd()). */
  workspaceDir?: string;
  /**
   * Allowed root directories for workspace `dir` requests.
   * Defaults to `[workspaceDir]` to prevent arbitrary filesystem access.
   */
  allowedWorkspaceRoots?: string[];
  /**
   * Explicitly opt in to unrestricted `dir` paths (disabled by default for security).
   */
  allowArbitraryWorkspaceDir?: boolean;
  /**
   * Per-session bearer/CSRF token required on `/api/*` requests (`X-PYP-Token` or `Authorization: Bearer <token>`).
   * Auto-generated randomly if omitted (or read from `PYP_AUTH_TOKEN`).
   */
  authToken?: string;
  /**
   * Disable token enforcement ONLY for isolated unit tests. Defaults to `false`.
   */
  disableAuthForTests?: boolean;
  /**
   * Additional explicitly allowed CORS origins. The server's own origin is always allowed.
   */
  allowedOrigins?: string[];
  /** Directory containing built `@pyp/web` static files (`index.html`). Auto-detected if omitted. */
  staticDir?: string;
  /** Disable static SPA serving even if `packages/web/dist` exists. */
  disableStatic?: boolean;
  /** Fail startup instead of serving the API-only page when the Web UI is unavailable. */
  requireStaticUi?: boolean;
  /** Custom ProfileStore instance (useful for isolated tests). */
  profileStore?: ProfileStore;
  /** Optional factory override for constructing PolygonClient instances (useful for testing). */
  clientFactory?: (options: PolygonClientOptions) => PolygonClient;
}

export interface PypExpressApp extends Express {
  authToken: string;
  hasStaticUi: boolean;
}

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
const MAX_UPLOAD_FILES = 10;

class ForbiddenPathError extends Error {
  readonly statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'ForbiddenPathError';
  }
}

function getErrorMessage(err: unknown): string {
  if (err instanceof PolygonApiError) return err.comment;
  if (err instanceof Error) return err.message;
  return String(err);
}

function getErrorStatus(err: unknown, defaultStatus = 400): number {
  if (err instanceof ForbiddenPathError) return err.statusCode;
  if (err instanceof PolygonApiError && err.isNetworkError) return 502;
  return defaultStatus;
}

function validateWorkspaceOptions(body: unknown): void {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('Workspace options must be an object.');
  }
}

function validateWorkspaceProblemId(problemId: unknown): void {
  if (problemId !== undefined && (typeof problemId !== 'number' || !Number.isSafeInteger(problemId) || problemId <= 0)) {
    throw new Error('Field "problemId" must be a positive integer.');
  }
}

function validateWorkspaceLanguages(languages: unknown): void {
  if (languages !== undefined && (!Array.isArray(languages) || languages.length === 0 || languages.some((language) =>
    typeof language !== 'string' || !language.trim() || /^\.{1,2}$/.test(language.trim()) || /[\\/<>:"|?*\x00-\x1f\x7f]/.test(language)
  ))) {
    throw new Error('Field "languages" must be a non-empty array of valid language names.');
  }
}

function coerceMethodParams(
  method: string,
  rawParams: Record<string, unknown> | undefined
): PolygonParams {
  const out: PolygonParams = {};
  if (!rawParams || typeof rawParams !== 'object') {
    return out;
  }

  const spec = getPolygonApiMethod(method);
  const specMap = new Map(spec?.parameters.map((p) => [p.name, p]) ?? []);

  for (const [key, value] of Object.entries(rawParams)) {
    if (value === undefined || value === null) continue;
    const paramSpec = specMap.get(key);
    const coerced = coerceParamValue(value, paramSpec?.type, key);
    if (coerced !== undefined) {
      out[key] = coerced;
    }
  }
  return out;
}

function timingSafeTokenMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractRequestToken(req: Request, allowQueryToken = false): string | null {
  const headerToken = req.header('x-pyp-token')?.trim();
  if (headerToken) return headerToken;

  const authHeader = req.header('authorization')?.trim();
  if (authHeader && /^bearer\s+/i.test(authHeader)) {
    const bearer = authHeader.replace(/^bearer\s+/i, '').trim();
    if (bearer) return bearer;
  }

  if (allowQueryToken && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }

  return null;
}

function injectTokenMeta(html: string, token: string): string {
  const safeToken = token.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const metaTag = `<meta name="pyp-token" content="${safeToken}">`;
  if (/<meta\s+name="pyp-token"/i.test(html)) {
    return html.replace(/<meta\s+name="pyp-token"[^>]*>/i, metaTag);
  }
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `  ${metaTag}\n  </head>`);
  }
  return `${metaTag}\n${html}`;
}

function buildApiOnlyLandingHtml(version: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>PYP Local API Server v${version}</title>
  <style>
    :root { color-scheme: dark light; }
    body {
      margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #111214; color: #eceef2; display: flex; min-height: 100vh;
      align-items: center; justify-content: center; padding: 24px;
    }
    main {
      max-width: 600px; width: 100%; background: #1c1f24; border: 1px solid #2a2e35;
      border-radius: 8px; padding: 28px 32px; box-sizing: border-box;
    }
    h1 { margin: 0 0 8px; font-size: 20px; font-weight: 600; letter-spacing: -0.01em; }
    p { margin: 0 0 16px; color: #9ca3af; font-size: 14px; line-height: 1.6; }
    .badge {
      display: inline-block; font-size: 12px; font-weight: 600; padding: 2px 8px;
      border-radius: 6px; background: rgba(16, 185, 129, 0.14); color: #34d399; margin-bottom: 12px;
    }
    pre {
      background: #111316; border: 1px solid #2a2e35; border-radius: 6px; padding: 12px 14px;
      font-size: 13px; overflow-x: auto; color: #e5e7eb; margin: 0 0 18px;
    }
    a.btn {
      display: inline-block; text-decoration: none; font-size: 13px; font-weight: 500;
      padding: 8px 14px; border-radius: 6px; background: #eceef2; color: #111214;
    }
    a.btn:hover { background: #ffffff; }
  </style>
</head>
<body>
  <main>
    <div class="badge">Local API Server Active &bull; v${version}</div>
    <h1>PYP &mdash; Push Your Problem</h1>
    <p>
      The local HTTP API server is running, but the compiled Web UI bundle (<code>packages/web/dist</code>)
      is not packaged inside the standalone <code>pyp-polygon</code> CLI install.
    </p>
    <p>
      For the full native Desktop IDE (multi-language LaTeX statement studio, live KaTeX preview,
      files/judge manager, and one-click Push/Pull), download the standalone Windows <code>.exe</code>
      from GitHub Releases, or use the CLI directly:
    </p>
    <pre>pyp --help
pyp auth add default --key &lt;KEY&gt; --secret &lt;SECRET&gt;
pyp problems list
pyp pull &lt;problemId&gt; ./my-problem
pyp push &lt;problemId&gt; ./my-problem --commit</pre>
    <a class="btn" href="https://github.com/DangMinhSang/pyp/releases" target="_blank" rel="noopener noreferrer">
      Download PYP Desktop App (.exe)
    </a>
  </main>
</body>
</html>`;
}

/**
 * Create the Express application powering PYP's HTTP API proxy, workspace sync, and static SPA.
 */
export function createApp(options: ServerOptions = {}): PypExpressApp {
  const app = express() as PypExpressApp;
  const profileStore = options.profileStore ?? new ProfileStore();
  const initialConfig = profileStore.load();
  let currentWorkspaceDir = path.resolve(
    options.workspaceDir ?? initialConfig.workspaceDir ?? process.cwd()
  );

  const allowArbitraryDir = Boolean(options.allowArbitraryWorkspaceDir);
  const allowedRoots = (
    options.allowedWorkspaceRoots && options.allowedWorkspaceRoots.length > 0
      ? options.allowedWorkspaceRoots
      : [currentWorkspaceDir]
  ).map((dir) => ({ lexical: path.resolve(dir), real: resolveRealPath(dir) }));

  const authToken =
    options.authToken?.trim() ||
    process.env.PYP_AUTH_TOKEN?.trim() ||
    crypto.randomBytes(24).toString('hex');
  const requireAuth = !options.disableAuthForTests;
  const extraAllowedHosts = options.host ? [options.host] : [];
  const extraAllowedOrigins = options.allowedOrigins ?? [];

  const makeClient = (clientOpts: PolygonClientOptions): PolygonClient => {
    if (options.clientFactory) {
      return options.clientFactory(clientOpts);
    }
    return new PolygonClient(clientOpts);
  };

  const resolveClient = (profileName?: string): PolygonClient => {
    const profile = profileStore.resolveProfile(profileName);
    if (!profile) {
      throw new Error(
        profileName
          ? `Polygon profile "${profileName}" not found`
          : 'No active Polygon profile configured. Add a profile or set POLYGON_API_KEY and POLYGON_API_SECRET.'
      );
    }
    if (typeof profileName === 'string' && profileName.trim() && profile.name !== profileName.trim()) {
      throw new Error('Resolved Polygon profile does not match the requested profile.');
    }
    return makeClient({
      apiKey: profile.apiKey,
      apiSecret: profile.apiSecret,
      baseUrl: profile.apiUrl,
      defaultPin: profile.pin,
    });
  };

  const assertWorkspaceDirAllowed = (resolvedDir: string, realDir?: string): string => {
    if (allowArbitraryDir) {
      return resolvedDir;
    }
    const physicalDir = realDir ?? resolveRealPath(resolvedDir);
    const allowed = allowedRoots.some((root) =>
      isPathInsideRoot(resolvedDir, root.lexical) && isPathInsideRoot(physicalDir, root.real)
    );
    if (!allowed) {
      throw new ForbiddenPathError(
        `Access denied: workspace directory "${resolvedDir}" is outside allowed root(s).`
      );
    }
    return resolvedDir;
  };

  const resolveWorkspaceDir = (requestedDir?: unknown): string => {
    if (requestedDir !== undefined && typeof requestedDir !== 'string') {
      throw new Error('Workspace directory must be a string.');
    }
    return typeof requestedDir === 'string' && requestedDir.trim()
      ? path.resolve(currentWorkspaceDir, requestedDir.trim())
      : currentWorkspaceDir;
  };

  const resolveTargetDir = (requestedDir?: unknown): string => {
    const targetDir = assertWorkspaceDirAllowed(resolveWorkspaceDir(requestedDir));
    const realRoot = resolveRealPath(targetDir);
    const pending = ['problem.json', 'problem.yaml', 'problem.yml', 'meta', 'statements', 'resources', 'files', 'solutions', 'tests', 'script.txt']
      .map((name) => path.join(targetDir, name));
    const visited = new Set<string>();
    while (pending.length) {
      const candidate = pending.pop()!;
      let stat: fs.Stats;
      try {
        stat = fs.lstatSync(candidate);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        throw error;
      }
      const realCandidate = resolveRealPath(candidate);
      if (!isPathInsideRoot(realCandidate, realRoot)) {
        throw new ForbiddenPathError('Access denied: workspace symlink escapes the workspace.');
      }
      if (stat.isSymbolicLink()) stat = fs.statSync(candidate);
      if (stat.isDirectory() && !visited.has(realCandidate)) {
        visited.add(realCandidate);
        pending.push(...fs.readdirSync(candidate).map((name) => path.join(candidate, name)));
      }
    }
    return targetDir;
  };

  const upload = multer({
    storage: multer.memoryStorage(),
    fileFilter(_req, file, callback) {
      file.originalname = sanitizeFilename(decodeMultipartFilename(file.originalname), 'upload.bin');
      callback(null, true);
    },
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
      files: MAX_UPLOAD_FILES,
      fields: 100,
      parts: 110,
    },
  });

  // -------------------------------------------------------------------------
  // Security Middlewares: Anti-DNS-Rebinding (Host), Strict Loopback CORS, Per-Session Token
  // -------------------------------------------------------------------------
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (!isAllowedHostHeader(req.headers.host, extraAllowedHosts)) {
      res.status(403).json({
        status: 'FAILED',
        comment: 'Forbidden Host header',
        error: 'Forbidden Host header',
      });
      return;
    }
    next();
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.header('origin');
    const requestOrigin = `${req.protocol}://${req.headers.host}`;
    if (!isAllowedCorsOrigin(origin, extraAllowedOrigins, requestOrigin)) {
      res.status(403).json({
        status: 'FAILED',
        comment: 'Cross-origin request blocked',
        error: 'Cross-origin request blocked',
      });
      return;
    }
    next();
  });

  app.use(cors((req, callback) => callback(null, {
    origin: isAllowedCorsOrigin(req.headers.origin, extraAllowedOrigins, `${req.protocol}://${req.headers.host}`),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-PYP-Token', 'Authorization'],
    exposedHeaders: ['Content-Disposition'],
  })));

  // Enforce per-session token on `/api/*` endpoints (except unauthenticated liveness on GET /api/health)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!requireAuth || req.method === 'OPTIONS') {
      next();
      return;
    }
    if (req.method === 'GET' && req.path === '/health') {
      next();
      return;
    }
    const allowQuery = req.method === 'GET' && req.path.startsWith('/polygon/download/');
    const provided = extractRequestToken(req, allowQuery);
    if (!provided || !timingSafeTokenMatch(provided, authToken)) {
      res.status(401).json({
        status: 'FAILED',
        comment: 'Unauthorized: missing or invalid X-PYP-Token',
        error: 'Unauthorized: missing or invalid X-PYP-Token',
      });
      return;
    }
    next();
  });

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  app.param('method', (_req: Request, res: Response, next: NextFunction, method: string) => {
    if (!isValidPolygonMethod(method)) {
      res.status(400).json({ status: 'FAILED', error: 'Invalid Polygon API method name', comment: 'Invalid Polygon API method name' });
      return;
    }
    next();
  });

  // -------------------------------------------------------------------------
  // Health
  // -------------------------------------------------------------------------
  app.get('/api/health', (req: Request, res: Response) => {
    const provided = extractRequestToken(req);
    const authenticated = !requireAuth || (provided !== null && timingSafeTokenMatch(provided, authToken));
    if (!authenticated) {
      res.json({
        ok: true,
        version: SERVER_VERSION,
        authRequired: true,
        activeProfile: null,
        workspaceDir: '',
      });
      return;
    }
    const active = profileStore.resolveProfile();
    res.json({
      ok: true,
      version: SERVER_VERSION,
      authRequired: requireAuth,
      activeProfile: profileStore.getActiveProfileName() ?? active?.name ?? null,
      workspaceDir: currentWorkspaceDir,
    });
  });

  // -------------------------------------------------------------------------
  // Profiles & Config
  // -------------------------------------------------------------------------
  app.get('/api/profiles', (_req: Request, res: Response) => {
    const config = profileStore.load();
    res.json({
      active: config.activeProfile,
      defaultLang: config.defaultLang,
      workspaceDir: currentWorkspaceDir,
      profiles: profileStore.listProfiles(),
    });
  });

  app.post('/api/profiles', (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        name?: string;
        apiKey?: string;
        apiSecret?: string;
        apiUrl?: string;
        defaultLang?: string;
        pin?: string;
        setActive?: boolean;
      };
      if (!body.name || !body.apiKey) {
        res.status(400).json({ ok: false, error: 'Fields "name" and "apiKey" are required.' });
        return;
      }
      const saved = profileStore.saveProfile({
        name: body.name,
        apiKey: body.apiKey,
        apiSecret: body.apiSecret,
        apiUrl: body.apiUrl,
        defaultLang: body.defaultLang,
        pin: body.pin,
        setActive: body.setActive,
      });
      const active = profileStore.getActiveProfileName();
      res.json({
        ok: true,
        active,
        profile: saved,
        ...saved,
      });
    } catch (err) {
      res.status(400).json({ ok: false, error: getErrorMessage(err) });
    }
  });

  app.delete('/api/profiles/:name', (req: Request, res: Response) => {
    const name = String(req.params.name);
    const { deleted, activeProfile } = profileStore.deleteProfile(name);
    if (!deleted) {
      res.status(404).json({ ok: false, error: `Profile "${name}" not found.` });
      return;
    }
    res.json({ ok: true, active: activeProfile });
  });

  app.post('/api/profiles/:name/activate', (req: Request, res: Response) => {
    const name = String(req.params.name);
    try {
      profileStore.setActiveProfile(name);
      res.json({ ok: true, active: name });
    } catch (err) {
      res.status(404).json({ ok: false, error: getErrorMessage(err) });
    }
  });

  app.post('/api/profiles/test', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        name?: string;
        apiKey?: string;
        apiSecret?: string;
        apiUrl?: string;
        pin?: string;
      };

      let client: PolygonClient;
      if (body.apiKey && body.apiKey.trim()) {
        let secret = body.apiSecret?.trim();
        if (!secret && body.name) {
          secret = profileStore.getProfile(body.name)?.apiSecret;
        }
        if (!secret) {
          res.json({ ok: false, error: 'API secret is required to test credentials.' });
          return;
        }
        client = makeClient({
          apiKey: body.apiKey.trim(),
          apiSecret: secret,
          baseUrl: body.apiUrl?.trim() || undefined,
          defaultPin: body.pin?.trim() || undefined,
        });
      } else {
        client = resolveClient(body.name);
      }

      const problems = await client.problemsList();
      res.json({ ok: true, problemCount: problems.length });
    } catch (err) {
      res.json({ ok: false, error: getErrorMessage(err) });
    }
  });

  app.put('/api/config', (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        defaultLang?: string;
        workspaceDir?: string;
      };
      if (body.workspaceDir !== undefined && body.workspaceDir.trim()) {
        const nextDir = assertWorkspaceDirAllowed(path.resolve(body.workspaceDir.trim()));
        currentWorkspaceDir = nextDir;
      }
      const updated = profileStore.updateConfig({
        defaultLang: body.defaultLang,
        workspaceDir: body.workspaceDir !== undefined ? currentWorkspaceDir : undefined,
      });
      res.json({
        ok: true,
        defaultLang: updated.defaultLang,
        workspaceDir: currentWorkspaceDir,
      });
    } catch (err) {
      res.status(getErrorStatus(err)).json({ ok: false, error: getErrorMessage(err) });
    }
  });

  // -------------------------------------------------------------------------
  // Full Polygon API Proxy (100% of Polygon API methods)
  // -------------------------------------------------------------------------
  app.get('/api/polygon/methods', (_req: Request, res: Response) => {
    res.json(POLYGON_API_CATALOG);
  });

  app.post('/api/polygon/call/:method', async (req: Request, res: Response) => {
    const method = String(req.params.method);
    if (!isValidPolygonMethod(method)) {
      res.status(400).json({
        status: 'FAILED',
        comment: `Invalid Polygon API method name: "${method}"`,
        error: `Invalid Polygon API method name: "${method}"`,
      });
      return;
    }

    try {
      const body = (req.body ?? {}) as {
        profile?: string;
        params?: Record<string, unknown>;
      };
      const client = resolveClient(body.profile);
      const coercedParams = coerceMethodParams(method, body.params);
      const raw = await client.callRaw(method, coercedParams);

      if (raw.responseType === 'text') {
        res.json({
          status: 'OK',
          result: raw.text ?? '',
          contentType: 'text/plain',
        });
        return;
      }

      if (raw.responseType === 'binary') {
        const buf = raw.data ?? Buffer.alloc(0);
        res.json({
          status: 'OK',
          resultBase64: buf.toString('base64'),
          contentType: raw.contentType || 'application/octet-stream',
          ...(raw.filename ? { filename: raw.filename } : {}),
        });
        return;
      }

      res.json({
        status: 'OK',
        result: raw.result,
      });
    } catch (err) {
      const comment = getErrorMessage(err);
      const httpStatus = getErrorStatus(err, 400);
      res.status(httpStatus).json({
        status: 'FAILED',
        comment,
        error: comment,
        ...(err instanceof PolygonApiError && err.result !== undefined ? { result: err.result } : {}),
      });
    }
  });

  app.get('/api/polygon/download/:method', async (req: Request, res: Response) => {
    const method = String(req.params.method);
    const spec = getPolygonApiMethod(method);
    if (!isValidPolygonMethod(method) || !spec || spec.responseType === 'json') {
      res.status(400).json({
        status: 'FAILED',
        comment: `Invalid Polygon API method name: "${method}"`,
        error: `Invalid Polygon API method name: "${method}"`,
      });
      return;
    }

    try {
      const rawQuery = { ...req.query } as Record<string, unknown>;
      const profileName = typeof rawQuery.profile === 'string' ? rawQuery.profile : undefined;
      const explicitFilename = typeof rawQuery.filename === 'string' ? rawQuery.filename : undefined;
      delete rawQuery.profile;
      delete rawQuery.filename;
      delete rawQuery.token;

      const client = resolveClient(profileName);
      const coercedParams = coerceMethodParams(method, rawQuery);
      const raw = await client.callRaw(method, coercedParams, { responseType: 'binary' });
      const data = raw.data ?? Buffer.alloc(0);

      const inferred = inferDownloadMeta(method, coercedParams, explicitFilename ?? raw.filename);
      const contentType =
        raw.contentType && raw.contentType !== 'application/octet-stream'
          ? raw.contentType
          : inferred.contentType;

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', buildContentDispositionHeader(inferred.filename));
      res.setHeader('Content-Length', String(data.length));
      res.send(data);
    } catch (err) {
      const comment = getErrorMessage(err);
      const httpStatus = getErrorStatus(err, 400);
      res.status(httpStatus).json({
        status: 'FAILED',
        comment,
        error: comment,
      });
    }
  });

  app.post('/api/polygon/upload/:method', upload.any(), async (req: Request, res: Response) => {
    const method = String(req.params.method);
    if (!isValidPolygonMethod(method)) {
      res.status(400).json({
        status: 'FAILED',
        comment: `Invalid Polygon API method name: "${method}"`,
        error: `Invalid Polygon API method name: "${method}"`,
      });
      return;
    }

    try {
      const bodyFields = { ...((req.body ?? {}) as Record<string, unknown>) };
      const profileName = typeof bodyFields.profile === 'string' ? bodyFields.profile : undefined;
      delete bodyFields.profile;

      const client = resolveClient(profileName);
      const params = coerceMethodParams(method, bodyFields);

      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      let primaryFileName: string | undefined;

      for (const f of files) {
        if (!primaryFileName && f.originalname) {
          primaryFileName = f.originalname;
        }
        if (method === 'problem.saveTest' && f.fieldname === 'file' && params.testInput === undefined) {
          params.testInput = f.buffer;
        } else {
          params[f.fieldname] = f.buffer;
        }
      }

      if (
        !params.name &&
        primaryFileName &&
        (method === 'problem.saveStatementResource' ||
          method === 'problem.saveFile' ||
          method === 'problem.saveSolution')
      ) {
        params.name = sanitizeFilename(primaryFileName, 'upload.bin');
      }

      const raw = await client.callRaw(method, params, {
        transport: 'multipart',
        fileName: primaryFileName,
      });

      res.json({
        status: 'OK',
        result: raw.result,
      });
    } catch (err) {
      const comment = getErrorMessage(err);
      const httpStatus = getErrorStatus(err, 400);
      res.status(httpStatus).json({
        status: 'FAILED',
        comment,
        error: comment,
      });
    }
  });

  // -------------------------------------------------------------------------
  // Local Problem Workspace
  // -------------------------------------------------------------------------
  app.get('/api/workspace', async (req: Request, res: Response) => {
    try {
      if (req.query.view === 'mcp-history') {
        res.set('Cache-Control', 'no-store');
        const targetDir = resolveWorkspaceDir(req.query.dir);
        const realDir = resolveRealPath(targetDir);
        assertWorkspaceDirAllowed(targetDir, realDir);
        const exists = hasProblemWorkspace(realDir);
        res.json(exists
          ? { exists, dir: targetDir, mcpHistory: await readMcpAuditHistory(realDir) }
          : { exists, dir: targetDir });
        return;
      }
      const targetDir = resolveTargetDir(req.query.dir);
      const exists = hasProblemWorkspace(targetDir);
      if (!exists) {
        res.json({ exists: false, dir: targetDir });
        return;
      }
      const project = await loadProblemWorkspace(targetDir);
      res.json({ exists: true, dir: targetDir, project });
    } catch (err) {
      res.status(getErrorStatus(err)).json({ ok: false, error: getErrorMessage(err) });
    }
  });

  app.post('/api/workspace/init', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as InitWorkspaceOptions & { dir?: string };
      validateWorkspaceOptions(body);
      if (body.checker !== undefined && (typeof body.checker !== 'string' || !body.checker.trim())) {
        throw new Error('Field "checker" must be a non-empty string.');
      }
      for (const field of ['includeLibraries', 'interactive', 'overwrite'] as const) {
        if (body[field] !== undefined && typeof body[field] !== 'boolean') {
          throw new Error(`Field "${field}" must be a boolean.`);
        }
      }
      validateWorkspaceProblemId(body.problemId);
      validateWorkspaceLanguages(body.languages);
      const targetDir = resolveTargetDir(body.dir);
      const project = await initProblemWorkspace(targetDir, {
        name: body.name,
        problemId: body.problemId,
        languages: body.languages,
        timeLimit: body.timeLimit,
        memoryLimit: body.memoryLimit,
        interactive: body.interactive,
        inputFile: body.inputFile,
        outputFile: body.outputFile,
        testset: body.testset,
        format: body.format,
        overwrite: body.overwrite,
        checker: body.checker?.trim(),
        includeLibraries: body.includeLibraries,
      });
      res.json({ ok: true, exists: true, dir: targetDir, project });
    } catch (err) {
      res.status(getErrorStatus(err)).json({ ok: false, error: getErrorMessage(err) });
    }
  });

  app.put('/api/workspace', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        dir?: string;
        project?: ProblemWorkspace;
        format?: 'json' | 'yaml';
      };
      if (!body.project || typeof body.project !== 'object') {
        res.status(400).json({ ok: false, error: 'Field "project" is required.' });
        return;
      }
      const targetDir = resolveTargetDir(body.dir);
      const saved = await saveProblemWorkspace(targetDir, body.project, { format: body.format });
      res.json({ ok: true, dir: targetDir, project: saved });
    } catch (err) {
      res.status(getErrorStatus(err)).json({ ok: false, error: getErrorMessage(err) });
    }
  });

  app.post('/api/workspace/resource', upload.any(), async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as { dir?: string; name?: string };
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      const uploaded = files[0];
      if (!uploaded) {
        res.status(400).json({ ok: false, error: 'No resource file uploaded.' });
        return;
      }
      const targetDir = resolveTargetDir(body.dir);
      const resourceName = sanitizeFilename(body.name || uploaded.originalname || 'resource.bin', 'resource.bin');
      const saved = await saveWorkspaceResourceFile(targetDir, resourceName, uploaded.buffer);
      res.json({
        ok: true,
        name: saved.name,
        size: saved.size,
        relativePath: saved.relativePath,
        path: saved.path,
      });
    } catch (err) {
      res.status(getErrorStatus(err)).json({ ok: false, error: getErrorMessage(err) });
    }
  });

  app.post('/api/workspace/pull', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        problemId?: number | string;
        dir?: string;
        profile?: string;
        testset?: string;
        includeTests?: boolean;
        includeResources?: boolean;
        includeFiles?: boolean;
        includeSolutions?: boolean;
        includeJudgeTests?: boolean;
        format?: 'json' | 'yaml';
        pin?: string;
      };
      const problemId = Number(body.problemId);
      if (!Number.isInteger(problemId) || problemId <= 0) {
        res.status(400).json({ ok: false, error: 'A valid positive integer "problemId" is required.' });
        return;
      }
      const targetDir = resolveTargetDir(body.dir);
      const client = resolveClient(body.profile);
      const project = await pullProblemFromPolygon(client, problemId, targetDir, {
        testset: body.testset,
        includeTests: body.includeTests,
        includeResources: body.includeResources,
        includeFiles: body.includeFiles,
        includeSolutions: body.includeSolutions,
        includeJudgeTests: body.includeJudgeTests,
        format: body.format,
        pin: body.pin,
      });
      res.json({ ok: true, dir: targetDir, project });
    } catch (err) {
      const msg = getErrorMessage(err);
      res.status(getErrorStatus(err)).json({ ok: false, error: msg });
    }
  });

  app.post('/api/workspace/push', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        problemId?: number | string;
        dir?: string;
        profile?: string;
        sections?: Array<PushSection | string>;
        languages?: string[];
        testset?: string;
        commit?: boolean;
        commitMessage?: string;
        minorChanges?: boolean;
        stopOnError?: boolean;
        pin?: string;
      };
      const problemId = Number(body.problemId);
      if (!Number.isInteger(problemId) || problemId <= 0) {
        res.status(400).json({ ok: false, error: 'A valid positive integer "problemId" is required.' });
        return;
      }
      const targetDir = resolveTargetDir(body.dir);
      const client = resolveClient(body.profile);
      const result = await pushProblemToPolygon(client, problemId, targetDir, {
        sections: body.sections,
        languages: body.languages,
        testset: body.testset,
        commit: body.commit,
        commitMessage: body.commitMessage,
        minorChanges: body.minorChanges,
        stopOnError: body.stopOnError,
        pin: body.pin,
      });
      res.json({
        ok: result.ok,
        problemId: result.problemId,
        steps: result.steps,
        ...(result.commitResult ? { commitResult: result.commitResult } : {}),
      });
    } catch (err) {
      const msg = getErrorMessage(err);
      res.status(getErrorStatus(err)).json({ ok: false, error: msg, steps: [] });
    }
  });

  const publishWorkspace = (createOnly: boolean) => async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as PublishWorkspaceOptions & { dir?: string; profile?: string };
      validateWorkspaceOptions(body);
      for (const field of ['create', 'commit', 'minorChanges', 'stopOnError', 'clearEmptyScript'] as const) {
        if (body[field] !== undefined && typeof body[field] !== 'boolean') {
          throw new Error(`Field "${field}" must be a boolean.`);
        }
      }
      if (createOnly && body.create === false) {
        throw new Error('Field "create" cannot be false on the publish/create route.');
      }
      const create = createOnly || body.create === true;
      validateWorkspaceProblemId(body.problemId);
      if (create && body.problemId !== undefined) {
        throw new Error('Choose either a problemId or create, not both.');
      }
      if (body.profile !== undefined && (typeof body.profile !== 'string' || !body.profile.trim())) {
        throw new Error('Field "profile" must be a non-empty string.');
      }
      validateWorkspaceLanguages(body.languages);
      if (body.sections !== undefined && (!Array.isArray(body.sections) || body.sections.length === 0)) {
        throw new Error('Field "sections" must be a non-empty array.');
      }
      for (const field of ['testset', 'commitMessage', 'pin'] as const) {
        if (body[field] !== undefined && typeof body[field] !== 'string') {
          throw new Error(`Field "${field}" must be a string.`);
        }
      }
      const targetDir = resolveTargetDir(body.dir);
      const profileName = body.profile?.trim();
      if (create && !profileName) {
        throw new Error('An explicit Polygon profile is required to create a problem.');
      }
      const client = resolveClient(profileName);
      const result = await publishProblemWorkspace(client, targetDir, {
        create,
        problemId: body.problemId,
        sections: body.sections,
        languages: body.languages,
        testset: body.testset,
        commit: body.commit,
        commitMessage: body.commitMessage,
        minorChanges: body.minorChanges,
        stopOnError: body.stopOnError,
        clearEmptyScript: body.clearEmptyScript,
        pin: body.pin,
      });
      res.json(result);
    } catch (err) {
      res.status(getErrorStatus(err)).json({ ok: false, error: getErrorMessage(err), steps: [] });
    }
  };
  app.post('/api/workspace/publish', publishWorkspace(false));
  app.post('/api/workspace/publish/create', publishWorkspace(true));

  // Unknown API route -> 404 JSON
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({
      status: 'FAILED',
      comment: 'API endpoint not found',
      error: 'API endpoint not found',
    });
  });

  // -------------------------------------------------------------------------
  // Static SPA Serving (packages/web/dist) or API-only Landing Page
  // -------------------------------------------------------------------------
  let hasStaticUi = false;
  if (!options.disableStatic) {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const resolvedStatic = options.staticDir
      ? path.resolve(options.staticDir)
      : resolveDefaultStaticDir(currentDir);

    const indexPath = resolvedStatic ? path.join(resolvedStatic, 'index.html') : null;
    if (resolvedStatic && indexPath && fs.statSync(indexPath, { throwIfNoEntry: false })?.isFile()) {
      hasStaticUi = true;
      const sendInjectedIndex = (_req: Request, res: Response) => {
        const rawHtml = fs.readFileSync(indexPath, 'utf8');
        const injected = requireAuth ? injectTokenMeta(rawHtml, authToken) : rawHtml;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(injected);
      };

      app.get('/', sendInjectedIndex);
      app.get('/index.html', sendInjectedIndex);
      app.use(express.static(resolvedStatic, { index: false }));
      app.get('*', sendInjectedIndex);
    }
  }

  if (!hasStaticUi) {
    if (options.requireStaticUi) {
      throw new Error('Built Web UI not found. Run `npm run build:web` in a source checkout or reinstall a release that includes the Web UI.');
    }
    app.get('/', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(buildApiOnlyLandingHtml(SERVER_VERSION));
    });
  }

  // Global Express error handler (including multer & JSON parse errors)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const msg = getErrorMessage(err);
    res.status(getErrorStatus(err, 400)).json({ status: 'FAILED', comment: msg, error: msg });
  });

  app.authToken = authToken;
  app.hasStaticUi = hasStaticUi;

  return app;
}
