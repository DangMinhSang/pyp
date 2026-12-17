import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  POLYGON_API_CATALOG,
  PolygonClient,
  ProfileStore,
  hasProblemWorkspace,
  initProblemWorkspace,
  loadProblemWorkspace,
  pullProblemFromPolygon,
  publishProblemWorkspace,
  pushProblemToPolygon,
  saveProblemWorkspace,
  type InitWorkspaceOptions,
  type PolygonParams,
  type ProblemWorkspace,
} from '@pyp/core';
import type {
  CoreClientHandle,
  CoreRawCallResult,
  DesktopProfileSummary,
  PypCoreAdapter,
  SaveProfileInput,
  UpdateConfigInput,
} from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CLIENT_SYMBOL = Symbol('PolygonClient');

interface WrappedCoreClientHandle extends CoreClientHandle {
  [CLIENT_SYMBOL]: PolygonClient;
}

function readDesktopVersion(): string {
  try {
    const pkgPath = path.resolve(__dirname, '../package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    return pkg.version || '1.2.0';
  } catch {
    return '1.2.0';
  }
}

function wrapPolygonClient(client: PolygonClient): WrappedCoreClientHandle {
  return {
    [CLIENT_SYMBOL]: client,

    async callRaw(method, params, options): Promise<CoreRawCallResult> {
      const effectiveParams: PolygonParams = {};
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          if (v !== undefined && v !== null) {
            effectiveParams[k] = v as PolygonParams[string];
          }
        }
      }

      if (options?.fileBuffer) {
        const field = options.fileField || 'file';
        effectiveParams[field] = options.fileBuffer;
      }

      const raw = await client.callRaw(method, effectiveParams, {
        fileName: options?.fileName,
        responseType: options?.expectBinary ? 'binary' : 'auto',
      });

      if (raw.responseType === 'binary') {
        const buf =
          raw.data ??
          (Buffer.isBuffer(raw.result)
            ? raw.result
            : raw.result instanceof Uint8Array
              ? Buffer.from(raw.result)
              : Buffer.alloc(0));
        return {
          kind: 'binary',
          buffer: buf,
          contentType: raw.contentType,
          filename: raw.filename,
        };
      }

      if (raw.responseType === 'text') {
        return {
          kind: 'text',
          text: raw.text ?? String(raw.result ?? ''),
          contentType: raw.contentType,
          filename: raw.filename,
        };
      }

      return {
        kind: 'json',
        data: raw.result,
        contentType: raw.contentType,
        filename: raw.filename,
      };
    },

    async problemsList(): Promise<unknown[]> {
      return client.problemsList();
    },
  };
}

function unwrapPolygonClient(handle: CoreClientHandle): PolygonClient {
  const client = (handle as Partial<WrappedCoreClientHandle>)[CLIENT_SYMBOL];
  if (!client) {
    throw new Error('Invalid PolygonClient handle passed to workspace operation');
  }
  return client;
}

function toProfileSummary(p: {
  name: string;
  apiKey: string;
  apiUrl: string;
  secretMasked: string;
}): DesktopProfileSummary {
  return {
    name: p.name,
    apiKey: p.apiKey,
    apiUrl: p.apiUrl,
    secretMasked: p.secretMasked,
  };
}

/**
 * Creates the production `@pyp/core` adapter used by the Electron main process.
 */
export function createCoreAdapter(configPath?: string): PypCoreAdapter {
  const store = new ProfileStore(configPath);
  const version = readDesktopVersion();

  // Keep PolygonClient instances warm per profile key to avoid re-reading config.json
  // on every call and to preserve Node's undici HTTP Keep-Alive / TLS connection pool.
  const clientCache = new Map<string, WrappedCoreClientHandle>();
  let cachedConfigFingerprint: string | null = null;
  let cachedEnvFingerprint: string | null = null;

  const readConfigFingerprint = (): string => {
    try {
      const stat = fs.statSync(store.getConfigPath());
      const digest = createHash('sha256').update(fs.readFileSync(store.getConfigPath())).digest('hex');
      return `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}:${digest}`;
    } catch {
      return 'missing';
    }
  };

  const readEnvFingerprint = (): string =>
    `${process.env.POLYGON_API_KEY ?? ''}\0${process.env.POLYGON_API_SECRET ?? ''}\0${process.env.POLYGON_API_URL ?? ''}\0${process.env.POLYGON_PIN ?? ''}`;

  const invalidateClientCache = (): void => {
    clientCache.clear();
    cachedConfigFingerprint = null;
    cachedEnvFingerprint = null;
  };

  const ensureClientCacheFresh = (): void => {
    const cfgFp = readConfigFingerprint();
    const envFp = readEnvFingerprint();
    if (
      cachedConfigFingerprint !== null &&
      (cachedConfigFingerprint !== cfgFp || cachedEnvFingerprint !== envFp)
    ) {
      clientCache.clear();
    }
    cachedConfigFingerprint = cfgFp;
    cachedEnvFingerprint = envFp;
  };

  return {
    getVersion(): string {
      return version;
    },

    getMethods(): unknown[] {
      return [...POLYGON_API_CATALOG];
    },

    async getProfilesState() {
      const config = store.load();
      const profiles = store.listProfiles().map(toProfileSummary);
      return {
        active: config.activeProfile,
        defaultLang: config.defaultLang || 'en',
        workspaceDir: config.workspaceDir,
        profiles,
      };
    },

    async saveProfile(input: SaveProfileInput) {
      const saved = store.saveProfile({
        name: input.name,
        apiKey: input.apiKey,
        apiSecret: input.apiSecret,
        apiUrl: input.apiUrl,
        setActive: input.setActive,
      });
      invalidateClientCache();
      return {
        active: store.getActiveProfileName(),
        profile: toProfileSummary(saved),
      };
    },

    async deleteProfile(name: string) {
      const result = store.deleteProfile(name);
      invalidateClientCache();
      return { active: result.activeProfile };
    },

    async activateProfile(name: string) {
      const profile = store.setActiveProfile(name);
      invalidateClientCache();
      return { active: profile.name };
    },

    async updateConfig(input: UpdateConfigInput) {
      const updated = store.updateConfig({
        defaultLang: input.defaultLang,
        workspaceDir: input.workspaceDir,
      });
      invalidateClientCache();
      return {
        defaultLang: updated.defaultLang || 'en',
        workspaceDir: updated.workspaceDir,
      };
    },

    async createClient(options) {
      // Ad-hoc credentials (e.g. testProfile with unsaved keys) bypass cache
      const profileName = options?.profile?.trim() || undefined;
      if (options?.apiKey || options?.apiSecret || options?.apiUrl) {
        const storedProfile = store.resolveProfile(profileName);
        const apiKey = options?.apiKey?.trim() || storedProfile?.apiKey;
        const apiSecret = options?.apiSecret?.trim() || storedProfile?.apiSecret;
        if (!apiKey || !apiSecret) throw new Error('Polygon API key and secret are required to test credentials');
        return wrapPolygonClient(
          new PolygonClient({
            apiKey,
            apiSecret,
            baseUrl: options?.apiUrl?.trim() || storedProfile?.apiUrl,
            defaultPin: storedProfile?.pin,
          }),
        );
      }

      ensureClientCacheFresh();
      const cacheKey = profileName === undefined ? 'default:' : `profile:${profileName}`;
      const cached = clientCache.get(cacheKey);
      if (cached) {
        return cached;
      }

      const client = store.createClient(profileName);
      const wrapped = wrapPolygonClient(client);
      clientCache.set(cacheKey, wrapped);
      return wrapped;
    },

    async workspaceExists(dir: string): Promise<boolean> {
      return hasProblemWorkspace(dir);
    },

    async loadWorkspace(dir: string): Promise<unknown> {
      return loadProblemWorkspace(dir);
    },

    async initWorkspace(dir: string, opts?: Record<string, unknown>): Promise<unknown> {
      const initOpts: InitWorkspaceOptions = {
        name: typeof opts?.name === 'string' ? opts.name : undefined,
        problemId: typeof opts?.problemId === 'number' ? opts.problemId : undefined,
        languages: Array.isArray(opts?.languages) ? (opts.languages as string[]) : undefined,
        timeLimit: typeof opts?.timeLimit === 'number' ? opts.timeLimit : undefined,
        memoryLimit: typeof opts?.memoryLimit === 'number' ? opts.memoryLimit : undefined,
        interactive: typeof opts?.interactive === 'boolean' ? opts.interactive : undefined,
        inputFile: typeof opts?.inputFile === 'string' ? opts.inputFile : undefined,
        outputFile: typeof opts?.outputFile === 'string' ? opts.outputFile : undefined,
        testset: typeof opts?.testset === 'string' ? opts.testset : undefined,
        format: opts?.format === 'yaml' || opts?.format === 'json' ? opts.format : undefined,
        overwrite: typeof opts?.overwrite === 'boolean' ? opts.overwrite : undefined,
        checker: typeof opts?.checker === 'string' ? opts.checker : undefined,
        includeLibraries: typeof opts?.includeLibraries === 'boolean' ? opts.includeLibraries : undefined,
      };
      return initProblemWorkspace(dir, initOpts);
    },

    async saveWorkspace(dir: string, project: unknown): Promise<unknown> {
      return saveProblemWorkspace(dir, project as ProblemWorkspace);
    },

    async pullWorkspace(clientHandle, problemId, dir, opts) {
      const client = unwrapPolygonClient(clientHandle);
      return pullProblemFromPolygon(client, problemId, dir, {
        includeTests: opts?.includeTests,
        includeResources: opts?.includeResources,
      });
    },

    async pushWorkspace(clientHandle, dir, opts) {
      const client = unwrapPolygonClient(clientHandle);
      const res = await pushProblemToPolygon(client, opts.problemId, dir, {
        sections: opts.sections,
        languages: opts.languages,
        commit: opts.commit,
        commitMessage: opts.commitMessage,
        minorChanges: opts.minorChanges,
      });
      return {
        ok: res.ok,
        steps: res.steps,
      };
    },

    async publishWorkspace(clientHandle, dir, opts) {
      return publishProblemWorkspace(unwrapPolygonClient(clientHandle), dir, opts);
    },
  };
}
