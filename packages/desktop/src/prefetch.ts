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

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Fetches all 16 Polygon endpoints for a problem (plus any missing sample test
 * inputs/answers immediately as `problem.tests` resolves) using a zero-barrier
 * sliding-window concurrency pool (default concurrency = 8).
 *
 * Throws if all endpoints fail or if both core endpoints (`problem.info` and
 * `problem.statements`) fail, so invalid credentials / offline / 403 errors
 * never poison the renderer cache with an empty phantom bundle.
 */
export async function prefetchProblemBundle(
  client: CoreClientHandle,
  payload: PrefetchProblemPayload,
  onProgress?: (ev: PrefetchProgressEvent) => void,
  options?: { progressThrottleMs?: number },
): Promise<PrefetchProblemBundle> {
  const problemId = Number(payload.problemId);
  if (!Number.isInteger(problemId) || problemId <= 0) {
    throw new Error('Valid positive integer problemId is required for prefetchProblem');
  }

  const testset = payload.testset?.trim() || 'tests';
  const requestedConcurrency = payload.concurrency ?? DEFAULT_CONCURRENCY;
  const concurrency = Math.max(
    1,
    Math.min(MAX_CONCURRENCY, Number.isFinite(requestedConcurrency) ? Math.floor(requestedConcurrency) : DEFAULT_CONCURRENCY),
  );
  const throttleMs = options?.progressThrottleMs ?? PROGRESS_THROTTLE_MS;

  const bundle: PrefetchProblemBundle = {
    problemId,
    loadedAt: Date.now(),
  };

  let sampleEntries: Array<{
    index: number;
    input?: string;
    output?: string;
    outputUnavailable?: boolean;
  }> | null = null;
  let loadedCount = 0;
  let totalCount = 0;
  let succeededCount = 0;
  let infoSucceeded = false;
  let statementsSucceeded = false;
  let firstCoreError: unknown = null;
  let firstAnyError: unknown = null;
  let lastEmitAt = 0;

  const emitProgress = (force = false) => {
    if (!onProgress) return;
    const now = Date.now();
    if (!force && now - lastEmitAt < throttleMs) {
      return;
    }
    lastEmitAt = now;
    try { onProgress({ problemId, loadedCount, totalCount }); } catch {}
  };

  type PoolTask = {
    isCore?: boolean;
    run: () => Promise<void>;
    onError?: (err: unknown) => void;
  };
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
      void next
        .run()
        .then(() => {
          succeededCount++;
        })
        .catch((err) => {
          if (!firstAnyError) firstAnyError = err;
          if (next.isCore && !firstCoreError) firstCoreError = err;
          next.onError?.(err);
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
    {
      isCore: true,
      run: async () => {
        bundle.info = await callJson('problem.info', { problemId });
        infoSucceeded = true;
      },
    },
    {
      isCore: true,
      run: async () => {
        const stmts = await callJson<Record<string, unknown>>('problem.statements', { problemId });
        bundle.statements = stmts && typeof stmts === 'object' ? stmts : {};
        statementsSucceeded = true;
      },
    },
    {
      run: async () => {
        const resources = await callJson<unknown[]>('problem.statementResources', { problemId });
        bundle.statementResources = Array.isArray(resources) ? resources : [];
      },
    },
    {
      run: async () => {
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
            nonEmptyString(t.inputForStatement) ??
            nonEmptyString(t.inputForStatements) ??
            (t.manual && typeof t.input === 'string' ? t.input : undefined);
          const inlineOutput =
            nonEmptyString(t.outputForStatement) ?? nonEmptyString(t.outputForStatements);
          return {
            index: t.index!,
            input: inlineInput,
            output: inlineOutput,
          };
        });

        for (const entry of sampleEntries) {
          if (entry.input === undefined) {
            enqueue({
              run: async () => {
                entry.input = await callText('problem.testInput', {
                  problemId,
                  testset,
                  testIndex: entry.index,
                });
              },
            });
          }
          if (entry.output === undefined) {
            enqueue({
              run: async () => {
                entry.output = await callText('problem.testAnswer', {
                  problemId,
                  testset,
                  testIndex: entry.index,
                });
              },
              onError: () => {
                entry.outputUnavailable = true;
              },
            });
          }
        }
      },
    },
    {
      run: async () => {
        bundle.script = await callText('problem.script', { problemId, testset });
      },
    },
    {
      run: async () => {
        bundle.generalDescription = await callText('problem.viewGeneralDescription', { problemId });
      },
    },
    {
      run: async () => {
        bundle.generalTutorial = await callText('problem.viewGeneralTutorial', { problemId });
      },
    },
    {
      run: async () => {
        const tags = await callJson<string[]>('problem.viewTags', { problemId });
        bundle.tags = Array.isArray(tags) ? tags : [];
      },
    },
    {
      run: async () => {
        bundle.files = await callJson('problem.files', { problemId });
      },
    },
    {
      run: async () => {
        const sols = await callJson<unknown[]>('problem.solutions', { problemId });
        bundle.solutions = Array.isArray(sols) ? sols : [];
      },
    },
    {
      run: async () => {
        bundle.checker = await callText('problem.checker', { problemId });
      },
    },
    {
      run: async () => {
        bundle.validator = await callText('problem.validator', { problemId });
      },
    },
    {
      run: async () => {
        const vTests = await callJson<unknown[]>('problem.validatorTests', { problemId });
        bundle.validatorTests = Array.isArray(vTests) ? vTests : [];
      },
    },
    {
      run: async () => {
        bundle.interactor = await callText('problem.interactor', { problemId });
      },
    },
    {
      run: async () => {
        const groups = await callJson<unknown[]>('problem.viewTestGroup', { problemId, testset });
        bundle.testGroups = Array.isArray(groups) ? groups : [];
      },
    },
    {
      run: async () => {
        const pkgs = await callJson<unknown[]>('problem.packages', { problemId });
        bundle.packages = Array.isArray(pkgs) ? pkgs : [];
      },
    },
  ];

  // Queue all 16 tasks first so totalCount starts at 16 before pumping workers
  totalCount = initialTasks.length;
  queue.push(...initialTasks);
  emitProgress(true);
  pump();

  await donePromise;
  emitProgress(true);

  if (succeededCount === 0 || (!infoSucceeded && !statementsSucceeded)) {
    const fatal = firstCoreError ?? firstAnyError;
    if (fatal instanceof Error) {
      throw fatal;
    }
    throw new Error(
      typeof fatal === 'string' && fatal.trim()
        ? fatal
        : `Failed to prefetch problem #${problemId} from Polygon`,
    );
  }

  if (sampleEntries !== null) {
    bundle.sampleTests = (
      sampleEntries as Array<{
        index: number;
        input?: string;
        output?: string;
        outputUnavailable?: boolean;
      }>
    ).map(
      (entry): SampleTestEntry => ({
        index: entry.index,
        input: entry.input ?? '',
        output: entry.output ?? '',
        ...(entry.outputUnavailable ? { outputUnavailable: true } : {}),
      }),
    );
  }

  bundle.loadedAt = Date.now();
  emitProgress(true);
  return bundle;
}
