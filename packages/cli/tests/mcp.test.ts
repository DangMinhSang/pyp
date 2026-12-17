import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerMcpCommands, serveMcp } from '../src/mcp.js';

const ORIGINAL = '\uFEFFOriginal \u{1f680}\r\n';
const TARGET = { language: 'english', section: 'legend' };
const RELATIVE = 'statements/english/legend.tex';
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const message = (method: string, id?: number | string, params?: object) => ({ jsonrpc: '2.0', id, method, params });
const initialize = [
  message('initialize', 0, { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } }),
  message('notifications/initialized'),
];
const call = (id: number, name: string, args?: object) => message('tools/call', id, { name, arguments: args });
const change = (id: number, content: string, expectedSha256 = hash(ORIGINAL)) =>
  call(id, 'replace_statement_section', { ...TARGET, content, expectedSha256 });

interface Reply {
  id: number | string | null;
  error?: { code: number; message: string };
  result?: {
    protocolVersion?: string;
    tools?: { name: string }[];
    isError?: boolean;
    content?: { text: string }[];
    structuredContent?: Record<string, unknown>;
  };
}

describe('local workspace MCP stdio', () => {
  let directory: string;
  let workspace: string;
  let sectionFile: string;
  let auditDir: string;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pyp-mcp-'));
    workspace = path.join(directory, 'selected workspace');
    sectionFile = path.join(workspace, RELATIVE);
    auditDir = path.join(workspace, 'meta', 'mcp-audit');
    fs.mkdirSync(path.dirname(sectionFile), { recursive: true });
    fs.writeFileSync(path.join(workspace, 'problem.json'), '{}');
    fs.writeFileSync(sectionFile, ORIGINAL);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  async function exchange(frames: (object | string | Buffer)[], selected = workspace): Promise<Reply[]> {
    const chunks: Buffer[] = [];
    const input = Readable.from(frames.map((frame) => typeof frame === 'string' || Buffer.isBuffer(frame) ? frame : `${JSON.stringify(frame)}\n`));
    const output = new Writable({ write(chunk: Buffer, _encoding, done) { chunks.push(chunk); done(); } });
    await serveMcp(selected, input, output);
    return Buffer.concat(chunks).toString('utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as Reply);
  }

  it('requires explicit workspace selection and a local workspace marker', async () => {
    const program = new Command().exitOverride().configureOutput({ writeErr: () => undefined });
    registerMcpCommands(program);
    await expect(program.parseAsync(['mcp', 'serve'], { from: 'user' })).rejects.toMatchObject({
      code: 'commander.missingMandatoryOptionValue',
    });
    await expect(exchange([], '')).rejects.toThrow('--workspace');
    await expect(exchange([], directory)).rejects.toThrow('problem manifest');
    await expect(exchange([], sectionFile)).rejects.toThrow('problem manifest');
    if (process.platform === 'win32') {
      await expect(exchange([], '\\\\nonexistent.invalid\\pyp')).rejects.toThrow('problem manifest');
    }
    expect(fs.existsSync(auditDir)).toBe(false);
  });

  it('negotiates MCP and announces only the allowlisted tools', async () => {
    const replies = await exchange([
      message('tools/list', 1), ...initialize, message('ping', 'ping'), message('tools/list', 2), message('not-supported', 3),
      call(4, 'exec', { command: 'ignored' }), call(5, 'list_statements'),
    ]);
    expect(replies.map(({ id }) => id)).toEqual([1, 0, 'ping', 2, 3, 4, 5]);
    expect(replies[0].error?.code).toBe(-32002);
    expect(replies[1].result).toMatchObject({ protocolVersion: '2025-11-25', capabilities: { tools: {} } });
    expect(replies[2].result).toEqual({});
    expect(replies[3].result?.tools?.map(({ name }) => name)).toEqual([
      'list_statements', 'read_statement_section', 'replace_statement_section',
    ]);
    expect(replies[4].error?.code).toBe(-32601);
    expect(replies[5].error?.code).toBe(-32602);
    expect(replies[6].result?.structuredContent).toEqual({ statements: [{ language: 'english', sections: ['legend'] }] });
  });

  it('accepts stateless MCP requests with version and capability metadata', async () => {
    const metadata = {
      'io.modelcontextprotocol/protocolVersion': '2026-07-28',
      'io.modelcontextprotocol/clientCapabilities': {},
    };
    const [discovery, list, read, unsupported, missingMetadata] = await exchange([
      message('server/discover', 1, { _meta: metadata }),
      message('tools/list', 2, { _meta: metadata }),
      message('tools/call', 3, { _meta: metadata, name: 'read_statement_section', arguments: TARGET }),
      message('server/discover', 4, { _meta: { ...metadata, 'io.modelcontextprotocol/protocolVersion': '2099-01-01' } }),
      message('server/discover', 5),
    ]);
    expect(discovery.result).toMatchObject({ resultType: 'complete', supportedVersions: expect.arrayContaining(['2026-07-28']), capabilities: { tools: {} } });
    expect(list.result?.tools).toHaveLength(3);
    expect(read.result?.structuredContent).toEqual({ path: RELATIVE, content: ORIGINAL, sha256: hash(ORIGINAL) });
    expect(unsupported.error?.code).toBe(-32022);
    expect(missingMetadata.error?.code).toBe(-32602);
  });

  it('frames split UTF-8 and CRLF, rejects malformed or oversized messages, and keeps serving', async () => {
    const split = Buffer.from(`${JSON.stringify(message('ping', '\u{1f680}'))}\r\n`);
    const middle = split.indexOf(Buffer.from([0xf0])) + 1;
    const replies = await exchange([
      ...initialize, split.subarray(0, middle), split.subarray(middle),
      '{bad json}\n', '[{}]\n', Buffer.from([0xff, 10]), Buffer.alloc(6 * 1024 * 1024 + 4097, 'x'), '\n', message('ping', 1),
    ]);
    expect(replies.map(({ id, error }) => [id, error?.code])).toEqual([
      [0, undefined], ['\u{1f680}', undefined], [null, -32700], [null, -32600], [null, -32700], [null, -32700], [1, undefined],
    ]);
  });

  it('reads exact bytes and atomically replaces only one section with a committed before/after record', async () => {
    const updated = '\\textbf{New statement}.\n';
    const untouchedFile = path.join(path.dirname(sectionFile), 'output.tex');
    fs.writeFileSync(untouchedFile, 'untouched');
    const [_, read, edit, reread] = await exchange([
      ...initialize, call(1, 'read_statement_section', TARGET), change(2, updated), call(3, 'read_statement_section', TARGET),
    ]);
    expect(read.result?.structuredContent).toEqual({ path: RELATIVE, content: ORIGINAL, sha256: hash(ORIGINAL) });
    expect(JSON.parse(read.result?.content?.[0].text ?? '')).toEqual(read.result?.structuredContent);
    const auditId = edit.result?.structuredContent?.auditId;
    expect(auditId).toMatch(/^[0-9a-f-]{36}$/);
    expect(edit.result?.structuredContent).toEqual({ changed: true, path: RELATIVE, sha256: hash(updated), auditId });
    expect(reread.result?.structuredContent).toEqual({ path: RELATIVE, content: updated, sha256: hash(updated) });
    expect(fs.readFileSync(sectionFile, 'utf8')).toBe(updated);
    expect(fs.readFileSync(untouchedFile, 'utf8')).toBe('untouched');
    expect(fs.readdirSync(path.dirname(sectionFile)).sort()).toEqual(['legend.tex', 'output.tex']);
    expect(fs.readdirSync(auditDir)).toEqual([`${auditId}.json`]);
    const record = JSON.parse(fs.readFileSync(path.join(auditDir, `${auditId}.json`), 'utf8'));
    expect(record).toEqual({
      version: 1, id: auditId, timestamp: expect.any(String), ...TARGET, path: RELATIVE,
      before: { content: ORIGINAL, sha256: hash(ORIGINAL) }, after: { content: updated, sha256: hash(updated) },
    });
    expect(new Date(record.timestamp).toISOString()).toBe(record.timestamp);
  });

  it('rejects stale and invalid edits without audit side effects; does not audit a no-op', async () => {
    const requests = [
      change(1, 'changed', hash('old')),
      call(2, 'replace_statement_section', { ...TARGET, content: 'missing hash' }),
      call(3, 'replace_statement_section', { ...TARGET, content: 'extra field', expectedSha256: hash(ORIGINAL), workspace }),
      call(4, 'read_statement_section', { ...TARGET, language: '..\\..' }),
      call(5, 'read_statement_section', { ...TARGET, section: 'statement.json' }),
      call(6, 'replace_statement_section', { ...TARGET, section: 'interaction', content: 'missing section', expectedSha256: hash('') }),
      change(7, '\u00e9'.repeat(512 * 1024 + 1)),
      change(8, '\ud800'), change(9, 'NUL\0inside'),
      call(10, 'read_statement_section', { ...TARGET, language: 'english\n' }),
      call(11, 'list_statements', { ['__proto__']: {} }),
      change(12, 'x'.repeat(256 * 1024)),
    ];
    const replies = await exchange([...initialize, ...requests, change(13, ORIGINAL)]);
    expect(replies[1].result?.content?.[0].text).toMatch(/stale/i);
    expect(replies.slice(1, -1).map(({ result }) => result?.isError)).toEqual(requests.map(() => true));
    expect(replies.at(-1)?.result?.structuredContent).toEqual({ changed: false, path: RELATIVE, sha256: hash(ORIGINAL) });
    expect(fs.readFileSync(sectionFile, 'utf8')).toBe(ORIGINAL);
    expect(fs.existsSync(auditDir)).toBe(false);
  });

  it('rejects hard-linked sections and redirected language and audit directories', async () => {
    const outside = path.join(directory, 'outside');
    fs.mkdirSync(outside);
    const sensitive = path.join(outside, 'legend.tex');
    fs.writeFileSync(sensitive, 'outside text');
    fs.linkSync(sensitive, path.join(path.dirname(sectionFile), 'notes.tex'));
    const redirectType = process.platform === 'win32' ? 'junction' : 'dir';
    fs.symlinkSync(outside, path.join(workspace, 'statements', 'other'), redirectType);
    fs.symlinkSync(outside, path.join(workspace, 'meta'), redirectType);
    const replies = await exchange([
      ...initialize, call(1, 'list_statements'), call(2, 'read_statement_section', { ...TARGET, section: 'notes' }),
      call(3, 'read_statement_section', { ...TARGET, language: 'other' }), change(4, 'denied'),
    ]);
    expect(replies[1].result?.structuredContent).toEqual({ statements: [{ language: 'english', sections: ['legend'] }] });
    expect(replies.slice(2).map(({ result }) => result?.isError)).toEqual([true, true, true]);
    expect(JSON.stringify(replies)).not.toContain('outside text');
    expect(fs.readFileSync(sensitive, 'utf8')).toBe('outside text');
    expect(fs.readdirSync(outside)).toEqual(['legend.tex']);
    expect(fs.readFileSync(sectionFile, 'utf8')).toBe(ORIGINAL);
  });

  it('serializes writers and detects competing edits across sessions', async () => {
    const replies = (await Promise.all([
      exchange([...initialize, change(1, 'first')]), exchange([...initialize, change(2, 'second')]),
    ])).map((session) => session[1]);
    expect(replies.filter(({ result }) => result?.structuredContent?.changed === true)).toHaveLength(1);
    expect(replies.filter(({ result }) => result?.isError)).toHaveLength(1);
    expect(fs.readdirSync(auditDir)).toHaveLength(1);
  });

  it('rechecks hashes after staging and cleans up a stale, unapplied edit', async () => {
    const write = fs.writeFileSync.bind(fs);
    const sync = fs.fsyncSync.bind(fs);
    let changed = false;
    vi.spyOn(fs, 'fsyncSync').mockImplementation((descriptor) => {
      sync(descriptor);
      if (!changed && fs.readdirSync(auditDir).some((name) => name.endsWith('.pending.json'))) {
        changed = true;
        write(sectionFile, 'external change');
      }
    });
    const [, reply] = await exchange([...initialize, change(1, 'staged')]);
    expect(reply.result?.content?.[0].text).toMatch(/stale/i);
    expect(fs.readFileSync(sectionFile, 'utf8')).toBe('external change');
    expect(fs.readdirSync(auditDir)).toEqual([]);
    expect(fs.readdirSync(path.dirname(sectionFile))).toEqual(['legend.tex']);
  });

  it('keeps both revisions and blocks further writes if audit finalization fails after replacement', async () => {
    const rename = fs.renameSync.bind(fs);
    vi.spyOn(fs, 'renameSync').mockImplementation((source, destination) => {
      if (String(source).endsWith('.pending.json')) throw new Error('simulated disk failure');
      rename(source, destination);
    });
    const updated = 'applied';
    const [, first, second] = await exchange([...initialize, change(1, updated), change(2, 'blocked', hash(updated))]);
    expect(first.result?.content?.[0].text).toMatch(/audit finalization failed/i);
    expect(second.result?.content?.[0].text).toMatch(/locked/i);
    const names = fs.readdirSync(auditDir);
    expect(names).toHaveLength(2);
    expect(names).toContain('.lock');
    const pending = names.find((name) => name.endsWith('.pending.json'))!;
    expect(JSON.parse(fs.readFileSync(path.join(auditDir, pending), 'utf8'))).toMatchObject({
      before: { content: ORIGINAL, sha256: hash(ORIGINAL) }, after: { content: updated, sha256: hash(updated) },
    });
    expect(fs.readFileSync(sectionFile, 'utf8')).toBe(updated);
  });
});
