import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { maskSecret, ProfileStore } from '../src/profiles.js';

const tempDirs: string[] = [];

function makeTempConfigPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyp-profiles-test-'));
  tempDirs.push(dir);
  return path.join(dir, 'config.json');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('ProfileStore & secret masking', () => {
  it('masks secrets safely without leaking full value', () => {
    expect(maskSecret('')).toBe('');
    expect(maskSecret('abc')).toBe('***');
    expect(maskSecret('12345678')).toBe('12****78');
    expect(maskSecret('super-secret-token-9999')).toBe('supe****9999');
  });

  it('saves, lists, edits (preserving secret when omitted), activates, and deletes profiles', () => {
    const configPath = makeTempConfigPath();
    const store = new ProfileStore(configPath);

    expect(store.listProfiles()).toEqual([]);
    expect(store.getActiveProfileName()).toBeNull();

    const p1 = store.saveProfile({
      name: 'main',
      apiKey: 'key-main',
      apiSecret: 'secret-main-12345',
      apiUrl: 'https://polygon.codeforces.com/api/',
    });
    expect(p1.name).toBe('main');
    expect(p1.apiUrl).toBe('https://polygon.codeforces.com/api');
    expect(p1.secretMasked).toBe('secr****2345');
    expect(store.getActiveProfileName()).toBe('main');

    // Editing without apiSecret preserves existing secret
    store.saveProfile({
      name: 'main',
      apiKey: 'key-main-v2',
      apiSecret: '',
    });
    const loadedMain = store.getProfile('main');
    expect(loadedMain?.apiKey).toBe('key-main-v2');
    expect(loadedMain?.apiSecret).toBe('secret-main-12345');

    // Adding a second profile without setActive keeps 'main' active
    store.saveProfile({
      name: 'contest',
      apiKey: 'key-contest',
      apiSecret: 'secret-contest-9999',
      setActive: false,
    });
    expect(store.getActiveProfileName()).toBe('main');
    expect(store.listProfiles().map((p) => p.name)).toEqual(['contest', 'main']);

    // Switch active profile
    store.setActiveProfile('contest');
    expect(store.getActiveProfileName()).toBe('contest');

    // Delete active profile switches active to remaining profile
    const delRes = store.deleteProfile('contest');
    expect(delRes).toEqual({ deleted: true, activeProfile: 'main' });
    expect(store.getProfile('contest')).toBeNull();

    // Update global config fields
    const cfg = store.updateConfig({ defaultLang: 'vi', workspaceDir: '/tmp/prob' });
    expect(cfg.defaultLang).toBe('vi');
    expect(cfg.workspaceDir).toBe('/tmp/prob');
  });

  it('supports environment variable overrides and creates configured PolygonClient', () => {
    const configPath = makeTempConfigPath();
    const store = new ProfileStore(configPath);

    store.saveProfile({
      name: 'saved',
      apiKey: 'saved-key',
      apiSecret: 'saved-secret',
    });

    const env = {
      POLYGON_API_KEY: 'env-key',
      POLYGON_API_SECRET: 'env-secret',
      POLYGON_API_URL: 'http://127.0.0.1:9999/api/',
      POLYGON_PIN: '4321',
    };

    const resolvedEnv = store.resolveProfile(undefined, env);
    expect(resolvedEnv?.name).toBe('env');
    expect(resolvedEnv?.apiKey).toBe('env-key');
    expect(resolvedEnv?.apiUrl).toBe('http://127.0.0.1:9999/api');
    expect(resolvedEnv?.pin).toBe('4321');

    // Explicit named profile bypasses env override
    const resolvedNamed = store.resolveProfile('saved', env);
    expect(resolvedNamed?.name).toBe('saved');
    expect(resolvedNamed?.apiKey).toBe('saved-key');

    const client = store.createClient(undefined, {}, env);
    expect(client.apiKey).toBe('env-key');
    expect(client.baseUrl).toBe('http://127.0.0.1:9999/api');
    expect(client.defaultPin).toBe('4321');
  });

  it('throws clear errors for missing secret on new profile or missing active profile', () => {
    const configPath = makeTempConfigPath();
    const store = new ProfileStore(configPath);

    expect(() => store.saveProfile({ name: 'bad', apiKey: 'k' })).toThrow(/secret/i);
    expect(() => store.createClient(undefined, {}, {})).toThrow(/No active Polygon profile/i);
  });
});
