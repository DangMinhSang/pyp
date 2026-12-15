import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, textToBase64, type PypDesktopApi } from '../src/lib/api';

describe('api dual-mode client (Desktop IPC primary + HTTP fallback)', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('routes all calls through window.pypDesktop when in Desktop mode', async () => {
    const mockDesktop: Partial<PypDesktopApi> = {
      isDesktop: true,
      platform: 'win32',
      getHealth: vi.fn().mockResolvedValue({
        ok: true,
        version: '1.0.0',
        activeProfile: 'default',
        workspaceDir: 'C:\\problems',
        isDesktop: true,
      }),
      callPolygon: vi.fn().mockResolvedValue({
        status: 'OK',
        result: [{ id: 42, name: 'A + B' }],
      }),
      pickFolder: vi.fn().mockResolvedValue('C:\\picked-dir'),
      downloadPolygon: vi.fn().mockResolvedValue({
        ok: true,
        savedPath: 'C:\\Downloads\\pkg.zip',
      }),
    };

    (globalThis as { window?: unknown }).window = { pypDesktop: mockDesktop };

    expect(api.isDesktop()).toBe(true);

    const health = await api.getHealth();
    expect(health.isDesktop).toBe(true);
    expect(health.activeProfile).toBe('default');
    expect(mockDesktop.getHealth).toHaveBeenCalledTimes(1);

    const problems = await api.callPolygon('problems.list', {
      showDeleted: false,
      omitted: undefined,
      clearNotes: '',
    });
    expect(problems).toEqual([{ id: 42, name: 'A + B' }]);
    expect(mockDesktop.callPolygon).toHaveBeenCalledWith('problems.list', {
      profile: undefined,
      params: { showDeleted: false, clearNotes: '' },
    });

    const folder = await api.pickFolder('C:\\');
    expect(folder).toBe('C:\\picked-dir');

    const dl = await api.downloadPolygon('problem.package', { problemId: 42, packageId: 7 }, 'pkg.zip');
    expect(dl.savedPath).toBe('C:\\Downloads\\pkg.zip');
  });

  it('falls back to /api/* HTTP endpoints when window.pypDesktop is absent', async () => {
    (globalThis as { window?: unknown }).window = {};
    expect(api.isDesktop()).toBe(false);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ status: 'OK', result: { timeLimit: 1000 } }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const info = await api.callPolygon<{ timeLimit: number }>('problem.info', { problemId: 99 });
    expect(info.timeLimit).toBe(1000);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/polygon/call/problem.info',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('throws ApiError when Polygon returns FAILED status', async () => {
    const mockDesktop: Partial<PypDesktopApi> = {
      isDesktop: true,
      platform: 'win32',
      callPolygon: vi.fn().mockResolvedValue({
        status: 'FAILED',
        comment: 'Invalid apiSig',
      }),
    };
    (globalThis as { window?: unknown }).window = { pypDesktop: mockDesktop };

    await expect(api.callPolygon('problems.list')).rejects.toThrow('Invalid apiSig');
  });

  it('encodes UTF-8 Vietnamese/Chinese text to base64 accurately', () => {
    const sample = 'Bài toán A + B — 算法竞赛';
    const b64 = textToBase64(sample);
    const decoded = Buffer.from(b64, 'base64').toString('utf8');
    expect(decoded).toBe(sample);
  });

  it('routes in-app updater IPC calls when running in Desktop mode and falls back cleanly in web mode', async () => {
    const unsub = vi.fn();
    const mockDesktop: Partial<PypDesktopApi> = {
      isDesktop: true,
      platform: 'win32',
      getUpdateState: vi.fn().mockResolvedValue({
        status: 'available',
        currentVersion: '1.0.0',
        latestVersion: '1.1.0',
        isPortable: true,
      }),
      checkForUpdates: vi.fn().mockResolvedValue({
        status: 'available',
        currentVersion: '1.0.0',
        latestVersion: '1.1.0',
      }),
      downloadUpdate: vi.fn().mockResolvedValue({
        status: 'downloaded',
        currentVersion: '1.0.0',
        latestVersion: '1.1.0',
      }),
      installUpdate: vi.fn().mockResolvedValue({ ok: true }),
      onUpdateState: vi.fn().mockReturnValue(unsub),
    };
    (globalThis as { window?: unknown }).window = { pypDesktop: mockDesktop };

    const st = await api.getUpdateState();
    expect(st.status).toBe('available');
    expect(st.latestVersion).toBe('1.1.0');
    expect((await api.checkForUpdates()).latestVersion).toBe('1.1.0');
    expect((await api.downloadUpdate()).status).toBe('downloaded');
    expect((await api.installUpdate()).ok).toBe(true);
    const off = api.onUpdateState(() => {});
    off();
    expect(unsub).toHaveBeenCalledTimes(1);

    // Web fallback
    (globalThis as { window?: unknown }).window = {};
    const webState = await api.getUpdateState();
    expect(webState.status).toBe('idle');
    expect((await api.installUpdate()).ok).toBe(false);
  });

  it('routes single-IPC prefetchProblemBundle and onPrefetchProgress when in Desktop mode', async () => {
    const unsub = vi.fn();
    const mockDesktop: Partial<PypDesktopApi> = {
      isDesktop: true,
      platform: 'win32',
      prefetchProblem: vi.fn().mockResolvedValue({
        problemId: 101,
        loadedAt: 123456,
        info: { inputFile: 'stdin', outputFile: 'stdout', timeLimit: 1000, memoryLimit: 256, interactive: false },
        sampleTests: [{ index: 1, input: '2 3\n', output: '5\n' }],
      }),
      onPrefetchProgress: vi.fn().mockReturnValue(unsub),
    };
    (globalThis as { window?: unknown }).window = { pypDesktop: mockDesktop };

    expect(api.hasNativePrefetch()).toBe(true);
    const bundle = await api.prefetchProblemBundle({ problemId: 101, concurrency: 8 });
    expect(bundle?.problemId).toBe(101);
    expect(mockDesktop.prefetchProblem).toHaveBeenCalledWith({ problemId: 101, concurrency: 8 });

    const off = api.onPrefetchProgress(() => {});
    off();
    expect(unsub).toHaveBeenCalledTimes(1);

    (globalThis as { window?: unknown }).window = {};
    expect(api.hasNativePrefetch()).toBe(false);
    expect(await api.prefetchProblemBundle({ problemId: 101 })).toBeNull();
  });
});
