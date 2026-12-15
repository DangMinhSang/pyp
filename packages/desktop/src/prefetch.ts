import type {
  CoreClientHandle,
  CoreRawCallResult,
  PrefetchProblemBundle,
  PrefetchProblemPayload,
  PrefetchProgressEvent,
  SampleTestEntry,
} from './types.js';

const DEFAULT_CONCURRENCY = 8;
const MAX_CONCURRENCY = 16;
const MAX_SAMPLE_TESTS = 8;
const PROGRESS_THROTTLE_MS = 120;

interface RawTestRecord {
  index?: number;
  manual?: boolean;
  input?: string;
  useInStatements?: boolean;
  inputForStatement?: string;
  inputForStatements?: string;
  outputForStatement?: string;
  outputForStatements?: string;
}

function unwrapRawValue(raw: CoreRawCallResult): unknown {
  if (raw.kind === 'text') {
    return raw.text ?? '';
  }
  if (raw.kind === 'binary') {
    return raw.buffer ? raw.buffer.toString('utf8') : '';
  }
  return raw.data;
}

function unwrapText(raw: CoreRawCallResult): string {
  const val = unwrapRawValue(raw);
  if (typeof val === 'string') return val;
  if (val === undefined || val === null) return '';
  return String(val);
}

/**
 * Fetches all 16 Polygon endpoints for a problem (plus any missing sample test
 * inputs/answers immediately as `problem.tests` resolves) using a zero-barrier
 * sliding-window concurrency pool (default concurrency = 8).
 */
export async function prefetchProblemBundle(
  client: CoreClientHandle,
  payload: PrefetchProblemPayload,
  onProgress?: (ev: PrefetchProgressEvent) => void,
  options?: { progressThrottleMs?: number },
): Promise<PrefetchProblemBundle> {
  const problemId = Number(payload.problemId);
  if (!Number.isFinite(problemId) || problemId <= 0) {
    throw new Error('Valid positive problemId is required for prefetchProblem');
  }

  const testset = payload.testset?.trim() || 'tests';
  const concurrency = Math.max(
    1,
    Math.min(MAX_CONCURRENCY, Math.floor(payload.concurrency ?? DEFAULT_CONCURRENCY)),
  );
  const throttleMs = options?.progressThrottleMs ?? PROGRESS_THROTTLE_MS;

  const bundle: PrefetchProblemBundle = {
    problemId,
    loadedAt: Date.now(),
  };

  let sampleEntries: Array<{ index: number; input?: string; output?: string }> | null = null;
  let loadedCount = 0;
  let totalCount = 0;
  let lastEmitAt = 0;

  const emitProgress = (force = false) => {
    if (!onProgress) return;
    const now = Date.now();
    if (!force && now - lastEmitAt < throttleMs) {
      return;
    }
    lastEmitAt = now;
    onProgress({ problemId, loadedCount, totalCount });
  };

  type PoolTask = () => Promise<void>;
  const queue: PoolTask[] = [];
  let activeCount = 0;
  let resolveDone!: () => void;
  const donePromise = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });

  const enqueue = (task: PoolTask) => {
    totalCount++;
    queue.push(task);
    pump();
  };

  const pump = () => {
    while (activeCount < concurrency && queue.length > 0) {
      const next = queue.shift()!;
      activeCount++;
      void next()
        .catch(() => {
          // Individual optional Polygon endpoint failures should never abort the full prefetch
        })
        .finally(() => {
          activeCount--;
          loadedCount++;
          emitProgress(false);
          if (activeCount === 0 && queue.length === 0) {
            resolveDone();
          } else {
            pump();
          }
        });
    }
  };

  const callJson = async <T>(method: string, params: Record<string, unknown>): Promise<T> => {
    const raw = await client.callRaw(method, params);
    return unwrapRawValue(raw) as T;
  };

  const callText = async (method: string, params: Record<string, unknown>): Promise<string> => {
    const raw = await client.callRaw(method, params);
    return unwrapText(raw);
  };

  // Enqueue all 16 Polygon endpoints in priority order (critical UI views first, zero sequential barriers)
  const initialTasks: PoolTask[] = [
    async () => {
      bundle.info = await callJson('problem.info', { problemId });
    },
    async () => {
      const stmts = await callJson<Record<string, unknown>>('problem.statements', { problemId });
      bundle.statements = stmts && typeof stmts === 'object' ? stmts : {};
    },
    async () => {
      const resources = await callJson<unknown[]>('problem.statementResources', { problemId });
      bundle.statementResources = Array.isArray(resources) ? resources : [];
    },
    async () => {
      const tests = await callJson<RawTestRecord[]>('problem.tests', { problemId, testset });
      const list = Array.isArray(tests) ? tests : [];
      bundle.tests = list;

      // Immediately enqueue missing sample testInput / testAnswer fetches into the SAME pool
      const samples = list
        .filter((t) => Boolean(t?.useInStatements) && typeof t?.index === 'number')
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
        .slice(0, MAX_SAMPLE_TESTS);

      sampleEntries = samples.map((t) => {
        const inlineInput =
          t.inputForStatement ??
          t.inputForStatements ??
          (t.manual && typeof t.input === 'string' ? t.input : undefined);
        const inlineOutput = t.outputForStatement ?? t.outputForStatements;
        return {
          index: t.index!,
          input: inlineInput,
          output: inlineOutput,
        };
      });

      for (const entry of sampleEntries) {
        if (entry.input === undefined) {
          enqueue(async () => {
            entry.input = await callText('problem.testInput', {
              problemId,
              testset,
              testIndex: entry.index,
            });
          });
        }
        if (entry.output === undefined) {
          enqueue(async () => {
            entry.output = await callText('problem.testAnswer', {
              problemId,
              testset,
              testIndex: entry.index,
            });
          });
        }
      }
    },
    async () => {
      bundle.script = await callText('problem.script', { problemId, testset });
    },
    async () => {
      bundle.generalDescription = await callText('problem.viewGeneralDescription', { problemId });
    },
    async () => {
      bundle.generalTutorial = await callText('problem.viewGeneralTutorial', { problemId });
    },
    async () => {
      const tags = await callJson<string[]>('problem.viewTags', { problemId });
      bundle.tags = Array.isArray(tags) ? tags : [];
    },
    async () => {
      bundle.files = await callJson('problem.files', { problemId });
    },
    async () => {
      const sols = await callJson<unknown[]>('problem.solutions', { problemId });
      bundle.solutions = Array.isArray(sols) ? sols : [];
    },
    async () => {
      bundle.checker = await callText('problem.checker', { problemId });
    },
    async () => {
      bundle.validator = await callText('problem.validator', { problemId });
    },
    async () => {
      const vTests = await callJson<unknown[]>('problem.validatorTests', { problemId });
      bundle.validatorTests = Array.isArray(vTests) ? vTests : [];
    },
    async () => {
      bundle.interactor = await callText('problem.interactor', { problemId });
    },
    async () => {
      const groups = await callJson<unknown[]>('problem.viewTestGroup', { problemId, testset });
      bundle.testGroups = Array.isArray(groups) ? groups : [];
    },
    async () => {
      const pkgs = await callJson<unknown[]>('problem.packages', { problemId });
      bundle.packages = Array.isArray(pkgs) ? pkgs : [];
    },
  ];

  // Queue all 16 tasks first so totalCount starts at 16 before pumping workers
  totalCount = initialTasks.length;
  queue.push(...initialTasks);
  emitProgress(true);
  pump();

  await donePromise;

  if (sampleEntries !== null) {
    bundle.sampleTests = (
      sampleEntries as Array<{ index: number; input?: string; output?: string }>
    ).map(
      (entry): SampleTestEntry => ({
        index: entry.index,
        input: entry.input ?? '',
        output: entry.output ?? '',
      }),
    );
  }

  bundle.loadedAt = Date.now();
  emitProgress(true);
  return bundle;
}
