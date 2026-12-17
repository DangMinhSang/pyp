import { Children, isValidElement, type ComponentProps, type JSX, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Modal } from '../src/components/Modal';
import { ProblemAccessPanel } from '../src/components/ProblemAccessPanel';
import { api } from '../src/lib/api';
import type { ProblemAccess } from '../src/lib/problemAccess';
import { HookHarness, deferred, settle } from './hookHarness';

vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  ...((await import('./hookHarness')).hookRuntime),
  useId: () => 'sharing-confirmation',
}));
vi.mock('react-dom', () => ({ createPortal: (node: ReactNode) => node }));
vi.mock('../src/context/AppContext', () => ({ useApp: () => app }));
vi.mock('../src/lib/i18n', () => ({ useI18n: () => ({ t: Object.assign(translate, { raw: translate }) }) }));

const translate = (key: string, values?: Record<string, string>) =>
  values ? `${key}:${Object.values(values).join(':')}` : key;
const app = { activeProfile: 'alpha', activeProblemId: 42, toast: { success: vi.fn(), error: vi.fn() } };
const reader: ProblemAccess = { login: 'reader', accessType: 'READ' };
const switches = [
  { activeProfile: 'beta', activeProblemId: 42 },
  { activeProfile: 'alpha', activeProblemId: 43 },
];

type ElementProps = { children?: ReactNode; role?: string; 'aria-label'?: string };

function elements(root: ReactNode): ReactElement<ElementProps>[] {
  return Children.toArray(root).flatMap((node) =>
    isValidElement<ElementProps>(node) ? [node, ...elements(node.props.children)] : []);
}

function host<Tag extends keyof JSX.IntrinsicElements>(root: ReactNode, tag: Tag, label?: string) {
  const node = elements(root).find((element) => element.type === tag && (label === undefined ||
    element.props['aria-label'] === label || Children.toArray(element.props.children).includes(label)));
  if (!node) throw new Error(`Missing ${tag} ${label ?? ''}`);
  return node as ReactElement<JSX.IntrinsicElements[Tag]>;
}

function confirmation(root: ReactNode) {
  const modal = elements(root).find((node) => node.type === Modal);
  if (!modal) throw new Error('Missing confirmation modal');
  return modal.props as ComponentProps<typeof Modal>;
}

describe('ProblemAccessPanel', () => {
  let panel: HookHarness<ReturnType<typeof ProblemAccessPanel>>;
  const tree = () => panel.flush();
  const call = () => vi.mocked(api.callPolygon);
  const click = (root: ReactNode, label: string) => {
    const button = host(root, 'button', label);
    if (!button.props.disabled) button.props.onClick!({} as never);
  };
  const change = (value: string) => host(tree(), 'select', 'sharing.permissionFor:reader').props.onChange!({ target: { value } } as never);
  const enterLogin = (value: string) => host(tree(), 'input').props.onChange!({ target: { value } } as never);
  const submit = () => {
    const root = tree();
    if (!host(root, 'button', 'sharing.grant').props.disabled) host(root, 'form').props.onSubmit!({ preventDefault() {} } as never);
  };

  beforeEach(() => {
    Object.assign(app, { activeProfile: 'alpha', activeProblemId: 42 });
    app.toast.success.mockClear();
    app.toast.error.mockClear();
    vi.spyOn(api, 'callPolygon').mockResolvedValue([reader]);
    panel = new HookHarness(ProblemAccessPanel);
  });

  afterEach(() => {
    panel.unmount();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(switches)('ignores late lists after switching to $activeProfile:$activeProblemId and back', async (next) => {
    const older = deferred<ProblemAccess[]>();
    const intermediate = deferred<ProblemAccess[]>();
    call().mockReturnValueOnce(older.promise).mockReturnValueOnce(intermediate.promise);
    tree();
    Object.assign(app, next);
    panel.rerender();
    expect(call()).toHaveBeenNthCalledWith(2, 'problem.accesses', { problemId: next.activeProblemId }, next.activeProfile);
    Object.assign(app, { activeProfile: 'alpha', activeProblemId: 42 });
    panel.rerender();
    await settle();
    older.resolve([{ login: 'stale', accessType: 'WRITE' }]);
    intermediate.reject(new Error('stale failure'));
    await settle();

    expect(call()).toHaveBeenCalledTimes(3);
    expect(host(tree(), 'select', 'sharing.permissionFor:reader').props.value).toBe('READ');
    expect(elements(tree()).filter((node) => node.type === 'li')).toHaveLength(1);
    expect(elements(tree()).some((node) => node.props.role === 'alert')).toBe(false);
    expect(host(tree(), 'input').props.disabled).toBe(false);
  });

  it.each(switches)('does not refresh or acknowledge a late mutation after switching to $activeProfile:$activeProblemId', async (next) => {
    const mutation = deferred<null>();
    tree();
    await settle();
    change('WRITE');
    call().mockReturnValueOnce(mutation.promise);
    click(confirmation(tree()).footer, 'common.confirm');
    expect(call()).toHaveBeenNthCalledWith(2, 'problem.setAccess', { problemId: 42, login: 'reader', accessType: 'WRITE' }, 'alpha');

    Object.assign(app, next);
    panel.rerender();
    await settle();
    change('WRITE');
    expect(confirmation(tree()).open).toBe(true);
    mutation.resolve(null);
    await settle();

    expect(call()).toHaveBeenCalledTimes(3);
    expect(call()).toHaveBeenLastCalledWith('problem.accesses', { problemId: next.activeProblemId }, next.activeProfile);
    expect(confirmation(tree()).open).toBe(true);
    expect(app.toast.success).not.toHaveBeenCalled();
    expect(app.toast.error).not.toHaveBeenCalled();
  });

  it('keeps a successful grant out of the form when list refresh fails; retry only reads', async () => {
    const mutation = deferred<null>();
    const list = deferred<ProblemAccess[]>();
    const granted: ProblemAccess = { login: 'new-user', accessType: 'READ' };
    tree();
    await settle();
    call().mockReturnValueOnce(mutation.promise).mockReturnValueOnce(list.promise);
    enterLogin(granted.login);
    submit();
    submit();
    expect(confirmation(tree()).open).toBe(false);
    expect(call()).toHaveBeenNthCalledWith(2, 'problem.setAccess', { problemId: 42, ...granted }, 'alpha');
    expect(call()).toHaveBeenCalledTimes(2);

    mutation.resolve(null);
    await settle();
    expect(call()).toHaveBeenNthCalledWith(3, 'problem.accesses', { problemId: 42 }, 'alpha');
    expect(app.toast.success).not.toHaveBeenCalled();
    list.reject(new Error('refresh offline'));
    await settle();
    expect(host(tree(), 'input').props.disabled).toBe(true);
    expect(host(tree(), 'div', 'sharing.error:refresh offline').props.role).toBe('alert');
    expect(app.toast.error).toHaveBeenCalledExactlyOnceWith('sharing.appliedRefreshFailed');
    expect(app.toast.success).not.toHaveBeenCalled();

    click(tree(), 'sharing.refresh');
    await settle();
    expect(call()).toHaveBeenLastCalledWith('problem.accesses', { problemId: 42 }, 'alpha');
    submit();
    expect(call()).toHaveBeenCalledTimes(4);
    expect(host(tree(), 'input').props.value).toBe('');
    expect(host(tree(), 'input').props.disabled).toBe(false);

    call().mockResolvedValueOnce([reader, granted]);
    click(tree(), 'sharing.refresh');
    await settle();
    expect(call()).toHaveBeenNthCalledWith(5, 'problem.accesses', { problemId: 42 }, 'alpha');
    expect(host(tree(), 'select', 'sharing.permissionFor:new-user').props.value).toBe('READ');
    expect(call()).toHaveBeenCalledTimes(5);
    expect(app.toast.success).not.toHaveBeenCalled();
  });

  it('cancels a revoke without mutating and restores focus to its trigger', async () => {
    const documentStub = {
      activeElement: null as FocusTarget | null, body: { style: { overflow: '' } },
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
    };
    class FocusTarget {
      isConnected = true;
      focus() { documentStub.activeElement = this; }
    }
    vi.stubGlobal('document', documentStub);
    vi.stubGlobal('HTMLElement', FocusTarget);
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    tree();
    await settle();
    const trigger = new FocusTarget();
    trigger.focus();
    click(tree(), 'sharing.revoke');
    let props = confirmation(tree());
    const modal = new HookHarness(() => Modal(props));
    try {
      const dialog = modal.flush();
      expect(props.title).toBe('sharing.confirmRevokeTitle');
      const cancel = new FocusTarget();
      cancel.focus();
      click(dialog, 'common.cancel');
      props = confirmation(tree());
      expect(modal.rerender()).toBeNull();
      expect(documentStub.activeElement).toBe(trigger);
      expect(host(tree(), 'select', 'sharing.permissionFor:reader').props.value).toBe('READ');
      expect(call()).toHaveBeenCalledTimes(1);
    } finally {
      modal.unmount();
    }
  });

  it('renders OWNER and @group entries read-only and blocks form bypasses', async () => {
    call().mockResolvedValueOnce([reader, { login: 'Owner', accessType: 'OWNER' }, { login: '@team', accessType: 'WRITE' }]);
    tree();
    await settle();

    for (const [login, reason] of [['Owner', 'ownerReadOnly'], ['@team', 'groupReadOnly']]) {
      const row = elements(tree()).find((node) => node.type === 'li' &&
        elements(node).some((child) => child.type === 'p' && child.props.children === login));
      expect(row).toBeDefined();
      expect(elements(row).some((node) => node.type === 'select' || node.type === 'button')).toBe(false);
      expect(host(row, 'p', `sharing.${reason}`)).toBeDefined();

      enterLogin(` ${login.toUpperCase()} `);
      submit();
      expect(host(tree(), 'div', `sharing.error:sharing.${reason}`).props.role).toBe('alert');
      expect(confirmation(tree()).open).toBe(false);
    }
    expect(call()).toHaveBeenCalledExactlyOnceWith('problem.accesses', { problemId: 42 }, 'alpha');
  });
});
