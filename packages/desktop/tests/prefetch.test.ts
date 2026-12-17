import { describe, expect, it, vi } from 'vitest';
import { prefetchProblemBundle } from '../src/prefetch.js';
import type { CoreClientHandle, PrefetchProgressEvent } from '../src/types.js';

describe('prefetch failure and partial-result regressions', () => {
  it('rejects all-failed prefetch after draining every task and completing progress', async () => {
    const failure = new Error('Polygon authorization failed');
    const client: CoreClientHandle = {
      callRaw: vi.fn(async () => { throw failure; }),
      problemsList: vi.fn(async () => []),
    };
    const progress: PrefetchProgressEvent[] = [];
    await expect(prefetchProblemBundle(client, { problemId: 123, concurrency: 3 }, (event) => progress.push(event)))
      .rejects.toBe(failure);
    expect(client.callRaw).toHaveBeenCalledTimes(16);
    expect(progress[0]).toEqual({ problemId: 123, loadedCount: 0, totalCount: 16 });
    expect(progress.at(-1)).toEqual({ problemId: 123, loadedCount: 16, totalCount: 16 });
  });

  it.each([new Error('Problem access denied'), undefined])('rejects when both core endpoints fail, even with optional successes: %s', async (failure) => {
    const client: CoreClientHandle = {
      callRaw: vi.fn(async (method) => {
        if (method === 'problem.info' || method === 'problem.statements') throw failure;
        return { kind: 'json', data: [] };
      }),
      problemsList: vi.fn(async () => []),
    };
    await expect(prefetchProblemBundle(client, { problemId: 123 })).rejects.toThrow(/access denied|Failed to prefetch/);
    expect(client.callRaw).toHaveBeenCalledTimes(16);
  });

  it('keeps partial bundles and marks unavailable sample outputs without failing core data', async () => {
    const client: CoreClientHandle = {
      callRaw: vi.fn(async (method) => {
        if (method === 'problem.info') return { kind: 'json', data: { name: 'Sample' } };
        if (method === 'problem.tests') return { kind: 'json', data: [{ index: 1, useInStatements: true }] };
        if (method === 'problem.testInput') return { kind: 'text', text: '1 2\n' };
        throw new Error('Optional data unavailable');
      }),
      problemsList: vi.fn(async () => []),
    };
    const result = await prefetchProblemBundle(client, { problemId: 123 }, () => { throw new Error('Renderer closed'); });
    expect(result.info).toEqual({ name: 'Sample' });
    expect(result.sampleTests).toEqual([{ index: 1, input: '1 2\n', output: '', outputUnavailable: true }]);
    expect(client.callRaw).toHaveBeenCalledTimes(18);
  });
});
