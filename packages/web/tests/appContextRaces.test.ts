import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../src/context/AppContext';
import { api } from '../src/lib/api';
import { HookHarness, deferred, settle } from './hookHarness';

vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  ...((await import('./hookHarness')).hookRuntime),
}));

const translation = vi.hoisted(() => Object.assign((key: string) => key, { raw: (key: string) => key }));
vi.mock('../src/lib/i18n', () => ({ useI18n: () => ({ t: translation, setLocale: () => {} }) }));

const complete = (checker = 'remote') => ({
  info: { inputFile: 'stdin', outputFile: 'stdout', timeLimit: 1000, memoryLimit: 256, interactive: false },
  statements: {}, statementResources: [], tests: [], script: '', generalDescription: '', generalTutorial: '',
  tags: [], files: { sourceFiles: [], resourceFiles: [], auxFiles: [] }, solutions: [], checker,
  validator: '', validatorTests: [], interactor: '', testGroups: [], packages: [], failedCount: 0,
});

describe('AppContext cache and menu race guards', () => {
  let profile: string;
  let menu: (action: string, payload?: unknown) => void;
  let harness: HookHarness<ReturnType<typeof AppProvider>>;
  const context = () => harness.flush().props.value;

  beforeEach(async () => {
    profile = 'alpha';
    vi.stubGlobal('window', { setTimeout: vi.fn(), pypDesktop: { isDesktop: true, onMenuAction: (callback: typeof menu) => { menu = callback; return () => {}; } } });
    vi.stubGlobal('document', { documentElement: { classList: { add: vi.fn(), remove: vi.fn() } } });
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() });
    vi.spyOn(api, 'getHealth').mockResolvedValue({ ok: true, version: '1.1.0', workspaceDir: '' } as never);
    vi.spyOn(api, 'getProfiles').mockImplementation(async () => ({ active: profile, profiles: [] } as never));
    vi.spyOn(api, 'callPolygon').mockResolvedValue([]);
    vi.spyOn(api, 'setNativeTheme').mockResolvedValue();
    vi.spyOn(api, 'onUpdateState').mockReturnValue(() => {});
    vi.spyOn(api, 'getUpdateState').mockResolvedValue({ status: 'idle', currentVersion: '1.1.0' });
    vi.spyOn(api, 'hasNativePrefetch').mockReturnValue(true);
    vi.spyOn(api, 'onPrefetchProgress').mockReturnValue(() => {});
    harness = new HookHarness(() => AppProvider({ children: null }));
    harness.flush();
    await settle();
    harness.flush();
    await settle();
    harness.flush();
  });

  afterEach(() => {
    harness.unmount();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('consumes each native save signal once and routes saves to workspace', () => {
    menu('save-workspace');
    const current = context();
    expect(current.activeTab).toBe('workspace');
    const nonce = current.menuSignal.nonce;
    expect(current.consumeMenuSignal(nonce)).toBe(true);
    expect(current.consumeMenuSignal(nonce)).toBe(false);
    expect(context().menuSignal).toBeNull();
  });

  it('merges local cache edits made during native prefetch into committed and returned bundles', async () => {
    const pending = deferred<Record<string, unknown>>();
    vi.spyOn(api, 'prefetchProblemBundle').mockReturnValue(pending.promise);
    const request = context().prefetchProblem(7);
    context().updateProblemCache(7, { checker: 'edited.cpp', tags: ['edited'] });
    pending.resolve(complete());
    const result = await request;
    expect(result).toMatchObject({ checker: 'edited.cpp', tags: ['edited'], fetchStatus: 'complete' });
    expect(context().problemCache[7]).toMatchObject({ checker: 'edited.cpp', tags: ['edited'] });
  });

  it('rejects stale prefetch completions after forced replacement', async () => {
    const older = deferred<Record<string, unknown>>();
    const newer = deferred<Record<string, unknown>>();
    vi.spyOn(api, 'prefetchProblemBundle').mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
    const first = context().prefetchProblem(7);
    const second = context().prefetchProblem(7, { force: true });
    newer.resolve(complete('new.cpp'));
    await second;
    older.resolve(complete('old.cpp'));
    expect(await first).toBeNull();
    expect(context().problemCache[7].checker).toBe('new.cpp');
  });

  it('rejects old cache callbacks even after switching alpha to beta and back to alpha', async () => {
    const staleUpdate = context().updateProblemCache;
    profile = 'beta';
    await context().refreshProfiles();
    harness.flush();
    profile = 'alpha';
    await context().refreshProfiles();
    harness.flush();
    staleUpdate(7, { checker: 'stale.cpp' });
    expect(context().problemCache[7]).toBeUndefined();
    context().updateProblemCache(7, { checker: 'current.cpp' });
    expect(context().problemCache[7].checker).toBe('current.cpp');
  });

  it('does not reuse partial bundles as complete cache hits', async () => {
    const prefetch = vi.spyOn(api, 'prefetchProblemBundle').mockResolvedValue({ info: complete().info, failedCount: 1 });
    await context().prefetchProblem(7);
    expect(context().problemCache[7].fetchStatus).toBe('partial');
    prefetch.mockResolvedValue(complete());
    await context().prefetchProblem(7);
    await context().prefetchProblem(7);
    expect(prefetch).toHaveBeenCalledTimes(2);
  });

  it('rejects in-flight native bundles from a previous profile', async () => {
    const pending = deferred<Record<string, unknown>>();
    vi.spyOn(api, 'prefetchProblemBundle').mockReturnValue(pending.promise);
    const request = context().prefetchProblem(7);
    profile = 'beta';
    await context().refreshProfiles();
    harness.flush();
    pending.resolve(complete('alpha.cpp'));
    expect(await request).toBeNull();
    expect(context().problemCache).toEqual({});
  });

  it('also protects local edits during HTTP worker-pool prefetch', async () => {
    vi.mocked(api.hasNativePrefetch).mockReturnValue(false);
    const pending = deferred<unknown>();
    vi.mocked(api.callPolygon).mockImplementation((method) => {
      if (method === 'problem.checker') return pending.promise as never;
      if (method === 'problem.info') return Promise.resolve(complete().info) as never;
      if (method === 'problem.statements') return Promise.resolve({}) as never;
      if (method === 'problem.files') return Promise.resolve(complete().files) as never;
      if (['problem.script', 'problem.viewGeneralDescription', 'problem.viewGeneralTutorial', 'problem.validator', 'problem.interactor'].includes(method)) return Promise.resolve('') as never;
      return Promise.resolve([]) as never;
    });
    const request = context().prefetchProblem(7);
    context().updateProblemCache(7, { checker: 'edited.cpp' });
    pending.resolve('remote.cpp');
    expect(await request).toMatchObject({ checker: 'edited.cpp', fetchStatus: 'complete' });
    expect(context().problemCache[7].checker).toBe('edited.cpp');
  });

  it('does not commit or schedule more work after prefetch-all cancellation', async () => {
    const pending = Array.from({ length: 3 }, () => deferred<Record<string, unknown>>());
    const prefetch = vi.spyOn(api, 'prefetchProblemBundle');
    for (const request of pending) prefetch.mockReturnValueOnce(request.promise);
    const run = context().prefetchAllProblems([1, 2, 3, 4].map((id) => ({ id, name: `problem-${id}` })));
    context().cancelPrefetchAll();
    for (const request of pending) request.resolve(complete());
    await run;
    expect(prefetch).toHaveBeenCalledTimes(3);
    expect(context().problemCache).toEqual({});
    expect(context().prefetchAllState).toMatchObject({ running: false, canceled: true });
  });
});
