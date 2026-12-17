import path from 'node:path';
import { getPolygonApiMethod } from './catalog.js';
import {
  DEFAULT_POLYGON_API_URL,
  signPolygonRequest,
  type NormalizedParamEntry,
} from './signer.js';
import type {
  CheckerTest,
  CommitResult,
  ContestProblemsParams,
  Invocation,
  InvocationDetails,
  Issue,
  Material,
  PolygonBinaryResult,
  PolygonCallRawOptions,
  PolygonCallRawResult,
  PolygonFile,
  PolygonPackage,
  PolygonParams,
  PolygonRawJsonResponse,
  PolygonResponseType,
  Problem,
  ProblemAccess,
  ProblemAddIssueParams,
  ProblemAddStressCountertestParams,
  ProblemBuildPackageParams,
  ProblemCancelStressesParams,
  ProblemClearScriptParams,
  ProblemCommitChangesParams,
  ProblemCreateParams,
  ProblemDeleteCheckerTestParams,
  ProblemDeleteFileParams,
  ProblemDeleteSolutionParams,
  ProblemDeleteStatementParams,
  ProblemDeleteStatementResourceParams,
  ProblemDeleteStressParams,
  ProblemDeleteTestParams,
  ProblemDeleteValidatorTestParams,
  ProblemEditSolutionExtraTagsParams,
  ProblemEnableGroupsParams,
  ProblemEnablePointsParams,
  ProblemFilesResult,
  ProblemIdParams,
  ProblemInfo,
  ProblemInvocationParams,
  ProblemInvocationsParams,
  ProblemPackageParams,
  ProblemPreviewTestsParams,
  ProblemRenderStatementsParams,
  ProblemRunStressesParams,
  ProblemSaveCheckerTestParams,
  ProblemSaveFileParams,
  ProblemSaveGeneralDescriptionParams,
  ProblemSaveGeneralTutorialParams,
  ProblemSaveNoteParams,
  ProblemSaveScriptParams,
  ProblemSaveSolutionParams,
  ProblemSaveStatementParams,
  ProblemSaveStatementResourceParams,
  ProblemSaveStressParams,
  ProblemSaveTagsParams,
  ProblemSaveTestGroupParams,
  ProblemSaveTestParams,
  ProblemSaveValidatorTestParams,
  ProblemScriptParams,
  ProblemSetAccessParams,
  ProblemSetCheckerParams,
  ProblemSetInteractorParams,
  ProblemSetMaterialParams,
  ProblemSetTestGroupParams,
  ProblemSetValidatorParams,
  ProblemsListParams,
  ProblemStressesParams,
  ProblemTestDataParams,
  ProblemTestsParams,
  ProblemUpdateInfoParams,
  ProblemUpdateIssueParams,
  ProblemViewFileParams,
  ProblemViewSolutionParams,
  ProblemViewStatementResourceParams,
  ProblemViewTestGroupParams,
  ProblemCautions,
  RenderStatements,
  Solution,
  Statement,
  Stress,
  Test,
  TestGroup,
  TestPreview,
  ValidatorTest,
} from './types.js';

export interface PolygonClientOptions {
  apiKey: string;
  apiSecret: string;
  /** Base Polygon API URL. Defaults to https://polygon.codeforces.com/api */
  baseUrl?: string;
  /** Default request timeout in milliseconds. Defaults to 60000. */
  timeoutMs?: number;
  /** Max retries for transient network / 429 / 5xx errors. Defaults to 2. */
  maxRetries?: number;
  /** Base delay between retries in milliseconds. Defaults to 500. */
  retryDelayMs?: number;
  /** Optional default PIN code used when a problem/contest method omits `pin`. */
  defaultPin?: string;
  /** Optional custom fetch implementation (useful for testing). */
  fetch?: typeof globalThis.fetch;
  /** Default HTTP body transport ('auto' uses urlencoded for text and multipart for binary). */
  transport?: 'auto' | 'urlencoded' | 'multipart';
}

export interface PolygonApiErrorDetails {
  method: string;
  comment: string;
  httpStatus?: number;
  result?: unknown;
  isNetworkError?: boolean;
  cause?: unknown;
}

export class PolygonApiError extends Error {
  readonly method: string;
  readonly comment: string;
  readonly httpStatus?: number;
  readonly result?: unknown;
  readonly isNetworkError: boolean;

  constructor(details: PolygonApiErrorDetails) {
    super(`Polygon API error [${details.method}]: ${details.comment}`, {
      cause: details.cause,
    });
    this.name = 'PolygonApiError';
    this.method = details.method;
    this.comment = details.comment;
    this.httpStatus = details.httpStatus;
    this.result = details.result;
    this.isNetworkError = details.isNetworkError ?? false;
  }
}

const MULTILINE_STATEMENT_NAME_RE = /[\r\n\u2028\u2029]/;
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const ILLEGAL_FILENAME_CHAR_RE = /[<>:"|?*]/;
const WINDOWS_RESERVED_NAME_RE = /^(con|prn|aux|nul|com[1-9\u00b9\u00b2\u00b3]|lpt[1-9\u00b9\u00b2\u00b3])[ .]*(\.|$)/i;

/**
 * Valid Polygon API method name pattern (e.g. `problems.list`, `problem.saveStatement`).
 * Rejects path traversal (`../`), query injection, slashes, and whitespace.
 */
export const POLYGON_METHOD_NAME_RE = /^[a-zA-Z][a-zA-Z0-9]*\.[a-zA-Z][a-zA-Z0-9]*$/;

/**
 * Known read-only Polygon API endpoints that are safe to auto-retry on transient 429/5xx/network errors.
 * Non-idempotent / mutating endpoints (e.g. `problem.create`, `problem.commitChanges`,
 * `problem.buildPackage`, `problem.addIssue`, `problem.addStressCountertest`, `problem.save*`,
 * `problem.delete*`) are never auto-retried unless `options.retryable === true`.
 */
export const READ_ONLY_POLYGON_METHODS: ReadonlySet<string> = new Set([
  'problems.list',
  'contest.problems',
  'problem.accesses',
  'problem.info',
  'problem.note',
  'problem.viewTags',
  'problem.viewGeneralDescription',
  'problem.viewGeneralTutorial',
  'problem.statements',
  'problem.renderStatements',
  'problem.statementResources',
  'problem.viewStatementResource',
  'problem.checker',
  'problem.validator',
  'problem.extraValidators',
  'problem.interactor',
  'problem.validatorTests',
  'problem.checkerTests',
  'problem.files',
  'problem.viewFile',
  'problem.solutions',
  'problem.viewSolution',
  'problem.script',
  'problem.tests',
  'problem.previewTests',
  'problem.testInput',
  'problem.testAnswer',
  'problem.viewTestGroup',
  'problem.materials',
  'problem.packages',
  'problem.package',
  'problem.invocations',
  'problem.invocation',
  'problem.cautions',
  'problem.issues',
  'problem.stresses',
]);

/**
 * Polygon rejects statement names containing CR, LF, U+2028, or U+2029.
 */
export function isValidStatementName(name: string): boolean {
  return !MULTILINE_STATEMENT_NAME_RE.test(name);
}

/**
 * Sanitizes a downloaded filename (e.g. from `Content-Disposition`) so it can never
 * traverse outside a target directory or contain path separators / control characters.
 */
export function sanitizeDownloadFilename(rawName: string | undefined | null): string | undefined {
  if (!rawName) return undefined;
  const trimmed = rawName.trim();
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed)) return undefined;
  // Normalize backslashes before basename so Windows-style separators are stripped on all OSes.
  const base = path.posix.basename(trimmed.replace(/\\/g, '/')).trim();
  if (
    !base ||
    base === '.' ||
    base === '..' ||
    /[. ]$/.test(base) ||
    base.includes('/') ||
    base.includes('\\') ||
    CONTROL_CHAR_RE.test(base) ||
    ILLEGAL_FILENAME_CHAR_RE.test(base) ||
    WINDOWS_RESERVED_NAME_RE.test(base)
  ) {
    return undefined;
  }
  return base;
}

function normalizeBaseUrl(url?: string): string {
  const trimmed = (url ?? DEFAULT_POLYGON_API_URL).trim();
  return trimmed.replace(/\/+$/, '');
}

function joinList(value: string | ReadonlyArray<string | number> | undefined, sep: string): string | undefined {
  if (value === undefined) return undefined;
  if (Array.isArray(value)) {
    return value.map(String).join(sep);
  }
  return String(value);
}

export function parseContentDispositionFilename(header: string | null): string | undefined {
  if (!header) return undefined;
  let candidate: string | undefined;
  const utf8Match = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (utf8Match?.[1]) {
    try {
      candidate = decodeURIComponent(utf8Match[1].trim());
    } catch {
      candidate = utf8Match[1].trim();
    }
  } else {
    const match = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
    candidate = match?.[1]?.trim();
  }
  return sanitizeDownloadFilename(candidate);
}

function tryParsePolygonFailure(
  buffer: Buffer,
  contentType: string,
  httpStatus: number,
): { comment: string; result?: unknown } | null {
  const isJsonContent = contentType.toLowerCase().includes('application/json');
  const shouldInspect = httpStatus >= 400 || isJsonContent;
  if (!shouldInspect) {
    return null;
  }
  const text = buffer.toString('utf8').trim();
  if (!text.startsWith('{')) {
    return null;
  }
  try {
    const parsed = JSON.parse(text) as Partial<PolygonRawJsonResponse>;
    if (parsed && parsed.status === 'FAILED') {
      return {
        comment: typeof parsed.comment === 'string' ? parsed.comment : 'Request failed',
        result: parsed.result,
      };
    }
  } catch {
    // Not valid JSON; let caller handle raw response.
  }
  return null;
}

function buildUrlEncodedBody(entries: ReadonlyArray<NormalizedParamEntry>, apiSig: string): URLSearchParams {
  const form = new URLSearchParams();
  for (const entry of entries) {
    form.append(entry.key, entry.textValue ?? entry.valueBytes.toString('utf8'));
  }
  form.append('apiSig', apiSig);
  return form;
}

function buildMultipartBody(
  entries: ReadonlyArray<NormalizedParamEntry>,
  apiSig: string,
  fallbackFileName?: string,
): FormData {
  const form = new FormData();
  const explicitName = entries.find((e) => e.key === 'name' && !e.isBinary)?.textValue;

  for (const entry of entries) {
    if (entry.isBinary) {
      const blob = new Blob([Uint8Array.from(entry.valueBytes)], {
        type: 'application/octet-stream',
      });
      form.append(entry.key, blob, fallbackFileName ?? explicitName ?? entry.key);
    } else {
      form.append(entry.key, entry.textValue ?? entry.valueBytes.toString('utf8'));
    }
  }
  form.append('apiSig', apiSig);
  return form;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

async function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('Aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error('Aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export class PolygonClient {
  readonly apiKey: string;
  private readonly apiSecret: string;
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly maxRetries: number;
  readonly retryDelayMs: number;
  readonly defaultPin?: string;
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly defaultTransport: 'auto' | 'urlencoded' | 'multipart';

  constructor(options: PolygonClientOptions) {
    if (!options.apiKey?.trim()) {
      throw new Error('PolygonClient requires a non-empty apiKey');
    }
    if (!options.apiSecret?.trim()) {
      throw new Error('PolygonClient requires a non-empty apiSecret');
    }
    this.apiKey = options.apiKey.trim();
    this.apiSecret = options.apiSecret.trim();
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.timeoutMs = options.timeoutMs ?? 60_000;
    this.maxRetries = options.maxRetries ?? 2;
    this.retryDelayMs = options.retryDelayMs ?? 500;
    this.defaultPin = options.defaultPin;
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    this.defaultTransport = options.transport ?? 'auto';
  }

  /**
   * Generic escape hatch supporting EVERY Polygon API method (all 80 official methods
   * plus any future Polygon API methods).
   */
  async callRaw(
    method: string,
    params: PolygonParams = {},
    options: PolygonCallRawOptions = {},
  ): Promise<PolygonCallRawResult> {
    const cleanMethod = method.replace(/^\/+/, '');
    if (!POLYGON_METHOD_NAME_RE.test(cleanMethod)) {
      throw new PolygonApiError({
        method: cleanMethod,
        comment: `Invalid Polygon API method name: "${method}"`,
      });
    }

    if (options.signal?.aborted) {
      throw new PolygonApiError({
        method: cleanMethod,
        comment: 'Request was aborted',
        isNetworkError: true,
        cause: options.signal.reason,
      });
    }

    const spec = getPolygonApiMethod(cleanMethod);
    const expectedType: PolygonResponseType =
      options.responseType && options.responseType !== 'auto'
        ? options.responseType
        : spec?.responseType ?? 'json';

    const effectiveParams: PolygonParams = { ...params };
    const listSeparators: Record<string, string> = {
      tags: ',',
      testIndices: ',',
      dependencies: ',',
      solutionNames: ',',
      stressIndices: ',',
      forTypes: ';',
      stages: ';',
      assets: ';',
    };
    for (const [key, value] of Object.entries(effectiveParams)) {
      if (Array.isArray(value) && listSeparators[key] && spec?.parameters.some((param) => param.name === key)) {
        effectiveParams[key] = value.map(String).join(listSeparators[key]);
      }
    }
    if (
      this.defaultPin !== undefined &&
      effectiveParams.pin === undefined &&
      (spec?.requiresProblemId || spec?.requiresContestId)
    ) {
      effectiveParams.pin = this.defaultPin;
    }

    const url = `${this.baseUrl}/${cleanMethod}`;
    const timeoutMs = options.timeoutMs ?? this.timeoutMs;
    const transport = options.transport ?? this.defaultTransport;
    const isRetryableMethod = options.retryable ?? READ_ONLY_POLYGON_METHODS.has(cleanMethod);
    const effectiveMaxRetries = isRetryableMethod ? this.maxRetries : 0;
    const waitForRetry = async (retryNumber: number): Promise<void> => {
      try {
        await sleep(this.retryDelayMs * 2 ** (retryNumber - 1), options.signal);
      } catch (err) {
        throw new PolygonApiError({
          method: cleanMethod,
          comment: 'Request was aborted',
          isNetworkError: true,
          cause: err,
        });
      }
    };

    let attempt = 0;
    let lastError: unknown;

    while (attempt <= effectiveMaxRetries) {
      if (options.signal?.aborted) {
        throw new PolygonApiError({
          method: cleanMethod,
          comment: 'Request was aborted',
          isNetworkError: true,
          cause: options.signal.reason,
        });
      }
      // Fresh timestamp + rand + apiSig on every attempt.
      const signed = signPolygonRequest({
        method: cleanMethod,
        params: effectiveParams,
        apiKey: this.apiKey,
        apiSecret: this.apiSecret,
      });

      const useMultipart = transport === 'multipart' || (transport === 'auto' && signed.hasBinary);
      const body = useMultipart
        ? buildMultipartBody(signed.entries, signed.apiSig, options.fileName)
        : buildUrlEncodedBody(signed.entries, signed.apiSig);

      const headers: Record<string, string> = {
        Accept: expectedType === 'json' ? 'application/json' : '*/*',
      };
      if (!useMultipart) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=utf-8';
      }

      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => {
        controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      const onExternalAbort = () => {
        controller.abort(options.signal?.reason ?? new Error('Request aborted'));
      };
      options.signal?.addEventListener('abort', onExternalAbort, { once: true });
      if (options.signal?.aborted) onExternalAbort();

      try {
        const response = await this.fetchImpl(url, {
          method: 'POST',
          headers,
          body,
          signal: controller.signal,
          redirect: 'error',
        });

        const rawArrayBuffer = await response.arrayBuffer();
        clearTimeout(timeoutHandle);
        options.signal?.removeEventListener('abort', onExternalAbort);
        const rawBuffer = Buffer.from(rawArrayBuffer);
        const contentType = response.headers.get('content-type') ?? 'application/octet-stream';
        const filename = parseContentDispositionFilename(response.headers.get('content-disposition'));

        const responseHeaders: Record<string, string> = {};
        response.headers.forEach((value, key) => {
          responseHeaders[key.toLowerCase()] = value;
        });

        // Polygon returns HTTP 400 (or 200 JSON) with {"status":"FAILED","comment":"..."} on API errors,
        // even for plain-text or binary endpoints like problem.package / problem.viewFile / problem.script.
        const failure = tryParsePolygonFailure(rawBuffer, contentType, response.status);
        if (failure) {
          if (!response.ok && isRetryableStatus(response.status) && attempt < effectiveMaxRetries) {
            attempt++;
            await waitForRetry(attempt);
            continue;
          }
          throw new PolygonApiError({
            method: cleanMethod,
            comment: failure.comment,
            httpStatus: response.status,
            result: failure.result,
          });
        }

        if (!response.ok) {
          if (isRetryableStatus(response.status) && attempt < effectiveMaxRetries) {
            attempt++;
            await waitForRetry(attempt);
            continue;
          }
          throw new PolygonApiError({
            method: cleanMethod,
            comment: `HTTP ${response.status} ${response.statusText || 'Error'}: ${rawBuffer.toString('utf8').slice(0, 300)}`,
            httpStatus: response.status,
          });
        }

        if (expectedType === 'binary') {
          return {
            method: cleanMethod,
            status: 'OK',
            responseType: 'binary',
            contentType,
            result: rawBuffer,
            data: rawBuffer,
            filename,
            headers: responseHeaders,
          };
        }

        if (expectedType === 'text') {
          const text = rawBuffer.toString('utf8');
          return {
            method: cleanMethod,
            status: 'OK',
            responseType: 'text',
            contentType,
            result: text,
            text,
            filename,
            headers: responseHeaders,
          };
        }

        // JSON response
        const text = rawBuffer.toString('utf8');
        let parsed: PolygonRawJsonResponse;
        try {
          parsed = JSON.parse(text) as PolygonRawJsonResponse;
        } catch (parseErr) {
          throw new PolygonApiError({
            method: cleanMethod,
            comment: `Expected JSON response from Polygon API, received invalid JSON: ${text.slice(0, 200)}`,
            httpStatus: response.status,
            cause: parseErr,
          });
        }

        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new PolygonApiError({
            method: cleanMethod,
            comment: 'Expected a Polygon API JSON response object',
            httpStatus: response.status,
          });
        }

        if (parsed.status === 'FAILED') {
          throw new PolygonApiError({
            method: cleanMethod,
            comment: parsed.comment || 'Polygon API returned status FAILED',
            httpStatus: response.status,
            result: parsed.result,
          });
        }

        if (parsed.status !== 'OK') {
          throw new PolygonApiError({
            method: cleanMethod,
            comment: `Unexpected Polygon API status: ${String((parsed as { status?: unknown }).status)}`,
            httpStatus: response.status,
          });
        }

        return {
          method: cleanMethod,
          status: 'OK',
          responseType: 'json',
          contentType,
          result: parsed.result,
          headers: responseHeaders,
        };
      } catch (err) {
        clearTimeout(timeoutHandle);
        options.signal?.removeEventListener('abort', onExternalAbort);

        if (err instanceof PolygonApiError) {
          throw err;
        }
        if (options.signal?.aborted) {
          throw new PolygonApiError({
            method: cleanMethod,
            comment: 'Request was aborted',
            isNetworkError: true,
            cause: err,
          });
        }

        lastError = err;
        if (attempt < effectiveMaxRetries) {
          attempt++;
          await waitForRetry(attempt);
          continue;
        }

        const msg = err instanceof Error ? err.message : String(err);
        throw new PolygonApiError({
          method: cleanMethod,
          comment: `Network error: ${msg}`,
          isNetworkError: true,
          cause: err,
        });
      }
    }

    throw new PolygonApiError({
      method: cleanMethod,
      comment: `Request failed after retries: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
      isNetworkError: true,
      cause: lastError,
    });
  }

  private async callJson<T>(
    method: string,
    params?: PolygonParams,
    options?: Omit<PolygonCallRawOptions, 'responseType'>,
  ): Promise<T> {
    const res = await this.callRaw(method, params, { ...options, responseType: 'json' });
    return res.result as T;
  }

  private async callVoid(
    method: string,
    params?: PolygonParams,
    options?: Omit<PolygonCallRawOptions, 'responseType'>,
  ): Promise<void> {
    await this.callRaw(method, params, { ...options, responseType: 'json' });
  }

  private async callText(
    method: string,
    params?: PolygonParams,
    options?: Omit<PolygonCallRawOptions, 'responseType'>,
  ): Promise<string> {
    const res = await this.callRaw(method, params, { ...options, responseType: 'text' });
    return res.text ?? '';
  }

  private async callBinary(
    method: string,
    params?: PolygonParams,
    options?: Omit<PolygonCallRawOptions, 'responseType'>,
  ): Promise<PolygonBinaryResult> {
    const res = await this.callRaw(method, params, { ...options, responseType: 'binary' });
    return {
      data: res.data ?? Buffer.alloc(0),
      contentType: res.contentType,
      filename: res.filename,
    };
  }

  // =========================================================================
  // 1. Problems & Contests (3 methods)
  // =========================================================================

  /** `problems.list` */
  async problemsList(params: ProblemsListParams = {}): Promise<Problem[]> {
    return this.callJson<Problem[]>('problems.list', { ...params });
  }

  /** `problem.create` */
  async problemCreate(params: ProblemCreateParams): Promise<Problem> {
    return this.callJson<Problem>('problem.create', { ...params });
  }

  /** `contest.problems` */
  async contestProblems(params: ContestProblemsParams): Promise<Record<string, Problem>> {
    return this.callJson<Record<string, Problem>>('contest.problems', { ...params });
  }

  // =========================================================================
  // 2. Access Control (2 methods)
  // =========================================================================

  /** `problem.accesses` */
  async problemAccesses(params: ProblemIdParams): Promise<ProblemAccess[]> {
    return this.callJson<ProblemAccess[]>('problem.accesses', { ...params });
  }

  /** `problem.setAccess` */
  async problemSetAccess(params: ProblemSetAccessParams): Promise<void> {
    return this.callVoid('problem.setAccess', { ...params });
  }

  // =========================================================================
  // 3. Info & Metadata (10 methods)
  // =========================================================================

  /** `problem.info` */
  async problemInfo(params: ProblemIdParams): Promise<ProblemInfo> {
    return this.callJson<ProblemInfo>('problem.info', { ...params });
  }

  /** `problem.updateInfo` */
  async problemUpdateInfo(params: ProblemUpdateInfoParams): Promise<void> {
    return this.callVoid('problem.updateInfo', { ...params });
  }

  /** `problem.note` */
  async problemNote(params: ProblemIdParams): Promise<string> {
    return this.callJson<string>('problem.note', { ...params });
  }

  /** `problem.saveNote` */
  async problemSaveNote(params: ProblemSaveNoteParams): Promise<void> {
    return this.callVoid('problem.saveNote', { ...params });
  }

  /** `problem.viewTags` */
  async problemViewTags(params: ProblemIdParams): Promise<string[]> {
    return this.callJson<string[]>('problem.viewTags', { ...params });
  }

  /** `problem.saveTags` */
  async problemSaveTags(params: ProblemSaveTagsParams): Promise<void> {
    return this.callVoid('problem.saveTags', {
      problemId: params.problemId,
      tags: joinList(params.tags, ','),
      pin: params.pin,
    });
  }

  /** `problem.viewGeneralDescription` */
  async problemViewGeneralDescription(params: ProblemIdParams): Promise<string> {
    return this.callJson<string>('problem.viewGeneralDescription', { ...params });
  }

  /** `problem.saveGeneralDescription` */
  async problemSaveGeneralDescription(params: ProblemSaveGeneralDescriptionParams): Promise<void> {
    return this.callVoid('problem.saveGeneralDescription', { ...params });
  }

  /** `problem.viewGeneralTutorial` */
  async problemViewGeneralTutorial(params: ProblemIdParams): Promise<string> {
    return this.callJson<string>('problem.viewGeneralTutorial', { ...params });
  }

  /** `problem.saveGeneralTutorial` */
  async problemSaveGeneralTutorial(params: ProblemSaveGeneralTutorialParams): Promise<void> {
    return this.callVoid('problem.saveGeneralTutorial', { ...params });
  }

  // =========================================================================
  // 4. VCS / Working Copy (3 methods)
  // =========================================================================

  /** `problem.updateWorkingCopy` */
  async problemUpdateWorkingCopy(params: ProblemIdParams): Promise<void> {
    return this.callVoid('problem.updateWorkingCopy', { ...params });
  }

  /** `problem.discardWorkingCopy` */
  async problemDiscardWorkingCopy(params: ProblemIdParams): Promise<void> {
    return this.callVoid('problem.discardWorkingCopy', { ...params });
  }

  /** `problem.commitChanges` */
  async problemCommitChanges(params: ProblemCommitChangesParams): Promise<CommitResult> {
    const result = await this.callJson<CommitResult | undefined>('problem.commitChanges', { ...params });
    return (
      result ?? {
        committed: true,
        conflictOccurred: false,
        message: 'Changes committed',
      }
    );
  }

  // =========================================================================
  // 5. Statements & Statement Resources (8 methods)
  // =========================================================================

  /** `problem.statements` */
  async problemStatements(params: ProblemIdParams): Promise<Record<string, Statement>> {
    return this.callJson<Record<string, Statement>>('problem.statements', { ...params });
  }

  /** `problem.renderStatements` */
  async problemRenderStatements(
    params: ProblemRenderStatementsParams,
    options?: { timeoutMs?: number },
  ): Promise<RenderStatements> {
    return this.callJson<RenderStatements>(
      'problem.renderStatements',
      { ...params },
      { timeoutMs: options?.timeoutMs ?? Math.max(this.timeoutMs, 260_000) },
    );
  }

  /** `problem.saveStatement` */
  async problemSaveStatement(params: ProblemSaveStatementParams): Promise<void> {
    return this.callVoid('problem.saveStatement', { ...params });
  }

  /** `problem.deleteStatement` */
  async problemDeleteStatement(params: ProblemDeleteStatementParams): Promise<void> {
    return this.callVoid('problem.deleteStatement', { ...params });
  }

  /** `problem.statementResources` */
  async problemStatementResources(params: ProblemIdParams): Promise<PolygonFile[]> {
    return this.callJson<PolygonFile[]>('problem.statementResources', { ...params });
  }

  /** `problem.viewStatementResource` */
  async problemViewStatementResource(
    params: ProblemViewStatementResourceParams,
  ): Promise<PolygonBinaryResult> {
    return this.callBinary('problem.viewStatementResource', { ...params });
  }

  /** `problem.saveStatementResource` */
  async problemSaveStatementResource(params: ProblemSaveStatementResourceParams): Promise<void> {
    return this.callVoid(
      'problem.saveStatementResource',
      {
        problemId: params.problemId,
        name: params.name,
        file: params.file,
        checkExisting: params.checkExisting,
        pin: params.pin,
      },
      { fileName: params.name },
    );
  }

  /** `problem.deleteStatementResource` */
  async problemDeleteStatementResource(params: ProblemDeleteStatementResourceParams): Promise<void> {
    return this.callVoid('problem.deleteStatementResource', { ...params });
  }

  // =========================================================================
  // 6. Judge: Checker, Validator, Interactor & Tests (13 methods)
  // =========================================================================

  /** `problem.checker` */
  async problemChecker(params: ProblemIdParams): Promise<string> {
    return this.callJson<string>('problem.checker', { ...params });
  }

  /** `problem.setChecker` */
  async problemSetChecker(params: ProblemSetCheckerParams): Promise<void> {
    return this.callVoid('problem.setChecker', { ...params });
  }

  /** `problem.validator` */
  async problemValidator(params: ProblemIdParams): Promise<string> {
    return this.callJson<string>('problem.validator', { ...params });
  }

  /** `problem.setValidator` */
  async problemSetValidator(params: ProblemSetValidatorParams): Promise<void> {
    return this.callVoid('problem.setValidator', { ...params });
  }

  /** `problem.extraValidators` */
  async problemExtraValidators(params: ProblemIdParams): Promise<string[]> {
    return this.callJson<string[]>('problem.extraValidators', { ...params });
  }

  /** `problem.interactor` */
  async problemInteractor(params: ProblemIdParams): Promise<string> {
    return this.callJson<string>('problem.interactor', { ...params });
  }

  /** `problem.setInteractor` */
  async problemSetInteractor(params: ProblemSetInteractorParams): Promise<void> {
    return this.callVoid('problem.setInteractor', { ...params });
  }

  /** `problem.validatorTests` */
  async problemValidatorTests(params: ProblemIdParams): Promise<ValidatorTest[]> {
    return this.callJson<ValidatorTest[]>('problem.validatorTests', { ...params });
  }

  /** `problem.saveValidatorTest` */
  async problemSaveValidatorTest(params: ProblemSaveValidatorTestParams): Promise<void> {
    return this.callVoid('problem.saveValidatorTest', { ...params });
  }

  /** `problem.deleteValidatorTest` */
  async problemDeleteValidatorTest(params: ProblemDeleteValidatorTestParams): Promise<void> {
    return this.callVoid('problem.deleteValidatorTest', { ...params });
  }

  /** `problem.checkerTests` */
  async problemCheckerTests(params: ProblemIdParams): Promise<CheckerTest[]> {
    return this.callJson<CheckerTest[]>('problem.checkerTests', { ...params });
  }

  /** `problem.saveCheckerTest` */
  async problemSaveCheckerTest(params: ProblemSaveCheckerTestParams): Promise<void> {
    return this.callVoid('problem.saveCheckerTest', { ...params });
  }

  /** `problem.deleteCheckerTest` */
  async problemDeleteCheckerTest(params: ProblemDeleteCheckerTestParams): Promise<void> {
    return this.callVoid('problem.deleteCheckerTest', { ...params });
  }

  // =========================================================================
  // 7. Files (4 methods + binary variant)
  // =========================================================================

  /** `problem.files` */
  async problemFiles(params: ProblemIdParams): Promise<ProblemFilesResult> {
    return this.callJson<ProblemFilesResult>('problem.files', { ...params });
  }

  /** `problem.viewFile` (UTF-8 text view) */
  async problemViewFile(params: ProblemViewFileParams): Promise<string> {
    return this.callText('problem.viewFile', { ...params });
  }

  /** `problem.viewFile` (exact raw bytes) */
  async problemViewFileBinary(params: ProblemViewFileParams): Promise<PolygonBinaryResult> {
    return this.callBinary('problem.viewFile', { ...params });
  }

  /** `problem.saveFile` */
  async problemSaveFile(params: ProblemSaveFileParams): Promise<void> {
    return this.callVoid(
      'problem.saveFile',
      {
        problemId: params.problemId,
        type: params.type,
        name: params.name,
        file: params.file,
        checkExisting: params.checkExisting,
        sourceType: params.sourceType,
        forTypes: joinList(params.forTypes, ';'),
        stages: joinList(params.stages, ';'),
        assets: joinList(params.assets, ';'),
        pin: params.pin,
      },
      { fileName: params.name },
    );
  }

  /** `problem.deleteFile` */
  async problemDeleteFile(params: ProblemDeleteFileParams): Promise<void> {
    return this.callVoid('problem.deleteFile', { ...params });
  }

  // =========================================================================
  // 8. Solutions (5 methods)
  // =========================================================================

  /** `problem.solutions` */
  async problemSolutions(params: ProblemIdParams): Promise<Solution[]> {
    return this.callJson<Solution[]>('problem.solutions', { ...params });
  }

  /** `problem.viewSolution` */
  async problemViewSolution(params: ProblemViewSolutionParams): Promise<string> {
    return this.callText('problem.viewSolution', { ...params });
  }

  /** `problem.saveSolution` */
  async problemSaveSolution(params: ProblemSaveSolutionParams): Promise<void> {
    return this.callVoid(
      'problem.saveSolution',
      {
        problemId: params.problemId,
        name: params.name,
        file: params.file,
        sourceType: params.sourceType,
        tag: params.tag,
        checkExisting: params.checkExisting,
        pin: params.pin,
      },
      { fileName: params.name },
    );
  }

  /** `problem.editSolutionExtraTags` */
  async problemEditSolutionExtraTags(params: ProblemEditSolutionExtraTagsParams): Promise<void> {
    return this.callVoid('problem.editSolutionExtraTags', { ...params });
  }

  /** `problem.deleteSolution` */
  async problemDeleteSolution(params: ProblemDeleteSolutionParams): Promise<void> {
    return this.callVoid('problem.deleteSolution', { ...params });
  }

  // =========================================================================
  // 9. Tests & Generator Script (9 methods + binary variants)
  // =========================================================================

  /** `problem.script` */
  async problemScript(params: ProblemScriptParams): Promise<string> {
    return this.callText('problem.script', { ...params });
  }

  /** `problem.saveScript` */
  async problemSaveScript(params: ProblemSaveScriptParams): Promise<void> {
    return this.callVoid('problem.saveScript', { ...params });
  }

  /** `problem.clearScript` */
  async problemClearScript(params: ProblemClearScriptParams): Promise<void> {
    return this.callVoid('problem.clearScript', { ...params });
  }

  /** `problem.tests` */
  async problemTests(params: ProblemTestsParams): Promise<Test[]> {
    return this.callJson<Test[]>('problem.tests', { ...params });
  }

  /** `problem.previewTests` */
  async problemPreviewTests(params: ProblemPreviewTestsParams): Promise<TestPreview[]> {
    return this.callJson<TestPreview[]>('problem.previewTests', { ...params });
  }

  /** `problem.testInput` */
  async problemTestInput(params: ProblemTestDataParams): Promise<string> {
    return this.callText('problem.testInput', { ...params });
  }

  /** `problem.testInput` (raw bytes) */
  async problemTestInputBinary(params: ProblemTestDataParams): Promise<PolygonBinaryResult> {
    return this.callBinary('problem.testInput', { ...params });
  }

  /** `problem.testAnswer` */
  async problemTestAnswer(params: ProblemTestDataParams): Promise<string> {
    return this.callText('problem.testAnswer', { ...params });
  }

  /** `problem.testAnswer` (raw bytes) */
  async problemTestAnswerBinary(params: ProblemTestDataParams): Promise<PolygonBinaryResult> {
    return this.callBinary('problem.testAnswer', { ...params });
  }

  /** `problem.saveTest` */
  async problemSaveTest(params: ProblemSaveTestParams): Promise<void> {
    return this.callVoid('problem.saveTest', { ...params });
  }

  /** `problem.deleteTest` */
  async problemDeleteTest(params: ProblemDeleteTestParams): Promise<void> {
    return this.callVoid('problem.deleteTest', {
      problemId: params.problemId,
      testset: params.testset,
      testIndex: params.testIndex,
      testIndices: joinList(params.testIndices, ','),
      pin: params.pin,
    });
  }

  // =========================================================================
  // 10. Test Groups & Scoring (6 methods)
  // =========================================================================

  /** `problem.setTestGroup` */
  async problemSetTestGroup(params: ProblemSetTestGroupParams): Promise<void> {
    return this.callVoid('problem.setTestGroup', {
      problemId: params.problemId,
      testset: params.testset,
      testGroup: params.testGroup,
      testIndex: params.testIndex,
      testIndices: joinList(params.testIndices, ','),
      pin: params.pin,
    });
  }

  /** `problem.enableGroups` */
  async problemEnableGroups(params: ProblemEnableGroupsParams): Promise<void> {
    return this.callVoid('problem.enableGroups', { ...params });
  }

  /** `problem.enablePoints` */
  async problemEnablePoints(params: ProblemEnablePointsParams): Promise<void> {
    return this.callVoid('problem.enablePoints', { ...params });
  }

  /** `problem.enableTreatPointsFromCheckerAsPercent` */
  async problemEnableTreatPointsFromCheckerAsPercent(params: ProblemEnablePointsParams): Promise<void> {
    return this.callVoid('problem.enableTreatPointsFromCheckerAsPercent', { ...params });
  }

  /** `problem.viewTestGroup` */
  async problemViewTestGroup(params: ProblemViewTestGroupParams): Promise<TestGroup[]> {
    return this.callJson<TestGroup[]>('problem.viewTestGroup', { ...params });
  }

  /** `problem.saveTestGroup` */
  async problemSaveTestGroup(params: ProblemSaveTestGroupParams): Promise<void> {
    return this.callVoid('problem.saveTestGroup', {
      problemId: params.problemId,
      testset: params.testset,
      group: params.group,
      pointsPolicy: params.pointsPolicy,
      feedbackPolicy: params.feedbackPolicy,
      dependencies: joinList(params.dependencies, ','),
      pin: params.pin,
    });
  }

  // =========================================================================
  // 11. Materials (2 methods)
  // =========================================================================

  /** `problem.materials` */
  async problemMaterials(params: ProblemIdParams): Promise<Material[]> {
    return this.callJson<Material[]>('problem.materials', { ...params });
  }

  /** `problem.setMaterial` */
  async problemSetMaterial(params: ProblemSetMaterialParams): Promise<void> {
    const items =
      params.items === undefined
        ? undefined
        : typeof params.items === 'string'
          ? params.items
          : JSON.stringify(params.items);
    return this.callVoid('problem.setMaterial', {
      problemId: params.problemId,
      name: params.name,
      originalName: params.originalName,
      publishStrategy: params.publishStrategy,
      items,
      remove: params.remove,
      pin: params.pin,
    });
  }

  // =========================================================================
  // 12. Packages (3 methods)
  // =========================================================================

  /** `problem.packages` */
  async problemPackages(params: ProblemIdParams): Promise<PolygonPackage[]> {
    return this.callJson<PolygonPackage[]>('problem.packages', { ...params });
  }

  /** `problem.package` (downloads binary ZIP archive) */
  async problemPackage(
    params: ProblemPackageParams,
    options?: { timeoutMs?: number },
  ): Promise<PolygonBinaryResult> {
    return this.callBinary(
      'problem.package',
      { ...params },
      { timeoutMs: options?.timeoutMs ?? Math.max(this.timeoutMs, 180_000) },
    );
  }

  /** `problem.buildPackage` */
  async problemBuildPackage(params: ProblemBuildPackageParams): Promise<void> {
    return this.callVoid('problem.buildPackage', { ...params });
  }

  // =========================================================================
  // 13. Invocations & Diagnostics (3 methods)
  // =========================================================================

  /** `problem.invocations` */
  async problemInvocations(params: ProblemInvocationsParams): Promise<Invocation[]> {
    return this.callJson<Invocation[]>('problem.invocations', { ...params });
  }

  /** `problem.invocation` */
  async problemInvocation(params: ProblemInvocationParams): Promise<InvocationDetails> {
    return this.callJson<InvocationDetails>('problem.invocation', { ...params });
  }

  /** `problem.cautions` */
  async problemCautions(params: ProblemIdParams): Promise<ProblemCautions> {
    return this.callJson<ProblemCautions>('problem.cautions', { ...params });
  }

  // =========================================================================
  // 14. Issues (3 methods)
  // =========================================================================

  /** `problem.issues` */
  async problemIssues(params: ProblemIdParams): Promise<Issue[]> {
    return this.callJson<Issue[]>('problem.issues', { ...params });
  }

  /** `problem.addIssue` */
  async problemAddIssue(params: ProblemAddIssueParams): Promise<Issue> {
    return this.callJson<Issue>('problem.addIssue', { ...params });
  }

  /** `problem.updateIssue` */
  async problemUpdateIssue(params: ProblemUpdateIssueParams): Promise<Issue> {
    return this.callJson<Issue>('problem.updateIssue', { ...params });
  }

  // =========================================================================
  // 15. Stresses (6 methods)
  // =========================================================================

  /** `problem.stresses` */
  async problemStresses(params: ProblemStressesParams): Promise<Stress[]> {
    return this.callJson<Stress[]>('problem.stresses', { ...params });
  }

  /** `problem.saveStress` */
  async problemSaveStress(params: ProblemSaveStressParams): Promise<Stress> {
    return this.callJson<Stress>('problem.saveStress', {
      problemId: params.problemId,
      stressIndex: params.stressIndex,
      scriptPattern: params.scriptPattern,
      solutionNames: joinList(params.solutionNames, ','),
      timeLimit: params.timeLimit,
      memoryLimit: params.memoryLimit,
      totalTimeLimit: params.totalTimeLimit,
      testset: params.testset,
      group: params.group,
      ignoreValidators: params.ignoreValidators,
      description: params.description,
      pin: params.pin,
    });
  }

  /** `problem.deleteStress` */
  async problemDeleteStress(params: ProblemDeleteStressParams): Promise<void> {
    return this.callVoid('problem.deleteStress', { ...params });
  }

  /** `problem.runStresses` */
  async problemRunStresses(params: ProblemRunStressesParams): Promise<void> {
    return this.callVoid('problem.runStresses', {
      problemId: params.problemId,
      stressIndices: joinList(params.stressIndices, ','),
      pin: params.pin,
    });
  }

  /** `problem.cancelStresses` */
  async problemCancelStresses(params: ProblemCancelStressesParams): Promise<void> {
    return this.callVoid('problem.cancelStresses', {
      problemId: params.problemId,
      stressIndices: joinList(params.stressIndices, ','),
      pin: params.pin,
    });
  }

  /** `problem.addStressCountertest` */
  async problemAddStressCountertest(params: ProblemAddStressCountertestParams): Promise<Test> {
    return this.callJson<Test>('problem.addStressCountertest', { ...params });
  }
}
