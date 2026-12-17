import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getStatementPreviewLabels } from '@pyp/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CodeEditor } from '../src/components/CodeEditor';
import {
  StatementDraftStore, StatementPreview, StatementProfileGuard, persistPolygonStatements,
  resolveStatementSamples, scheduleStatementPreview, statementSampleValues, statementSaveParams,
} from '../src/views/StatementEditorView';
import type { PolygonStatement, PolygonTest } from '../src/types/polygon';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((complete) => { resolve = complete; });
  return { promise, resolve };
}

describe('statement draft ownership', () => {
  it('preserves dirty fields during hydration, refreshes clean fields and keeps active language', () => {
    const store = new StatementDraftStore();
    store.hydrate('A', { statements: { english: { name: 'Remote', legend: 'old', notes: 'old' }, vietnamese: { name: 'Other' } } });
    store.patch('A', { activeLang: 'vietnamese' });
    store.edit('A', 'english', 'legend', 'local');
    store.edit('A', 'english', 'scoring', '');
    store.hydrate('A', { statements: { english: { name: 'Fresh', legend: 'stale', notes: 'fresh', scoring: 'remote' }, vietnamese: { name: 'Other' } } });
    expect(store.get('A').statements.english).toMatchObject({ name: 'Fresh', legend: 'local', notes: 'fresh', scoring: '' });
    expect(store.get('A').activeLang).toBe('vietnamese');
    expect(store.get('A').dirtyFields.english).toEqual(['legend', 'scoring']);
  });

  it('keeps newly added languages when remote bundle lacks them', () => {
    const store = new StatementDraftStore();
    store.addLanguage('A', 'vietnamese', { name: 'Local', legend: 'draft' });
    store.hydrate('A', { statements: { english: { name: 'Remote' } } });
    expect(store.get('A').statements.vietnamese).toMatchObject({ name: 'Local', legend: 'draft' });
    expect(store.get('A').activeLang).toBe('vietnamese');
  });

  it('late save of A acknowledges only A snapshot, never B or later A edits', async () => {
    const store = new StatementDraftStore();
    store.addLanguage('A', 'english', { name: 'A', legend: 'sent' });
    store.addLanguage('B', 'english', { name: 'B', legend: 'B draft' });
    const sent = store.get('A').statements.english;
    const pending = deferred();
    const save = vi.fn(() => pending.promise);
    const onSaved = vi.fn();
    const operation = persistPolygonStatements(store, 'A', [['english', sent]], () => true, save, onSaved);
    store.edit('B', 'english', 'legend', 'B edited');
    store.edit('A', 'english', 'legend', 'A edited while saving');
    pending.resolve();
    await operation;
    expect(store.get('B').statements.english.legend).toBe('B edited');
    expect(store.get('B').dirtyFields.english).toContain('legend');
    expect(store.get('A').statements.english.legend).toBe('A edited while saving');
    expect(store.get('A').dirtyFields.english).toEqual(['legend']);
    expect(onSaved).toHaveBeenCalledExactlyOnceWith('english', sent);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('profile switch and switch-back invalidate pending multi-language saves', async () => {
    const store = new StatementDraftStore();
    store.addLanguage('profile-A:1', 'english', { name: 'A' });
    store.addLanguage('profile-A:1', 'vietnamese', { name: 'Other' });
    const guard = new StatementProfileGuard('profile-A');
    const pending = deferred();
    const save = vi.fn(() => pending.promise);
    const onSaved = vi.fn();
    const operation = persistPolygonStatements(store, 'profile-A:1', Object.entries(store.get('profile-A:1').statements), guard.capture(), save, onSaved);
    guard.select('profile-B');
    guard.select('profile-A');
    pending.resolve();
    await expect(operation).rejects.toThrow('profile changed');
    expect(save).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
    expect(store.get('profile-A:1').dirtyFields.english).toContain('name');
    expect(store.get('profile-A:1').dirtyFields.vietnamese).toContain('name');
  });

  it('rejects stale save before any network write', async () => {
    const save = vi.fn();
    await expect(persistPolygonStatements(new StatementDraftStore(), 'A', [['english', { name: 'A' }]], () => false, save, vi.fn())).rejects.toThrow('profile changed');
    expect(save).not.toHaveBeenCalled();
  });

  it('keeps drafts dirty when save fails', async () => {
    const store = new StatementDraftStore();
    store.addLanguage('A', 'english', { name: 'A' });
    await expect(persistPolygonStatements(store, 'A', Object.entries(store.get('A').statements), () => true, () => Promise.reject(new Error('offline')), vi.fn())).rejects.toThrow('offline');
    expect(store.get('A').dirtyFields.english).toContain('name');
  });

  it('does not leak drafts across profile/problem/workspace keys', () => {
    const store = new StatementDraftStore();
    for (const key of ['profile-A:1', 'profile-A:2', 'profile-B:1', 'workspace:one', 'workspace:two']) store.addLanguage(key, 'english', { name: key });
    store.edit('profile-A:1', 'english', 'name', 'edited');
    expect(store.get('profile-B:1').statements.english.name).toBe('profile-B:1');
    expect(store.get('workspace:one').statements.english.name).toBe('workspace:one');
    expect(store.get('profile-A:2').statements.english.name).toBe('profile-A:2');
  });
});

describe('statement optional fields and sample overrides', () => {
  it('omits absent optional API fields but sends explicitly empty clears', () => {
    expect(statementSaveParams(1, 'english', { name: 'A' })).not.toHaveProperty('interaction');
    expect(statementSaveParams(1, 'english', { name: 'A' })).not.toHaveProperty('scoring');
    expect(statementSaveParams(1, 'english', { interaction: '', scoring: '' })).toMatchObject({ interaction: '', scoring: '', encoding: 'UTF-8' });
    expect(statementSaveParams(1, 'english', { interaction: 'Talk', scoring: 'Points' })).toMatchObject({ interaction: 'Talk', scoring: 'Points' });
  });

  it('uses singular then plural overrides, including intentionally empty strings', () => {
    expect(statementSampleValues({ index: 1, input: 'raw', answer: 'answer', inputForStatement: '', inputForStatements: 'plural', outputForStatement: '', outputForStatements: 'plural output' })).toEqual({ input: '', output: '' });
    expect(statementSampleValues({ index: 2, input: 'raw', answer: 'answer', inputForStatements: '', outputForStatements: '' })).toEqual({ input: '', output: '' });
    expect(statementSampleValues({ index: 3, input: 'raw', answer: 'answer' })).toEqual({ input: 'raw', output: 'answer' });
  });

  it('never fetches over empty overrides and fetches only missing sample values', async () => {
    const tests: PolygonTest[] = [
      { index: 1, manual: true, useInStatements: true, inputForStatement: '', outputForStatement: '' },
      { index: 2, manual: true, useInStatements: true, input: '2' },
      { index: 3, manual: true, useInStatements: false },
    ];
    const fetchValue = vi.fn().mockResolvedValue('fetched');
    const samples = await resolveStatementSamples(tests, 'profile-A:1', fetchValue);
    expect(samples).toEqual([{ index: 1, input: '', output: '' }, { index: 2, input: '2', output: 'fetched' }]);
    expect(fetchValue).toHaveBeenCalledExactlyOnceWith('problem.testAnswer', 2);
  });

  it('shares pending and completed sample reads per tests snapshot and profile scope', async () => {
    const tests: PolygonTest[] = [{ index: 1, manual: true, useInStatements: true }];
    const fetchValue = vi.fn().mockResolvedValue('value');
    const first = resolveStatementSamples(tests, 'A', fetchValue);
    expect(resolveStatementSamples(tests, 'A', fetchValue)).toBe(first);
    await first;
    expect(resolveStatementSamples(tests, 'A', fetchValue)).toBe(first);
    await resolveStatementSamples(tests, 'B', fetchValue);
    expect(fetchValue).toHaveBeenCalledTimes(4);
  });

  it('retries failed sample fetches instead of caching blank outputs forever', async () => {
    const tests: PolygonTest[] = [{ index: 1, manual: true, useInStatements: true, input: '1' }];
    const fetchValue = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('answer');
    expect(await resolveStatementSamples(tests, 'retry', fetchValue)).toEqual([{ index: 1, input: '1', output: '' }]);
    expect(await resolveStatementSamples(tests, 'retry', fetchValue)).toEqual([{ index: 1, input: '1', output: 'answer' }]);
  });
});

describe('preview scheduling and editor gutter', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  function clock() {
    vi.useFakeTimers();
    vi.stubGlobal('window', {
      setTimeout, clearTimeout,
      requestAnimationFrame: (callback: FrameRequestCallback) => setTimeout(() => callback(0), 16),
      cancelAnimationFrame: clearTimeout,
    });
  }

  it('waits for fetching, debounce and animation frame, then reuses compiled cache', () => {
    clock();
    const commit = vi.fn();
    const statement: PolygonStatement = { legend: 'scheduled $a+b$' };
    scheduleStatementPreview(statement, true, commit);
    vi.runAllTimers();
    expect(commit).not.toHaveBeenCalled();
    scheduleStatementPreview(statement, false, commit);
    vi.advanceTimersByTime(149);
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(16);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit.mock.calls[0][0].legend).toContain('katex');
    scheduleStatementPreview(statement, true, commit);
    expect(commit).toHaveBeenCalledTimes(1);
    scheduleStatementPreview(statement, false, commit);
    expect(commit).toHaveBeenCalledTimes(2);
    expect(commit.mock.calls[1][0]).toBe(commit.mock.calls[0][0]);
  });

  it('cancels obsolete A preview during debounce and after frame is queued', () => {
    clock();
    const stale = vi.fn();
    scheduleStatementPreview({ legend: 'cancel before timer' }, false, stale)();
    const cancel = scheduleStatementPreview({ legend: 'cancel before frame' }, false, stale);
    vi.advanceTimersByTime(150);
    cancel();
    const current = vi.fn();
    scheduleStatementPreview({ legend: 'current B preview' }, false, current);
    vi.runAllTimers();
    expect(stale).not.toHaveBeenCalled();
    expect(current).toHaveBeenCalledTimes(1);
    expect(current.mock.calls[0][0].legend).toContain('current B preview');
  });

  it('bounds preview cache and evicts least-recently-used content', () => {
    clock();
    for (let index = 0; index < 33; index++) {
      scheduleStatementPreview({ legend: `eviction-${index}` }, false, vi.fn());
      vi.runAllTimers();
    }
    const evicted = vi.fn();
    scheduleStatementPreview({ legend: 'eviction-0' }, false, evicted);
    expect(evicted).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(evicted).toHaveBeenCalledTimes(1);
  });

  it('lays out title, limits, prose, sample pairs, and notes in statement order', () => {
    const sampleInput = '  e\u0302 \u0301\n<&\n';
    const html = renderToStaticMarkup(<StatementPreview
      title={'Vie\u0323\u0302t Nam'}
      lang="vi"
      busy={false}
      info={{ timeLimit: 1500, memoryLimit: 256, inputFile: 'stdin', outputFile: 'data.out', interactive: false }}
      labels={getStatementPreviewLabels('english')}
      rendered={{ legend: '<p>Problem body</p>', input: '<p>Read</p>', output: '<p>Write</p>', interaction: '', scoring: '', notes: '<p>Extra detail</p>', tutorial: '' }}
      samples={[{ index: 4, input: sampleInput, output: '' }]}
      copyLabel="Copy"
      onCopy={vi.fn()}
    />);
    expect(html).toContain('lang="vi" dir="ltr"');
    expect(html).toContain('>Việt Nam</h2>');
    expect(html).toContain('<dt>time limit per test:</dt><dd>1.5 seconds</dd>');
    expect(html).toContain('<dt>input:</dt><dd>standard input</dd>');
    expect(html).toContain('<dt>output:</dt><dd>data.out</dd>');
    expect(html).toContain('aria-label="Copy Input 4"');
    expect(html).toContain(`<pre dir="ltr">${sampleInput.replace('<&', '&lt;&amp;')}</pre>`);
    expect(html).toContain('<pre dir="ltr"></pre>');
    const sections = ['Problem body', 'Read', 'Write', 'Examples', 'Extra detail'];
    const positions = sections.map((section) => html.indexOf(`>${section}<`));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((left, right) => left - right));
  });

  it('disables soft wrapping and constrains gutter without sizing editor to entire document', () => {
    const html = renderToStaticMarkup(<CodeEditor label="Legend" value={'x'.repeat(400) + '\nsecond\n'} />);
    expect(html).toContain('wrap="off"');
    expect(html).toContain('aria-label="Legend"');
    expect(html).toContain('absolute inset-y-0 left-0');
    expect(html).toContain('1\n2\n3');
    expect(html).toContain('3 lines');
  });
});
