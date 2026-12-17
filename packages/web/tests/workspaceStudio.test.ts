import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProblemsDashboardView } from '../src/views/ProblemsDashboardView';
import { WorkspaceStudioView } from '../src/views/WorkspaceStudioView';
import { Modal } from '../src/components/Modal';
import { api } from '../src/lib/api';
import type { ProblemWorkspace } from '../src/types/polygon';
import { HookHarness, deferred, settle } from './hookHarness';

vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  ...((await import('./hookHarness')).hookRuntime),
  useLayoutEffect: (await import('./hookHarness')).hookRuntime.useEffect,
}));

const state = vi.hoisted(() => ({ app: {} as Record<string, any> }));
const translation = vi.hoisted(() => Object.assign((key: string) => key, { raw: (key: string) => key }));
vi.mock('../src/context/AppContext', () => ({ useApp: () => state.app }));
vi.mock('../src/lib/i18n', () => ({ useI18n: () => ({ t: translation, polygonLanguages: [], locale: 'en' }) }));

type Element = React.ReactElement<any>;

function nodes(source: React.ReactNode, predicate: (node: Element) => boolean): Element[] {
  const found: Element[] = [];
  React.Children.forEach(source, (node) => {
    if (!React.isValidElement<any>(node)) return;
    if (predicate(node)) found.push(node);
    found.push(...nodes(node.props.children, predicate));
  });
  return found;
}

function text(source: React.ReactNode): string {
  return React.Children.toArray(source).map((node) => React.isValidElement<any>(node)
    ? text(node.props.children) : typeof node === 'string' || typeof node === 'number' ? String(node) : '').join('');
}

const project = (problemId?: number): ProblemWorkspace => ({
  name: 'sum', problemId,
  info: { inputFile: 'stdin', outputFile: 'stdout', timeLimit: 1000, memoryLimit: 256, interactive: false },
  statements: { english: { name: 'Sum', legend: '', input: '', output: '' } }, script: 'gen 1 > $',
});

describe('workspace menu, initialization and publication', () => {
  let harness: HookHarness<ReturnType<typeof WorkspaceStudioView>>;
  const root = () => harness.flush();
  const find = (predicate: (node: Element) => boolean) => {
    const result = nodes(root(), predicate)[0];
    if (!result) throw new Error('Expected workspace control not found');
    return result;
  };
  const button = (label: string) => find((node) => node.type === 'button' && text(node.props.children) === label);
  const modal = () => find((node) => node.type === Modal);
  const confirm = () => {
    const control = nodes(modal().props.footer, (node) => node.type === 'button' && text(node.props.children) === 'common.confirm')[0];
    control.props.onClick();
  };
  const submit = (label: string) => find((node) => node.type === 'form' && nodes(node.props.children,
    (child) => child.type === 'button' && text(child.props.children) === label).length > 0)
    .props.onSubmit({ preventDefault: vi.fn() });
  const flush = async () => {
    await settle();
    harness.flush();
    await settle();
    harness.flush();
  };

  beforeEach(() => {
    const consumed = new Set<number>();
    state.app = {
      isDesktop: false, workspaceDir: 'C:/local', activeProblemId: null, activeProfile: 'contest',
      setWorkspaceDir: vi.fn(), selectProblem: vi.fn(), setActiveTab: vi.fn(), menuSignal: null,
      consumeMenuSignal: vi.fn((nonce: number) => { if (consumed.has(nonce)) return false; consumed.add(nonce); return true; }),
      toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
    };
    vi.spyOn(api, 'getWorkspace').mockResolvedValue({ exists: true, dir: 'C:/local', project: project() });
    vi.spyOn(api, 'saveWorkspace').mockImplementation(async (payload) => ({ ok: true, dir: 'C:/local', project: payload.project }));
    vi.spyOn(api, 'initWorkspace').mockResolvedValue({ ok: true, exists: true, dir: 'C:/local', project: project() });
    vi.spyOn(api, 'publishWorkspace').mockResolvedValue({ ok: true, problemId: 91, created: true, steps: [] });
    vi.spyOn(api, 'pushWorkspace').mockResolvedValue({ ok: true, steps: [] });
    vi.spyOn(api, 'pullWorkspace').mockResolvedValue({ ok: true, dir: 'C:/local', project: project(91) });
    harness = new HookHarness(WorkspaceStudioView);
  });

  afterEach(() => {
    harness.unmount();
    vi.restoreAllMocks();
  });

  it('waits for initial workspace loading and saves one time per menu nonce', async () => {
    const pending = deferred<Awaited<ReturnType<typeof api.getWorkspace>>>();
    vi.mocked(api.getWorkspace).mockReturnValue(pending.promise);
    state.app.menuSignal = { action: 'save-workspace', nonce: 1 };
    root();
    expect(state.app.consumeMenuSignal).not.toHaveBeenCalled();
    pending.resolve({ exists: true, dir: 'C:/local', project: project() });
    await flush();
    harness.rerender();
    await flush();
    expect(api.saveWorkspace).toHaveBeenCalledTimes(1);
  });

  it('ignores stale workspace loads after directory input changes', async () => {
    const pending = deferred<Awaited<ReturnType<typeof api.getWorkspace>>>();
    vi.mocked(api.getWorkspace).mockReturnValueOnce(pending.promise);
    root();
    find((node) => node.type === 'input' && node.props.value === 'C:/local').props.onChange({ target: { value: 'C:/other' } });
    pending.resolve({ exists: true, dir: 'C:/local', project: project() });
    await flush();
    expect(find((node) => node.type === 'input' && node.props.value === 'C:/other')).toBeDefined();
    expect(state.app.setWorkspaceDir).not.toHaveBeenCalled();
    expect(nodes(root(), (node) => node.type === 'textarea')).toHaveLength(0);
  });

  it('opens initialization directly from a separate dashboard action without a profile', async () => {
    Object.assign(state.app, {
      activeProfile: null, activeProblemId: 42, problemsList: [], problemCache: {},
      prefetchAllState: { total: 0, done: 0, running: false },
    });
    const dashboard = new HookHarness(ProblemsDashboardView);
    const dashboardRoot = dashboard.flush();
    const isCreate = (node: Element) => node.type === 'button' && text(node.props.children) === 'desktop.newLocalProblem';
    const create = nodes(dashboardRoot, isCreate)[0];
    expect(create.props).toMatchObject({ type: 'button', className: 'btn btn-primary' });
    expect(nodes(dashboardRoot, (node) => node.type === 'form' && nodes(node.props.children, isCreate).length > 0)).toHaveLength(0);
    create.props.onClick();
    dashboard.unmount();

    expect(state.app.setActiveTab).toHaveBeenCalledWith('workspace');
    expect(state.app.selectProblem).not.toHaveBeenCalled();
    expect(find((node) => node.props.id === 'workspace-init-name').props.value).toBe('my-problem');
    expect(api.getWorkspace).not.toHaveBeenCalled();
    expect(api.initWorkspace).not.toHaveBeenCalled();

    find((node) => node.props.id === 'workspace-init-name').props.onChange({ target: { value: 'my-draft' } });
    button('desktop.newLocalProblem').props.onClick();
    expect(find((node) => node.props.id === 'workspace-init-name').props.value).toBe('my-draft');

    harness.unmount();
    harness = new HookHarness(WorkspaceStudioView);
    root();
    await flush();
    expect(api.getWorkspace).toHaveBeenCalledOnce();
  });

  it('tracks project edits, confirms discard and resets initialization defaults', async () => {
    vi.mocked(api.getWorkspace).mockResolvedValue({ exists: false, dir: 'C:/local' });
    root();
    await flush();
    const selector = find((node) => node.type === 'select' && node.props.id === 'workspace-checker');
    expect(nodes(selector.props.children, (node) => node.type === 'option').map((node) => node.props.value))
      .toEqual(['exact', 'tokens', 'integers', 'integer', 'float-4', 'float-6', 'float-9', 'yes-no', 'custom']);
    selector.props.onChange({ target: { value: 'custom' } });
    find((node) => node.type === 'input' && node.props['aria-describedby'] === 'workspace-libraries-hint')
      .props.onChange({ target: { checked: false } });
    await submit('workspace.initWorkspace');
    await flush();
    expect(api.initWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ checker: 'custom', includeLibraries: false }));
    find((node) => node.type === 'input' && node.props.value === 'stdin').props.onChange({ target: { value: 'sum.in' } });
    button('desktop.newLocalProblem').props.onClick();
    expect(modal().props.open).toBe(true);
    expect(text(modal().props.children)).toContain('common.discardChangesConfirm');
    modal().props.onClose();
    root();
    expect(find((node) => node.type === 'input' && node.props.value === 'sum.in')).toBeDefined();
    button('desktop.newLocalProblem').props.onClick();
    confirm();
    root();
    expect(find((node) => node.type === 'select').props.value).toBe('tokens');
    expect(find((node) => node.type === 'input' && node.props['aria-describedby'] === 'workspace-libraries-hint').props.checked).toBe(true);
    await submit('workspace.initWorkspace');
    expect(api.initWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ checker: 'tokens', includeLibraries: true, timeLimit: 1000, memoryLimit: 256, interactive: false }));
  });

  it('preserves draft protection for the desktop new-problem signal', async () => {
    root();
    await flush();
    find((node) => node.type === 'input' && node.props.value === 'stdin').props.onChange({ target: { value: 'sum.in' } });
    state.app.menuSignal = { action: 'new-problem', nonce: 1 };
    harness.rerender();
    expect(modal().props.open).toBe(true);
    expect(text(modal().props.children)).toContain('common.discardChangesConfirm');
    confirm();
    expect(find((node) => node.props.id === 'workspace-init-name')).toBeDefined();
  });

  it('requires explicit confirmation, retains partial result steps and reuses created ID on retry', async () => {
    root();
    await flush();
    button('workspace.createRemote').props.onClick();
    expect(api.publishWorkspace).not.toHaveBeenCalled();
    expect(modal().props.open).toBe(true);
    vi.mocked(api.publishWorkspace).mockResolvedValueOnce({ ok: false, problemId: 91, created: true, steps: [{ section: 'tests', ok: false, error: 'upload failed' }] });
    confirm();
    await flush();
    expect(api.publishWorkspace).toHaveBeenCalledWith(expect.objectContaining({ create: true, problemId: undefined, profile: 'contest' }));
    expect(state.app.selectProblem).toHaveBeenCalledWith(91);
    state.app.activeProblemId = 91;
    harness.rerender();
    expect(text(root())).toContain('upload failed');
    button('workspace.publish').props.onClick();
    await flush();
    expect(api.publishWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ create: false, problemId: 91, profile: 'contest' }));
    expect(vi.mocked(api.saveWorkspace).mock.calls.at(-1)?.[0].project.problemId).toBe(91);
  });

  it('recovers ID persisted by core after a thrown publication failure', async () => {
    root();
    await flush();
    button('workspace.createRemote').props.onClick();
    vi.mocked(api.publishWorkspace).mockImplementationOnce(async () => {
      vi.mocked(api.getWorkspace).mockResolvedValue({ exists: true, dir: 'C:/local', project: project(92) });
      throw new Error('connection lost after create');
    });
    confirm();
    await flush();
    expect(button('workspace.publish')).toBeDefined();
    expect(state.app.selectProblem).toHaveBeenCalledWith(92);
    expect(text(root())).toContain('connection lost after create');
    button('workspace.publish').props.onClick();
    await flush();
    expect(api.publishWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ create: false, problemId: 92 }));
  });

  it('reuses an ID discovered on disk before publication instead of creating another problem', async () => {
    root();
    await flush();
    button('workspace.createRemote').props.onClick();
    vi.mocked(api.getWorkspace).mockResolvedValue({ exists: true, dir: 'C:/local', project: project(93) });
    confirm();
    await flush();
    expect(api.publishWorkspace).toHaveBeenCalledWith(expect.objectContaining({ create: false, problemId: 93 }));
  });

  it('keeps explicit desktop cancellation quiet and allows another confirmed attempt', async () => {
    root();
    await flush();
    button('workspace.createRemote').props.onClick();
    vi.mocked(api.publishWorkspace).mockResolvedValueOnce({ ok: false, canceled: true, steps: [] });
    confirm();
    await flush();
    expect(state.app.toast.success).not.toHaveBeenCalled();
    expect(state.app.toast.warning).not.toHaveBeenCalled();
    expect(state.app.toast.error).not.toHaveBeenCalled();
    expect(button('workspace.createRemote').props.disabled).toBe(false);
  });

  it('blocks repeat creation and stale saves when a failed create cannot recover its ID', async () => {
    root();
    await flush();
    button('workspace.createRemote').props.onClick();
    vi.mocked(api.publishWorkspace).mockRejectedValueOnce(new Error('unknown creation result'));
    confirm();
    await flush();
    expect(button('workspace.createRemote').props.disabled).toBe(true);
    button('workspace.createRemote').props.onClick();
    button('workspace.saveLocal').props.onClick();
    await flush();
    expect(api.publishWorkspace).toHaveBeenCalledTimes(1);
    expect(api.saveWorkspace).toHaveBeenCalledTimes(1);
    find((node) => node.type === 'input' && node.props.type === 'number' && node.props.min === 1)
      .props.onChange({ target: { value: '94' } });
    await submit('workspace.pushToPolygon');
    expect(api.pushWorkspace).toHaveBeenCalledWith(expect.objectContaining({ problemId: 94 }));
    expect(api.saveWorkspace).toHaveBeenCalledTimes(1);
  });

  it('keeps manual push and pull scoped to explicit active profile', async () => {
    root();
    await flush();
    find((node) => node.type === 'input' && node.props.type === 'number' && node.props.min === 1)
      .props.onChange({ target: { value: '91' } });
    await submit('workspace.pushToPolygon');
    await flush();
    expect(api.pushWorkspace).toHaveBeenCalledWith(expect.objectContaining({ problemId: 91, profile: 'contest' }));
    await submit('workspace.pullFromPolygon');
    await flush();
    expect(api.pullWorkspace).toHaveBeenCalledWith(expect.objectContaining({ problemId: 91, profile: 'contest' }));
  });
});
