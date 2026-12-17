import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, opendir, realpath } from 'node:fs/promises';
import path from 'node:path';

interface McpAuditSnapshot {
  content: string;
  sha256: string;
}

export interface McpAuditEdit {
  version: 1;
  id: string;
  timestamp: string;
  language: string;
  section: string;
  path: string;
  before: McpAuditSnapshot;
  after: McpAuditSnapshot;
}

export interface McpAuditHistory {
  entries: McpAuditEdit[];
  truncated: boolean;
}

const MAX_SCAN = 1024;
const MAX_FILE_BYTES = 256 * 1024;
const MAX_READ_BYTES = 4 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 1024 * 1024 - 4096;
const MAX_ENTRIES = 30;
const AUDIT_FILE = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.json$/i;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const decoder = new TextDecoder('utf-8', { fatal: true });

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isLabel(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length <= maxLength && Boolean(value.trim()) &&
    !/[\x00-\x1f\x7f]/.test(value);
}

function isTimestamp(value: unknown): value is string {
  if (!isLabel(value, 64) || !TIMESTAMP.test(value) || !Number.isFinite(Date.parse(value))) return false;
  const day = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(day.valueOf()) && day.toISOString().slice(0, 10) === value.slice(0, 10);
}

function parseSnapshot(value: unknown): McpAuditSnapshot | undefined {
  if (!isObject(value) || typeof value.content !== 'string' || typeof value.sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/i.test(value.sha256)) return undefined;
  const sha256 = createHash('sha256').update(value.content, 'utf8').digest('hex');
  return sha256 === value.sha256.toLowerCase() ? { content: value.content, sha256 } : undefined;
}

function parseEdit(bytes: Buffer, fileId: string): McpAuditEdit | undefined {
  let value: unknown;
  try {
    value = JSON.parse(decoder.decode(bytes));
  } catch {
    return undefined;
  }
  if (!isObject(value)) return undefined;
  const { version, id, timestamp, language, section, path: editPath } = value;
  if (version !== 1 || id !== fileId || !isTimestamp(timestamp) || !isLabel(language, 64) || !isLabel(section, 64) ||
      !isLabel(editPath, 1024) || editPath.includes(':') ||
      editPath.split(/[/\\]/).some((segment) => !segment || segment === '.' || segment === '..')) return undefined;
  const before = parseSnapshot(value.before);
  const after = parseSnapshot(value.after);
  return before && after ? { version, id, timestamp, language, section, path: editPath, before, after } : undefined;
}

function isMissing(error: unknown): boolean {
  return ['ENOENT', 'ENOTDIR', 'ELOOP'].includes((error as NodeJS.ErrnoException).code ?? '');
}

async function checkedDirectory(directory: string): Promise<boolean> {
  try {
    return (await lstat(directory)).isDirectory() && path.relative(directory, await realpath(directory)) === '';
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

async function readEdit(file: string, id: string, budget: number) {
  try {
    const stat = await lstat(file, { bigint: true });
    if (!stat.isFile() || stat.nlink !== 1n) return undefined;
    const limit = Math.min(MAX_FILE_BYTES, budget);
    if (stat.size > limit) return { truncated: true, bytes: 0 };
    if (path.relative(file, await realpath(file))) return undefined;
    const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const opened = await handle.stat({ bigint: true });
      const current = await lstat(file, { bigint: true });
      if (!opened.isFile() || !current.isFile() || opened.nlink !== 1n || opened.dev !== stat.dev || opened.ino !== stat.ino ||
          opened.ino !== current.ino || opened.dev !== current.dev || path.relative(file, await realpath(file))) return undefined;
      if (opened.size > limit) return { truncated: true, bytes: 0 };
      const buffer = Buffer.alloc(Number(opened.size) + 1);
      let bytes = 0;
      while (bytes < buffer.length) {
        const { bytesRead } = await handle.read(buffer, bytes, buffer.length - bytes, bytes);
        if (!bytesRead) break;
        bytes += bytesRead;
      }
      if (bytes > Number(opened.size)) return { truncated: true, bytes };
      if (bytes !== Number(opened.size)) return { truncated: false, bytes };
      return { entry: parseEdit(buffer.subarray(0, bytes), id), truncated: false, bytes };
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

export async function readMcpAuditHistory(authorizedRealWorkspaceDir: string): Promise<McpAuditHistory> {
  const meta = path.join(authorizedRealWorkspaceDir, 'meta');
  const audit = path.join(meta, 'mcp-audit');
  if (!(await checkedDirectory(meta)) || !(await checkedDirectory(audit))) return { entries: [], truncated: false };

  let dir;
  try {
    dir = await opendir(audit);
  } catch (error) {
    if (isMissing(error)) return { entries: [], truncated: false };
    throw error;
  }
  const found: McpAuditEdit[] = [];
  let truncated = false;
  let scanned = 0;
  let remaining = MAX_READ_BYTES;
  for await (const item of dir) {
    if (++scanned > MAX_SCAN || remaining <= 0) {
      truncated = true;
      break;
    }
    const match = item.isFile() ? AUDIT_FILE.exec(item.name) : null;
    if (!match) continue;
    const result = await readEdit(path.join(audit, item.name), match[1], remaining);
    if (!result) continue;
    remaining -= result.bytes;
    truncated ||= result.truncated;
    if (result.entry) found.push(result.entry);
  }
  found.sort((left, right) => Date.parse(right.timestamp) - Date.parse(left.timestamp) || left.id.localeCompare(right.id));
  const entries: McpAuditEdit[] = [];
  let responseBytes = 0;
  for (const entry of found) {
    responseBytes += Buffer.byteLength(JSON.stringify(entry)) + 1;
    if (entries.length >= MAX_ENTRIES || responseBytes > MAX_RESPONSE_BYTES) {
      truncated = true;
      break;
    }
    entries.push(entry);
  }
  return { entries, truncated };
}
