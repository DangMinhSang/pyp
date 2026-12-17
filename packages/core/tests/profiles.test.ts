import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

  it('writes config atomically without leaving temp files and backs up corrupt JSON without wiping credentials', () => {
    const configPath = makeTempConfigPath();
    const configDir = path.dirname(configPath);
    const store = new ProfileStore(configPath);

    store.saveProfile({
      name: 'prod',
      apiKey: 'prod-key',
      apiSecret: 'prod-secret-value',
    });

    const filesAfterSave = fs.readdirSync(configDir);
    expect(filesAfterSave).toEqual(['config.json']);

    // Simulate a corrupted config.json on disk
    const corruptRaw = '{ "activeProfile": "prod", "profiles": { BROKEN JSON';
    fs.writeFileSync(configPath, corruptRaw, 'utf8');

    expect(() => store.load()).toThrow(/Corrupt PYP config/i);

    // Original corrupt file must NOT be wiped and a .corrupt.<ts> backup must exist
    expect(fs.readFileSync(configPath, 'utf8')).toBe(corruptRaw);
    const backups = fs.readdirSync(configDir).filter((f) => f.startsWith('config.json.corrupt.'));
    expect(backups.length).toBe(1);
    expect(fs.readFileSync(path.join(configDir, backups[0]), 'utf8')).toBe(corruptRaw);
  });

  it('refuses malformed profile objects without discarding credentials or overwriting original JSON', () => {
    const configPath = makeTempConfigPath();
    const store = new ProfileStore(configPath);
    for (const profiles of [[], { broken: { apiKey: 'key', apiSecret: 42 } }, { broken: { name: 'other', apiKey: 'key', apiSecret: 'secret' } }]) {
      const original = JSON.stringify({ profiles });
      fs.writeFileSync(configPath, original);
      expect(() => store.updateConfig({ defaultLang: 'vi' })).toThrow(/Corrupt PYP config/);
      expect(() => store.save({ activeProfile: null, defaultLang: 'en', profiles: {} })).toThrow(/Corrupt PYP config/);
      expect(fs.readFileSync(configPath, 'utf8')).toBe(original);
    }
  });

  it('keeps original credentials and removes temporary files when atomic replacement fails', () => {
    const configPath = makeTempConfigPath();
    const store = new ProfileStore(configPath);
    store.saveProfile({ name: 'main', apiKey: 'key', apiSecret: 'secret' });
    const original = fs.readFileSync(configPath, 'utf8');
    const rename = vi.spyOn(fs, 'renameSync').mockImplementation(() => { throw new Error('replacement failed'); });
    try {
      expect(() => store.saveProfile({ name: 'main', apiKey: 'changed-key' })).toThrow('replacement failed');
    } finally {
      rename.mockRestore();
    }
    expect(fs.readFileSync(configPath, 'utf8')).toBe(original);
    expect(fs.readdirSync(path.dirname(configPath))).toEqual(['config.json']);
  });

  it('stores reserved object property names without prototype collisions', () => {
    const store = new ProfileStore(makeTempConfigPath());
    expect(store.getProfile('constructor')).toBeNull();
    expect(store.getProfile('__proto__')).toBeNull();
    store.saveProfile({ name: '__proto__', apiKey: 'key', apiSecret: 'secret' });
    expect(store.getProfile('__proto__')?.apiSecret).toBe('secret');
    expect(store.listProfiles().map((profile) => profile.name)).toEqual(['__proto__']);
    expect(store.deleteProfile('__proto__')).toEqual({ deleted: true, activeProfile: null });
  });
});
