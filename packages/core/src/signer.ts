import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import type { PolygonParams, PolygonParamValue } from './types.js';

export const DEFAULT_POLYGON_API_URL = 'https://polygon.codeforces.com/api';

const RAND_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const EQUALS_BYTE = Buffer.from('=', 'utf8');
const AMPERSAND_BYTE = Buffer.from('&', 'utf8');

export interface NormalizedParamEntry {
  key: string;
  keyBytes: Buffer;
  /** Present when value is textual (string, number, boolean). */
  textValue?: string;
  /** Exact UTF-8 bytes for text values, or raw bytes for binary payloads. */
  valueBytes: Buffer;
  /** True when the caller supplied a Uint8Array / Buffer (triggers multipart/form-data). */
  isBinary: boolean;
}

export interface GenerateApiSigOptions {
  method: string;
  params: PolygonParams | ReadonlyArray<NormalizedParamEntry>;
  apiSecret: string;
  /** Optional 6-character prefix (rand). Auto-generated if omitted. */
  rand?: string;
}

export interface GenerateApiSigResult {
  rand: string;
  sha512Hex: string;
  apiSig: string;
  signatureBase: Buffer;
}

export interface SignPolygonRequestOptions {
  method: string;
  params?: PolygonParams;
  apiKey: string;
  apiSecret: string;
  /** Unix timestamp in seconds. Defaults to Math.floor(Date.now() / 1000). */
  time?: number;
  /** Optional deterministic 6-char rand (useful in tests). */
  rand?: string;
}

export interface SignedPolygonRequest {
  method: string;
  apiKey: string;
  time: number;
  rand: string;
  apiSig: string;
  hasBinary: boolean;
  /** All normalized entries (including apiKey and time, excluding apiSig). */
  entries: NormalizedParamEntry[];
  /** Entries sorted lexicographically by (key, value) as used in apiSig. */
  sortedEntries: NormalizedParamEntry[];
  /** Raw byte buffer hashed by SHA-512. */
  signatureBase: Buffer;
}

/**
 * Generates a cryptographically random 6-character lowercase alphanumeric prefix
 * as required by the Codeforces Polygon API specification.
 */
export function generateRand(length = 6): string {
  if (!Number.isInteger(length) || length <= 0) {
    throw new RangeError(`rand length must be a positive integer, got ${length}`);
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += RAND_ALPHABET[randomInt(0, RAND_ALPHABET.length)];
  }
  return out;
}

function isBinaryValue(value: unknown): value is Uint8Array | Buffer {
  return Buffer.isBuffer(value) || value instanceof Uint8Array;
}

function isReadonlyParamArray(
  value: PolygonParamValue,
): value is ReadonlyArray<string | number | boolean> {
  return Array.isArray(value);
}

function isNormalizedEntryArray(
  params: PolygonParams | ReadonlyArray<NormalizedParamEntry>,
): params is ReadonlyArray<NormalizedParamEntry> {
  return Array.isArray(params);
}

/**
 * Normalizes a Polygon parameter map into ordered `(key, value)` entries:
 * - Drops `null`, `undefined`, and any stray `apiSig` key.
 * - Preserves empty strings `""` (significant for clearing notes/descriptions/groups/forTypes).
 * - Converts booleans to `"true"` / `"false"` and numbers to decimal strings.
 * - Expands arrays into repeated `(key, item)` entries (used by `testIndex` in `setTestGroup`/`deleteTest`).
 * - Preserves `Buffer` / `Uint8Array` payloads as raw binary bytes without UTF-8 transcoding.
 */
export function normalizeParams(params: PolygonParams = {}): NormalizedParamEntry[] {
  const entries: NormalizedParamEntry[] = [];

  for (const [key, rawValue] of Object.entries(params)) {
    if (key === 'apiSig' || rawValue === undefined || rawValue === null) {
      continue;
    }

    if (isReadonlyParamArray(rawValue)) {
      for (const item of rawValue) {
        if (item === undefined || item === null) {
          continue;
        }
        const textValue = scalarToText(item);
        entries.push({
          key,
          keyBytes: Buffer.from(key, 'utf8'),
          textValue,
          valueBytes: Buffer.from(textValue, 'utf8'),
          isBinary: false,
        });
      }
      continue;
    }

    if (isBinaryValue(rawValue)) {
      const valueBytes = Buffer.isBuffer(rawValue)
        ? rawValue
        : Buffer.from(rawValue.buffer, rawValue.byteOffset, rawValue.byteLength);
      entries.push({
        key,
        keyBytes: Buffer.from(key, 'utf8'),
        valueBytes,
        isBinary: true,
      });
      continue;
    }

    const textValue = scalarToText(rawValue);
    entries.push({
      key,
      keyBytes: Buffer.from(key, 'utf8'),
      textValue,
      valueBytes: Buffer.from(textValue, 'utf8'),
      isBinary: false,
    });
  }

  return entries;
}

function scalarToText(value: Exclude<PolygonParamValue, Uint8Array | Buffer | ReadonlyArray<unknown> | null | undefined>): string {
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  return String(value);
}

/**
 * Lexicographically compares two normalized entries first by key, then by value.
 * - Text values use UTF-16 code-unit / codepoint order (matching Java `String.compareTo`,
 *   identical to UTF-8 byte order for all ASCII, Vietnamese, Chinese, Japanese, Russian BMP text).
 * - Binary values use unsigned byte lexicographical order (`Buffer.compare`), matching
 *   `citxx/polygon-py` and `kunyavskiy/polygon-cli`.
 */
export function compareParamEntries(a: NormalizedParamEntry, b: NormalizedParamEntry): number {
  if (a.key !== b.key) {
    return a.key < b.key ? -1 : 1;
  }
  if (!a.isBinary && !b.isBinary && a.textValue !== undefined && b.textValue !== undefined) {
    if (a.textValue !== b.textValue) {
      return a.textValue < b.textValue ? -1 : 1;
    }
    return 0;
  }
  return Buffer.compare(a.valueBytes, b.valueBytes);
}

/**
 * Returns a new array of entries sorted lexicographically by `(key, value)`.
 */
export function sortParamEntries(entries: ReadonlyArray<NormalizedParamEntry>): NormalizedParamEntry[] {
  return [...entries].sort(compareParamEntries);
}

/**
 * Builds the exact byte sequence hashed by SHA-512 for Polygon `apiSig`:
 *
 *   `<rand>/<methodName>?param1=value1&param2=value2...&paramN=valueN#<apiSecret>`
 *
 * Notes on encoding & binary uploads:
 * - Parameter names and values are NOT percent-encoded when computing `apiSig`.
 * - UTF-8 strings (Vietnamese, Chinese, Japanese, Russian, etc.) are hashed as raw UTF-8 bytes.
 * - Binary file uploads (`Buffer` / `Uint8Array`, e.g., `problem.saveStatementResource` or
 *   `problem.saveFile`) are sent via `multipart/form-data`, and their exact raw bytes are
 *   included in the signature base (verified against Codeforces Polygon server, `citxx/polygon-py`,
 *   and `kunyavskiy/polygon-cli`).
 */
export function buildSignatureBaseBytes(
  method: string,
  entries: ReadonlyArray<NormalizedParamEntry>,
  apiSecret: string,
  rand: string,
): Buffer {
  const sorted = sortParamEntries(entries);
  const chunks: Buffer[] = [Buffer.from(`${rand}/${method}?`, 'utf8')];

  for (let i = 0; i < sorted.length; i++) {
    if (i > 0) {
      chunks.push(AMPERSAND_BYTE);
    }
    chunks.push(sorted[i].keyBytes, EQUALS_BYTE, sorted[i].valueBytes);
  }

  chunks.push(Buffer.from(`#${apiSecret}`, 'utf8'));
  return Buffer.concat(chunks);
}

/**
 * Convenience helper returning the signature base as a UTF-8 string (for text-only requests & debugging).
 */
export function buildSignatureBaseString(
  method: string,
  params: PolygonParams | ReadonlyArray<NormalizedParamEntry>,
  apiSecret: string,
  rand: string,
): string {
  const entries = isNormalizedEntryArray(params) ? params : normalizeParams(params);
  return buildSignatureBaseBytes(method, entries, apiSecret, rand).toString('utf8');
}

/**
 * Computes the official Codeforces Polygon `apiSig` (`<6-char rand><128-char lowercase hex SHA-512>`).
 */
export function generateApiSig(options: GenerateApiSigOptions): GenerateApiSigResult {
  const { method, params, apiSecret } = options;
  const rand = options.rand ?? generateRand(6);

  if (rand.length !== 6) {
    throw new RangeError(`Polygon apiSig rand prefix must be exactly 6 characters, got ${rand.length}`);
  }

  const entries = isNormalizedEntryArray(params) ? params : normalizeParams(params);
  const signatureBase = buildSignatureBaseBytes(method, entries, apiSecret, rand);
  const sha512Hex = createHash('sha512').update(signatureBase).digest('hex');

  return {
    rand,
    sha512Hex,
    apiSig: `${rand}${sha512Hex}`,
    signatureBase,
  };
}

/**
 * Prepares and signs a complete Polygon API request by injecting `apiKey`, `time`, and `apiSig`.
 */
export function signPolygonRequest(options: SignPolygonRequestOptions): SignedPolygonRequest {
  const { method, apiKey, apiSecret } = options;
  const time = options.time ?? Math.floor(Date.now() / 1000);
  const rand = options.rand ?? generateRand(6);

  const userEntries = normalizeParams(options.params);
  const entries: NormalizedParamEntry[] = [
    ...userEntries.filter((e) => e.key !== 'apiKey' && e.key !== 'time'),
    {
      key: 'apiKey',
      keyBytes: Buffer.from('apiKey', 'utf8'),
      textValue: apiKey,
      valueBytes: Buffer.from(apiKey, 'utf8'),
      isBinary: false,
    },
    {
      key: 'time',
      keyBytes: Buffer.from('time', 'utf8'),
      textValue: String(time),
      valueBytes: Buffer.from(String(time), 'utf8'),
      isBinary: false,
    },
  ];

  const sortedEntries = sortParamEntries(entries);
  const { apiSig, signatureBase } = generateApiSig({
    method,
    params: sortedEntries,
    apiSecret,
    rand,
  });

  const hasBinary = entries.some((entry) => entry.isBinary);

  return {
    method,
    apiKey,
    time,
    rand,
    apiSig,
    hasBinary,
    entries,
    sortedEntries,
    signatureBase,
  };
}

/**
 * Verifies a received Polygon `apiSig` using constant-time comparison.
 * Useful for mock Polygon servers and integration tests.
 */
export function verifyApiSig(options: {
  method: string;
  params: PolygonParams | ReadonlyArray<NormalizedParamEntry>;
  apiSecret: string;
  apiSig: string;
}): boolean {
  const { method, params, apiSecret, apiSig } = options;
  if (typeof apiSig !== 'string' || apiSig.length !== 134) {
    return false;
  }
  const rand = apiSig.slice(0, 6);
  const expected = generateApiSig({ method, params, apiSecret, rand }).apiSig;
  const actualBuf = Buffer.from(apiSig, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}
