import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CodeEditor } from '../src/components/CodeEditor';
import { Modal } from '../src/components/Modal';
import { api } from '../src/lib/api';
import type { PolygonApiMethodSpec, PolygonTest } from '../src/types/polygon';
import { ApiPlaygroundView } from '../src/views/ApiPlaygroundView';
import { TestsGroupsView } from '../src/views/TestsGroupsView';
import { HookHarness, deferred, settle } from './hookHarness';

vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  ...(await import('./hookHarness')).hookRuntime,
}));

const app = vi.hoisted(() => ({
  activeProfile: 'contest',
  activeProblemId: 42,
  activeProblemBundle: { tests: [] as PolygonTest[], script: '', testGroups: [] },
  updateProblemCache: vi.fn(),
  toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));
const translation = vi.hoisted(() => Object.assign((key: string) => key, { raw: (key: string) => key }));
vi.mock('../src/context/AppContext', () => ({ useApp: () => app }));
vi.mock('../src/lib/i18n', () => ({ useI18n: () => ({ t: translation }) }));

type Element = React.ReactElement<{
  children?: React.ReactNode;
  id?: string;
  title?: string;
  open?: boolean;
  footer?: React.ReactNode;
  onClick?: () => void;
  onChange?: (event: { target: { value: string } }) => void;
  onSubmit?: (event: { preventDefault: () => void }) => Promise<void>;
}>;

function find(source: React.ReactNode, predicate: (node: Element) => boolean): Element | undefined {
  for (const node of React.Children.toArray(source)) {
    if (!React.isValidElement<Element['props']>(node)) continue;
    if (predicate(node)) return node;
    const child = find(node.props.children, predicate);
    if (child) return child;
  }
}

describe('secondary Polygon views', () => {
  let panel: HookHarness<React.ReactNode>;
  const mount = (view: () => React.JSX.Element) => {
    const shell = new HookHarness(view).flush();
    const Component = shell.type as React.FunctionComponent;
    panel = new HookHarness(() => Component(shell.props));
    panel.flush();
  };
  const control = (predicate: (node: Element) => boolean, source = panel.flush()) => {
    const node = find(source, predicate);
    if (!node) throw new Error('Expected view control not found');
    return node.props;
  };
  const button = (label: string, source?: React.ReactNode) => control((node) => (
    node.type === 'button' && (node.props.children === label ||
      Boolean(find(node.props.children, (child) => child.props.children === label)))
  ), source);
  const submit = (id?: string) => control((node) => node.type === 'form' && node.props.id === id)
    .onSubmit!({ preventDefault: vi.fn() });

  beforeEach(() => {
    vi.clearAllMocks();
    app.activeProblemBundle.tests = [];
  });
  afterEach(() => {
    panel?.unmount();
    vi.restoreAllMocks();
  });

  it('edits a generated sample without sending cached input or replacing empty overrides', async () => {
    const generated: PolygonTest = {
      index: 1, manual: false, input: 'generated input', useInStatements: true,
      inputForStatement: '', inputForStatements: 'old input',
      outputForStatement: '', outputForStatements: 'old answer',
    };
    app.activeProblemBundle.tests = [generated];
    const responses: Record<string, unknown> = {
      'problem.tests': [generated], 'problem.script': '', 'problem.viewTestGroup': [], 'problem.saveTest': undefined,
    };
    const call = vi.spyOn(api, 'callPolygon').mockImplementation(async (method) => {
      if (!Object.hasOwn(responses, method)) throw new Error(`Unexpected API method: ${method}`);
      return responses[method] as never;
    });
    mount(TestsGroupsView);
    button('common.edit').onClick!();
    await submit('save-test-form');
    await settle();

    const saved = call.mock.calls.find(([method]) => method === 'problem.saveTest')?.[1];
    expect(saved).toMatchObject({ testIndex: 1, testInputForStatements: '', testOutputForStatements: '' });
    expect(saved).not.toHaveProperty('testInput');
    expect(call.mock.calls.map(([method]) => method)).not.toContain('problem.testInput');
    expect(call.mock.calls.map(([method]) => method)).not.toContain('problem.testAnswer');
    expect(app.updateProblemCache).toHaveBeenCalledWith(42, { sampleTests: [{ index: 1, input: '', output: '' }] });
  });

  it('sends material JSON once-encoded and preserves an explicitly cleared value', async () => {
    const method: PolygonApiMethodSpec = {
      name: 'problem.setMaterial', category: 'materials', responseType: 'json',
      description: 'Save a publishable material configuration.',
      parameters: [{ name: 'items', type: 'json', multiline: true }],
    };
    vi.spyOn(api, 'getPolygonMethods').mockResolvedValue([method]);
    const call = vi.spyOn(api, 'callPolygonRaw').mockResolvedValue({ status: 'OK' });
    mount(ApiPlaygroundView);
    await settle();
    const editItems = (value: string) => control((node) => node.props.id === 'api-items')
      .onChange!({ target: { value } });

    await submit();
    const items = [{ type: 'FILE', name: 'guide.pdf' }];
    editItems(JSON.stringify(items, null, 2));
    await submit();
    editItems('');
    await submit();

    expect(call.mock.calls).toEqual([
      ['problem.setMaterial', {}, 'contest'],
      ['problem.setMaterial', { items: JSON.stringify(items) }, 'contest'],
      ['problem.setMaterial', { items: '' }, 'contest'],
    ]);
  });

  it('keeps newly selected sample input and answer when older reads finish last', async () => {
    app.activeProblemBundle.tests = [1, 2].map((index) => ({ index, manual: false, useInStatements: true }));
    const oldInput = deferred<string>();
    const oldAnswer = deferred<string>();
    const newInput = deferred<string>();
    const newAnswer = deferred<string>();
    const requests = { 'problem.testInput': [oldInput, newInput], 'problem.testAnswer': [oldAnswer, newAnswer] };
    vi.spyOn(api, 'callPolygon').mockImplementation((method, params) =>
      requests[method as keyof typeof requests][Number(params?.testIndex) - 1].promise as never);
    mount(TestsGroupsView);

    const modal = () => control((node) => node.type === Modal && node.props.open === true);
    control((node) => node.props.title === 'tests.viewInput').onClick!();
    button('common.close', modal().footer).onClick!();
    const rows = React.Children.toArray(control((node) => node.type === 'tbody').children);
    control((node) => node.props.title === 'tests.viewAnswer', rows[1]).onClick!();
    button('tests.input', modal().children).onClick!();
    newInput.resolve('new input');
    newAnswer.resolve('new answer');
    await settle();
    oldInput.resolve('old input');
    oldAnswer.reject(new Error('stale answer error'));
    await settle();

    const pane = () => control((node) => node.type === CodeEditor, modal().children);
    expect(pane()).toMatchObject({ label: 'tests.input', value: 'new input' });
    button('tests.answer', modal().children).onClick!();
    expect(pane()).toMatchObject({ label: 'tests.answer', value: 'new answer' });
  });
});
