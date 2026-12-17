import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { Layout } from '../src/components/Layout';
import type { ActiveTab } from '../src/types/polygon';
import { ApiPlaygroundView } from '../src/views/ApiPlaygroundView';
import { AuthSettingsView } from '../src/views/AuthSettingsView';
import { HookHarness } from './hookHarness';

vi.mock('react', async (importOriginal) => {
  const { hookRuntime } = await import('./hookHarness');
  return { ...await importOriginal<typeof import('react')>(), ...hookRuntime, useLayoutEffect: hookRuntime.useEffect };
});

vi.mock('../src/context/AppContext', () => ({ AppProvider: vi.fn(), useApp: () => app }));
vi.mock('../src/lib/i18n', () => ({
  I18nProvider: vi.fn(),
  useI18n: () => ({ locale: 'en', locales: [], t: (key: string) => key }),
}));

const app = {
  activeTab: 'dashboard' as ActiveTab,
  setActiveTab: (tab: ActiveTab) => { app.activeTab = tab; },
  profiles: [],
  workspaceDir: '',
  updateState: { status: 'idle' },
  prefetchAllState: { running: false },
  setVcsCommitOpen: vi.fn(),
  setVcsDiscardOpen: vi.fn(),
};

type Element = React.ReactElement<{
  children?: React.ReactNode;
  onClick?: () => void;
  'aria-current'?: string;
  'aria-labelledby'?: string;
  'data-nav'?: string;
}>;

function find(source: React.ReactNode, predicate: (node: Element) => boolean): Element | undefined {
  for (const node of React.Children.toArray(source)) {
    if (!React.isValidElement<Element['props']>(node)) continue;
    if (predicate(node)) return node;
    const child = find(node.props.children, predicate);
    if (child) return child;
  }
}

function findButton(source: React.ReactNode, text: string) {
  return find(source, (node) => node.type === 'button' && React.Children.toArray(node.props.children).includes(text));
}

function mountApp(initialTab?: ActiveTab) {
  app.activeTab = 'dashboard';
  const browser = new EventTarget();
  const entries: Array<{ pypTab?: ActiveTab }> = [{ pypTab: initialTab }];
  let index = 0;
  const traverse = (target: number) => {
    if (target < 0 || target >= entries.length) return;
    index = target;
    browser.dispatchEvent(Object.assign(new Event('popstate'), { state: entries[index] }));
  };
  const history = {
    get state() { return entries[index]; },
    pushState: vi.fn((state: typeof entries[number]) => { entries.splice(++index, entries.length, state); }),
    replaceState: vi.fn((state: typeof entries[number]) => { entries[index] = state; }),
    back: () => traverse(index - 1),
    forward: () => traverse(index + 1),
  };
  vi.stubGlobal('window', Object.assign(browser, { history }));

  const Navigation = App().props.children.props.children.type as () => React.JSX.Element;
  const navigation = new HookHarness(Navigation);
  const layout = new HookHarness(() => Layout({ children: navigation.result.props.children }));
  const route = () => {
    const ProfileScopedViews = navigation.rerender().props.children.type as () => React.JSX.Element;
    const Router = ProfileScopedViews().type as () => React.JSX.Element;
    return Router();
  };
  const sidebar = (tab: ActiveTab) => find(layout.rerender(), (node) => node.props['data-nav'] === tab);
  const unmount = () => { navigation.unmount(); layout.unmount(); };
  navigation.flush();
  return { history, route, sidebar, unmount };
}

describe('Settings API Playground navigation', () => {
  let mounted: ReturnType<typeof mountApp> | undefined;

  afterEach(() => {
    mounted?.unmount();
    vi.unstubAllGlobals();
  });

  it('opens Playground from Settings, keeps Settings highlighted, and traverses history without duplicates', () => {
    const { history, route, sidebar } = mounted = mountApp();
    expect(sidebar('playground')).toBeUndefined();
    sidebar('settings')?.props.onClick?.();
    expect(route().type).toBe(AuthSettingsView);

    const settings = new HookHarness(AuthSettingsView);
    const advanced = find(settings.flush(), (node) => node.props['aria-labelledby'] === 'settings-advanced-title');
    findButton(advanced?.props.children, 'nav.apiPlayground')?.props.onClick?.();
    settings.unmount();

    const PlaygroundPage = route().type as () => React.JSX.Element;
    const playground = PlaygroundPage();
    expect(find(playground, (node) => node.type === ApiPlaygroundView)).toBeDefined();
    expect(sidebar('settings')?.props['aria-current']).toBe('page');
    findButton(playground, 'common.back')?.props.onClick?.();
    expect(route().type).toBe(AuthSettingsView);
    history.forward();
    expect(route().type).toBe(PlaygroundPage);
    expect(history.pushState.mock.calls.map(([state]) => state.pypTab)).toEqual(['settings', 'playground']);
  });

  it('restores an existing Settings history entry without pushing a new entry', () => {
    const { history, route } = mounted = mountApp('settings');
    expect(route().type).toBe(AuthSettingsView);
    expect(history.pushState).not.toHaveBeenCalled();
    expect(history.replaceState).not.toHaveBeenCalled();
  });
});
