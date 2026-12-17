import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PolygonClient, type PolygonClientOptions } from './client.js';
import { DEFAULT_POLYGON_API_URL } from './signer.js';

export interface PolygonProfile {
  name: string;
  apiKey: string;
  apiSecret: string;
  apiUrl: string;
  defaultLang?: string;
  pin?: string;
}

export interface MaskedPolygonProfile {
  name: string;
  apiKey: string;
  apiUrl: string;
  secretMasked: string;
  defaultLang?: string;
  hasPin: boolean;
}

export interface PypConfig {
  activeProfile: string | null;
  defaultLang: string;
  workspaceDir?: string;
  profiles: Record<string, PolygonProfile>;
}

export interface SaveProfileInput {
  name: string;
  apiKey: string;
  apiSecret?: string;
  apiUrl?: string;
  defaultLang?: string;
  pin?: string;
  setActive?: boolean;
}

export interface UpdateConfigInput {
  defaultLang?: string;
  workspaceDir?: string;
}

/**
 * Masks an API secret so it can be displayed safely in UI/CLI/logs.
 */
export function maskSecret(secret: string): string {
  if (!secret) return '';
  if (secret.length <= 4) {
    return '*'.repeat(secret.length);
  }
  if (secret.length <= 8) {
    return `${secret.slice(0, 2)}${'*'.repeat(secret.length - 4)}${secret.slice(-2)}`;
  }
  return `${secret.slice(0, 4)}****${secret.slice(-4)}`;
}

export function maskProfile(profile: PolygonProfile): MaskedPolygonProfile {
  return {
    name: profile.name,
    apiKey: profile.apiKey,
    apiUrl: profile.apiUrl,
    secretMasked: maskSecret(profile.apiSecret),
    defaultLang: profile.defaultLang,
    hasPin: Boolean(profile.pin),
  };
}

export function getDefaultConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  if (env.PYP_CONFIG_PATH && env.PYP_CONFIG_PATH.trim()) {
    return path.resolve(env.PYP_CONFIG_PATH.trim());
  }
  return path.join(os.homedir(), '.pyp', 'config.json');
}

function normalizeApiUrl(apiUrl?: string): string {
  const cleaned = (apiUrl ?? DEFAULT_POLYGON_API_URL).trim();
  return (cleaned || DEFAULT_POLYGON_API_URL).replace(/\/+$/, '');
}

function createEmptyConfig(): PypConfig {
  return {
    activeProfile: null,
    defaultLang: 'en',
    profiles: Object.create(null) as Record<string, PolygonProfile>,
  };
}

/**
 * Persistent credential & config store saved in `~/.pyp/config.json` (mode 0600 where supported),
 * with environment variable overrides (`POLYGON_API_KEY`, `POLYGON_API_SECRET`, `POLYGON_API_URL`, `POLYGON_PIN`).
 */
export class ProfileStore {
  private readonly configPath: string;

  constructor(configPath?: string) {
    this.configPath = configPath ? path.resolve(configPath) : getDefaultConfigPath();
  }

  getConfigPath(): string {
    return this.configPath;
  }

  load(): PypConfig {
    let raw: string;
    try {
      raw = fs.readFileSync(this.configPath, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return createEmptyConfig();
      throw err;
    }

    let parsed: Partial<PypConfig>;
    try {
      const value = JSON.parse(raw) as unknown;
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error('Config root must be a JSON object');
      }
      parsed = value as Partial<PypConfig>;
      if (parsed.profiles !== undefined) {
        if (!parsed.profiles || typeof parsed.profiles !== 'object' || Array.isArray(parsed.profiles)) {
          throw new Error('Config profiles must be a JSON object');
        }
        for (const [key, profile] of Object.entries(parsed.profiles)) {
          if (
            !profile || typeof profile !== 'object' || Array.isArray(profile) ||
            typeof profile.apiKey !== 'string' || !profile.apiKey.trim() ||
            typeof profile.apiSecret !== 'string' || !profile.apiSecret.trim() ||
            (profile.name !== undefined && (typeof profile.name !== 'string' || !profile.name.trim() || profile.name.trim() !== key)) ||
            (profile.apiUrl !== undefined && typeof profile.apiUrl !== 'string') ||
            (profile.defaultLang !== undefined && typeof profile.defaultLang !== 'string') ||
            (profile.pin !== undefined && typeof profile.pin !== 'string')
          ) {
            throw new Error(`Invalid credential profile "${key}"`);
          }
        }
      }
    } catch (err) {
      const backupPath = `${this.configPath}.corrupt.${Date.now()}.${randomBytes(4).toString('hex')}`;
      let backupMessage = 'backup could not be created; original file preserved';
      try {
        fs.writeFileSync(backupPath, raw, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
        backupMessage = `backed up to "${backupPath}"`;
      } catch {
      }
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Corrupt PYP config at "${this.configPath}" (${backupMessage}): ${detail}`,
        { cause: err },
      );
    }

    const profiles: Record<string, PolygonProfile> = Object.create(null) as Record<string, PolygonProfile>;

    if (parsed.profiles && typeof parsed.profiles === 'object') {
      for (const [key, value] of Object.entries(parsed.profiles)) {
        if (!value || typeof value !== 'object') continue;
        const name = typeof value.name === 'string' && value.name.trim() ? value.name.trim() : key;
        if (typeof value.apiKey !== 'string' || typeof value.apiSecret !== 'string') {
          continue;
        }
        profiles[name] = {
          name,
          apiKey: value.apiKey,
          apiSecret: value.apiSecret,
          apiUrl: normalizeApiUrl(value.apiUrl),
          defaultLang: typeof value.defaultLang === 'string' ? value.defaultLang : undefined,
          pin: typeof value.pin === 'string' && value.pin.length > 0 ? value.pin : undefined,
        };
      }
    }

    const activeProfile =
      typeof parsed.activeProfile === 'string' && profiles[parsed.activeProfile]
        ? parsed.activeProfile
        : null;

    return {
      activeProfile,
      defaultLang:
        typeof parsed.defaultLang === 'string' && parsed.defaultLang.trim()
          ? parsed.defaultLang.trim()
          : 'en',
      workspaceDir:
        typeof parsed.workspaceDir === 'string' && parsed.workspaceDir.trim()
          ? parsed.workspaceDir.trim()
          : undefined,
      profiles,
    };
  }

  save(config: PypConfig): void {
    this.load();
    const dir = path.dirname(this.configPath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    try {
      fs.chmodSync(dir, 0o700);
    } catch {
      // Best-effort on Windows / restricted filesystems
    }

    const payload = JSON.stringify(config, null, 2) + '\n';
    const tmpPath = `${this.configPath}.tmp.${process.pid}.${Date.now()}.${randomBytes(4).toString('hex')}`;
    let descriptor: number | undefined;
    try {
      descriptor = fs.openSync(tmpPath, 'wx', 0o600);
      fs.writeFileSync(descriptor, payload, 'utf8');
      fs.fsyncSync(descriptor);
      fs.closeSync(descriptor);
      descriptor = undefined;
      fs.renameSync(tmpPath, this.configPath);
      try {
        fs.chmodSync(this.configPath, 0o600);
      } catch {
        // Best-effort on Windows / restricted filesystems
      }
    } catch (err) {
      if (descriptor !== undefined) fs.closeSync(descriptor);
      try {
        fs.rmSync(tmpPath, { force: true });
      } catch {
        // Best-effort cleanup
      }
      throw err;
    }
  }

  listProfiles(): MaskedPolygonProfile[] {
    const config = this.load();
    return Object.values(config.profiles)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(maskProfile);
  }

  getProfile(name: string): PolygonProfile | null {
    const config = this.load();
    return config.profiles[name] ?? null;
  }

  getMaskedProfile(name: string): MaskedPolygonProfile | null {
    const profile = this.getProfile(name);
    return profile ? maskProfile(profile) : null;
  }

  getActiveProfileName(): string | null {
    return this.load().activeProfile;
  }

  /**
   * Resolves credentials using:
   * 1. Explicitly named profile (if `name` is provided).
   * 2. Environment variables (`POLYGON_API_KEY` + `POLYGON_API_SECRET`, optional `POLYGON_API_URL` / `POLYGON_PIN`).
   * 3. Active saved profile in `~/.pyp/config.json`.
   */
  resolveProfile(name?: string, env: NodeJS.ProcessEnv = process.env): PolygonProfile | null {
    const config = this.load();

    if (name && name.trim()) {
      const trimmed = name.trim();
      if (config.profiles[trimmed]) {
        return config.profiles[trimmed];
      }
      if (trimmed === 'env') {
        return this.fromEnv(env, config.defaultLang);
      }
      return null;
    }

    const envProfile = this.fromEnv(env, config.defaultLang);
    if (envProfile) {
      return envProfile;
    }

    if (config.activeProfile && config.profiles[config.activeProfile]) {
      return config.profiles[config.activeProfile];
    }

    return null;
  }

  getActiveProfile(env: NodeJS.ProcessEnv = process.env): PolygonProfile | null {
    return this.resolveProfile(undefined, env);
  }

  private fromEnv(env: NodeJS.ProcessEnv, fallbackLang?: string): PolygonProfile | null {
    const apiKey = env.POLYGON_API_KEY?.trim();
    const apiSecret = env.POLYGON_API_SECRET?.trim();
    if (!apiKey || !apiSecret) {
      return null;
    }
    return {
      name: 'env',
      apiKey,
      apiSecret,
      apiUrl: normalizeApiUrl(env.POLYGON_API_URL),
      defaultLang: env.PYP_LANG?.trim() || fallbackLang,
      pin: env.POLYGON_PIN?.trim() || undefined,
    };
  }

  saveProfile(input: SaveProfileInput): MaskedPolygonProfile {
    const name = input.name?.trim();
    if (!name) {
      throw new Error('Profile name is required');
    }
    const apiKey = input.apiKey?.trim();
    if (!apiKey) {
      throw new Error('API key is required');
    }

    const config = this.load();
    const existing = config.profiles[name];
    const resolvedSecret =
      input.apiSecret !== undefined && input.apiSecret.trim() !== ''
        ? input.apiSecret.trim()
        : existing?.apiSecret;

    if (!resolvedSecret) {
      throw new Error('API secret is required when creating a new profile');
    }

    const profile: PolygonProfile = {
      name,
      apiKey,
      apiSecret: resolvedSecret,
      apiUrl: normalizeApiUrl(input.apiUrl ?? existing?.apiUrl),
      defaultLang: input.defaultLang ?? existing?.defaultLang,
      pin: input.pin !== undefined ? (input.pin.trim() || undefined) : existing?.pin,
    };

    config.profiles[name] = profile;

    if (input.setActive === true || !config.activeProfile) {
      config.activeProfile = name;
    }

    this.save(config);
    return maskProfile(profile);
  }

  deleteProfile(name: string): { deleted: boolean; activeProfile: string | null } {
    const config = this.load();
    if (!config.profiles[name]) {
      return { deleted: false, activeProfile: config.activeProfile };
    }

    delete config.profiles[name];
    if (config.activeProfile === name) {
      const remaining = Object.keys(config.profiles).sort();
      config.activeProfile = remaining[0] ?? null;
    }

    this.save(config);
    return { deleted: true, activeProfile: config.activeProfile };
  }

  setActiveProfile(name: string): PolygonProfile {
    const config = this.load();
    const profile = config.profiles[name];
    if (!profile) {
      throw new Error(`Profile "${name}" does not exist`);
    }
    config.activeProfile = name;
    this.save(config);
    return profile;
  }

  updateConfig(updates: UpdateConfigInput): PypConfig {
    const config = this.load();
    if (updates.defaultLang !== undefined && updates.defaultLang.trim()) {
      config.defaultLang = updates.defaultLang.trim();
    }
    if (updates.workspaceDir !== undefined) {
      const trimmed = updates.workspaceDir.trim();
      config.workspaceDir = trimmed || undefined;
    }
    this.save(config);
    return config;
  }

  createClient(
    profileName?: string,
    clientOptions: Partial<PolygonClientOptions> = {},
    env: NodeJS.ProcessEnv = process.env,
  ): PolygonClient {
    const profile = this.resolveProfile(profileName, env);
    if (!profile) {
      throw new Error(
        profileName
          ? `Polygon profile "${profileName}" not found`
          : 'No active Polygon profile configured. Add a profile or set POLYGON_API_KEY and POLYGON_API_SECRET.',
      );
    }

    return new PolygonClient({
      apiKey: profile.apiKey,
      apiSecret: profile.apiSecret,
      baseUrl: profile.apiUrl,
      defaultPin: profile.pin,
      ...clientOptions,
    });
  }
}
