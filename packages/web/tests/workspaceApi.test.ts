import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, type PypDesktopApi } from '../src/lib/api';
import { deferred } from './hookHarness';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function desktop(bridge: Partial<PypDesktopApi>) {
  vi.stubGlobal('window', { pypDesktop: { isDesktop: true, platform: 'win32', ...bridge } });
}

describe('workspace initialization and publication transport', () => {
  it('sends default tokens checker and bundled libraries through desktop initialization', async () => {
    const initWorkspace = vi.fn().mockResolvedValue({ ok: true });
    desktop({ initWorkspace });
    await api.initWorkspace({ name: 'sum' });
    expect(initWorkspace).toHaveBeenCalledWith({ name: 'sum', checker: 'tokens', includeLibraries: true });
    await api.initWorkspace({ checker: 'custom', includeLibraries: false });
    expect(initWorkspace).toHaveBeenLastCalledWith({ checker: 'custom', includeLibraries: false });
  });

  it('prefers desktop publication and preserves explicit profile, partial results and created ID', async () => {
    const result = { ok: false, problemId: 91, created: true, steps: [{ section: 'tests', ok: false }] };
    const publishWorkspace = vi.fn().mockResolvedValue(result);
    desktop({ publishWorkspace });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const payload = { dir: 'local', profile: 'contest', create: true, sections: ['tests'] };
    expect(await api.publishWorkspace(payload)).toEqual(result);
    expect(publishWorkspace).toHaveBeenCalledWith(payload);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses authenticated HTTP fallback when desktop lacks publication', async () => {
    desktop({});
    vi.stubGlobal('document', { querySelector: () => ({ getAttribute: () => 'session-token' }) });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => JSON.stringify({ ok: true, problemId: 92, created: false, steps: [] }) });
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    const payload = { dir: 'local', profile: 'explicit', problemId: 92, create: false, commit: true };
    await api.publishWorkspace(payload, { signal: controller.signal });
    expect(fetchMock).toHaveBeenCalledWith('/api/workspace/publish', expect.objectContaining({
      method: 'POST', body: JSON.stringify(payload), signal: controller.signal,
      headers: expect.objectContaining({ 'X-PYP-Token': 'session-token' }),
    }));
  });

  it('preserves desktop cancellation without retrying through HTTP', async () => {
    const result = { ok: false, canceled: true, steps: [] };
    desktop({ publishWorkspace: vi.fn().mockResolvedValue(result) });
    expect(await api.publishWorkspace({ profile: 'contest', create: true })).toEqual(result);
  });

  it('does not create a problem for a pre-aborted publication', async () => {
    const publishWorkspace = vi.fn();
    desktop({ publishWorkspace });
    const controller = new AbortController();
    controller.abort();
    await expect(api.publishWorkspace({ profile: 'contest', create: true }, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(publishWorkspace).not.toHaveBeenCalled();
  });

  it('rejects aborted desktop waits and safely ignores late completion', async () => {
    const pending = deferred<{ ok: boolean; steps: [] }>();
    desktop({ publishWorkspace: vi.fn().mockReturnValue(pending.promise) });
    const controller = new AbortController();
    const request = api.publishWorkspace({ profile: 'contest', create: true }, { signal: controller.signal });
    controller.abort();
    await expect(request).rejects.toMatchObject({ name: 'AbortError' });
    pending.resolve({ ok: true, steps: [] });
  });
});
