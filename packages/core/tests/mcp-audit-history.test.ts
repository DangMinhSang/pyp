import { createHash } from 'node:crypto';
import { link, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readMcpAuditHistory } from '../src/mcp-audit-history.js';

const tempParent = await realpath(os.tmpdir());
const tempPrefix = 'pyp-mcp-history-';
const idFor = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
const snapshot = (content: string) => ({ content, sha256: createHash('sha256').update(content).digest('hex') });
const recordFor = (index: number) => ({
  version: 1,
  id: idFor(index),
  timestamp: new Date(Date.UTC(2026, 11, 17, 0, 0, index)).toISOString(),
  language: 'english',
  section: 'legend',
  path: 'statements/english/legend.tex',
  before: snapshot('old\r\n'),
  after: snapshot('new\n'),
});

describe('readMcpAuditHistory', () => {
  let root: string;
  let workspace: string;
  let audit: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tempParent, tempPrefix));
    workspace = path.join(root, 'workspace');
    audit = path.join(workspace, 'meta', 'mcp-audit');
    await mkdir(audit, { recursive: true });
  });

  afterEach(async () => {
    if (path.dirname(root) !== tempParent || !path.basename(root).startsWith(tempPrefix)) throw new Error('Invalid test root');
    await rm(root, { recursive: true, force: true });
  });

  const record = (index: number, fields = {}, file = `${idFor(index)}.json`) =>
    writeFile(path.join(audit, file), JSON.stringify({ ...recordFor(index), ...fields }));

  it('returns only valid committed records, newest first, and never follows the record path', async () => {
    await record(1);
    await record(2, { extra: 'not exposed' });
    await record(3, {}, `${idFor(3)}.pending.json`);
    await record(4, {}, `pending-${idFor(4)}.json`);
    await record(5, { version: 2 });
    await record(6, { id: idFor(7) });
    await record(7, { path: 'statements\\..\\outside.tex' });
    await record(8, { timestamp: '2026-02-30T00:00:00Z' });
    await record(9, { after: { content: 'tampered', sha256: recordFor(9).after.sha256 } });
    await record(10, { before: { content: 42, sha256: '0'.repeat(64) } });
    await writeFile(path.join(audit, `${idFor(11)}.json`), '{');
    expect(await readMcpAuditHistory(workspace)).toEqual({ entries: [recordFor(2), recordFor(1)], truncated: false });
  });

  it('ignores directory junctions and linked audit records', async () => {
    const outside = path.join(root, 'outside');
    await mkdir(outside);
    const externalFile = path.join(outside, `${idFor(1)}.json`);
    await writeFile(externalFile, JSON.stringify(recordFor(1)));
    await link(externalFile, path.join(audit, `${idFor(1)}.json`));
    if (process.platform !== 'win32') {
      const symlinkTarget = path.join(outside, `${idFor(2)}.json`);
      await writeFile(symlinkTarget, JSON.stringify(recordFor(2)));
      await symlink(symlinkTarget, path.join(audit, `${idFor(2)}.json`));
    }
    expect(await readMcpAuditHistory(workspace)).toEqual({ entries: [], truncated: false });
    const linkedWorkspace = path.join(root, 'linked-workspace');
    await mkdir(path.join(linkedWorkspace, 'meta'), { recursive: true });
    await symlink(outside, path.join(linkedWorkspace, 'meta', 'mcp-audit'), 'junction');
    await writeFile(path.join(outside, `${idFor(3)}.json`), JSON.stringify(recordFor(3)));
    expect(await readMcpAuditHistory(linkedWorkspace)).toEqual({ entries: [], truncated: false });
  });

  it('marks oversized files and count-limited results as truncated', async () => {
    await writeFile(path.join(audit, `${idFor(100)}.json`), 'x'.repeat(256 * 1024 + 1));
    expect(await readMcpAuditHistory(workspace)).toEqual({ entries: [], truncated: true });
    await Promise.all(Array.from({ length: 35 }, (_, index) => record(index)));
    const history = await readMcpAuditHistory(workspace);
    expect(history.truncated).toBe(true);
    expect(history.entries.map(({ id }) => id)).toEqual(Array.from({ length: 30 }, (_, index) => idFor(34 - index)));
  });

  it('bounds total response bytes before serialization', async () => {
    const before = snapshot('x'.repeat(110 * 1024));
    const after = snapshot('y'.repeat(110 * 1024));
    await Promise.all(Array.from({ length: 8 }, (_, index) => record(index, { before, after })));
    const history = await readMcpAuditHistory(workspace);
    expect(history.truncated).toBe(true);
    expect(history.entries).toHaveLength(4);
    expect(history.entries[0].id).toBe(idFor(7));
    expect(Buffer.byteLength(JSON.stringify(history))).toBeLessThan(1024 * 1024);
  });
});
