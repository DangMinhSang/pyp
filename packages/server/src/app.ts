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
  pullProblemFromPolygon,
  pushProblemToPolygon,
  saveProblemWorkspace,
  saveWorkspaceResourceFile,
  type PolygonClientOptions,
  type PolygonParams,
  type ProblemWorkspace,
  type PushSection,
} from '@pyp/core';
import { coerceParamValue, inferDownloadMeta, resolveDefaultStaticDir, sanitizeFilename } from './utils.js';

export const SERVER_VERSION = '1.1.0';

export interface ServerOptions {
  /** Port to listen on when using `startServer` (default: 3847). */
  port?: number;
  /** Host to bind when using `startServer` (default: '127.0.0.1'). */
  host?: string;
  /** Initial local problem workspace directory (default: config workspaceDir or process.cwd()). */
  workspaceDir?: string;
  /** Directory containing built `@pyp/web` static files (`index.html`). Auto-detected if omitted. */
  staticDir?: string;
  /** Disable static SPA serving even if `packages/web/dist` exists. */
  disableStatic?: boolean;
  /** Custom ProfileStore instance (useful for isolated tests). */
  profileStore?: ProfileStore;
  /** Optional factory override for constructing PolygonClient instances (useful for testing). */
  clientFactory?: (options: PolygonClientOptions) => PolygonClient;
}

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB

function getErrorMessage(err: unknown): string {
  if (err instanceof PolygonApiError) return err.comment;
  if (err instanceof Error) return err.message;
  return String(err);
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
    const coerced = coerceParamValue(value, paramSpec?.type);
    if (coerced !== undefined) {
      out[key] = coerced;
    }
  }
  return out;
}

/**
 * Create the Express application powering PYP's HTTP API proxy, workspace sync, and static SPA.
 */
export function createApp(options: ServerOptions = {}): Express {
  const app = express();
  const profileStore = options.profileStore ?? new ProfileStore();
  const initialConfig = profileStore.load();
  let currentWorkspaceDir = path.resolve(
    options.workspaceDir ?? initialConfig.workspaceDir ?? process.cwd()
  );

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
    return makeClient({
      apiKey: profile.apiKey,
      apiSecret: profile.apiSecret,
      baseUrl: profile.apiUrl,
      defaultPin: profile.pin,
    });
  };

  const resolveTargetDir = (requestedDir?: unknown): string => {
    if (typeof requestedDir === 'string' && requestedDir.trim()) {
      return path.resolve(requestedDir.trim());
    }
    return currentWorkspaceDir;
  };

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES },
  });

  app.use(cors());
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // -------------------------------------------------------------------------
  // Health
  // -------------------------------------------------------------------------
  app.get('/api/health', (_req: Request, res: Response) => {
    const active = profileStore.resolveProfile();
    res.json({
      ok: true,
      version: SERVER_VERSION,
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
        currentWorkspaceDir = path.resolve(body.workspaceDir.trim());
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
      res.status(400).json({ ok: false, error: getErrorMessage(err) });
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
      const httpStatus = err instanceof PolygonApiError && err.isNetworkError ? 502 : 400;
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
    try {
      const rawQuery = { ...req.query } as Record<string, unknown>;
      const profileName = typeof rawQuery.profile === 'string' ? rawQuery.profile : undefined;
      const explicitFilename = typeof rawQuery.filename === 'string' ? rawQuery.filename : undefined;
      delete rawQuery.profile;
      delete rawQuery.filename;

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
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${inferred.filename}"; filename*=UTF-8''${encodeURIComponent(inferred.filename)}`
      );
      res.setHeader('Content-Length', String(data.length));
      res.send(data);
    } catch (err) {
      const comment = getErrorMessage(err);
      const httpStatus = err instanceof PolygonApiError && err.isNetworkError ? 502 : 400;
      res.status(httpStatus).json({
        status: 'FAILED',
        comment,
        error: comment,
      });
    }
  });

  app.post('/api/polygon/upload/:method', upload.any(), async (req: Request, res: Response) => {
    const method = String(req.params.method);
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
      const httpStatus = err instanceof PolygonApiError && err.isNetworkError ? 502 : 400;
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
      const targetDir = resolveTargetDir(req.query.dir);
      const exists = hasProblemWorkspace(targetDir);
      if (!exists) {
        res.json({ exists: false, dir: targetDir });
        return;
      }
      const project = await loadProblemWorkspace(targetDir);
      res.json({ exists: true, dir: targetDir, project });
    } catch (err) {
      res.status(400).json({ ok: false, error: getErrorMessage(err) });
    }
  });

  app.post('/api/workspace/init', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        dir?: string;
        name?: string;
        problemId?: number;
        languages?: string[];
        timeLimit?: number;
        memoryLimit?: number;
        interactive?: boolean;
        inputFile?: string;
        outputFile?: string;
        testset?: string;
        format?: 'json' | 'yaml';
        overwrite?: boolean;
      };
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
      });
      res.json({ ok: true, exists: true, dir: targetDir, project });
    } catch (err) {
      res.status(400).json({ ok: false, error: getErrorMessage(err) });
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
      res.status(400).json({ ok: false, error: getErrorMessage(err) });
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
      res.status(400).json({ ok: false, error: getErrorMessage(err) });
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
      const status = err instanceof PolygonApiError && err.isNetworkError ? 502 : 400;
      res.status(status).json({ ok: false, error: msg });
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
      const status = err instanceof PolygonApiError && err.isNetworkError ? 502 : 400;
      res.status(status).json({ ok: false, error: msg, steps: [] });
    }
  });

  // Unknown API route -> 404 JSON
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({
      status: 'FAILED',
      comment: 'API endpoint not found',
      error: 'API endpoint not found',
    });
  });

  // -------------------------------------------------------------------------
  // Static SPA Serving (packages/web/dist)
  // -------------------------------------------------------------------------
  if (!options.disableStatic) {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const resolvedStatic = options.staticDir
      ? path.resolve(options.staticDir)
      : resolveDefaultStaticDir(currentDir);

    if (resolvedStatic && fs.existsSync(path.join(resolvedStatic, 'index.html'))) {
      app.use(express.static(resolvedStatic));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(resolvedStatic, 'index.html'));
      });
    }
  }

  // Global Express error handler (including multer & JSON parse errors)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const msg = getErrorMessage(err);
    res.status(400).json({ status: 'FAILED', comment: msg, error: msg });
  });

  return app;
}
