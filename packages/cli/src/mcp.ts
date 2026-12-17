import { createHash, randomUUID } from 'node:crypto';
import fs, { type BigIntStats } from 'node:fs';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import type { Command } from 'commander';

const SECTIONS = ['legend', 'input', 'output', 'notes', 'tutorial', 'interaction', 'scoring'] as const;
type Section = (typeof SECTIONS)[number];
const MAX_SECTION_BYTES = 1024 * 1024;
const MAX_AUDIT_BYTES = 256 * 1024;
const MAX_FRAME_BYTES = 6 * MAX_SECTION_BYTES + 4096;
const LANGUAGE_PATTERN = '^[A-Za-z][A-Za-z0-9_-]{0,63}(?![\\s\\S])';
const languagePattern = new RegExp(LANGUAGE_PATTERN);
const reservedName = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;
const sha256Pattern = /^[a-f0-9]{64}$/;
const LEGACY_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const MODERN_VERSION = '2026-07-28';
const SUPPORTED_VERSIONS = [MODERN_VERSION, ...LEGACY_VERSIONS];
const CAPABILITIES = { tools: {} };
const SERVER_INFO = { name: 'pyp-mcp', version: '1.0.0' };
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const READ_FLAGS = fs.constants.O_RDONLY | (process.platform === 'win32'
  ? 0
  : fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);

class WorkspaceError extends Error {}

interface Directory {
  filename: string;
  stat: BigIntStats;
  parent?: Directory;
}

interface SectionTarget {
  directory: Directory;
  filename: string;
  relative: string;
}

interface ContentState {
  content: string;
  sha256: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasCode(error: unknown, code: string): boolean {
  return isObject(error) && error.code === code;
}

function isLanguage(value: unknown): value is string {
  return typeof value === 'string' && languagePattern.test(value) && !reservedName.test(value);
}

function isSection(value: unknown): value is Section {
  return SECTIONS.some((section) => section === value);
}

function sameIdentity(left: BigIntStats, right: BigIntStats): boolean {
  return left.dev === right.dev && left.ino === right.ino;
}

function sameRevision(left: BigIntStats, right: BigIntStats): boolean {
  return sameIdentity(left, right) && left.size === right.size
    && left.mtimeNs === right.mtimeNs && left.ctimeNs === right.ctimeNs;
}

function verifyDirectory(directory: Directory): void {
  if (directory.parent) verifyDirectory(directory.parent);
  const stat = fs.lstatSync(directory.filename, { bigint: true });
  if (!stat.isDirectory() || stat.isSymbolicLink() || !sameIdentity(stat, directory.stat)
    || path.relative(directory.filename, fs.realpathSync.native(directory.filename)) !== '') {
    throw new WorkspaceError('Workspace directory changed or is not a local directory.');
  }
}

function openDirectory(parent: Directory, name: string, create = false): Directory {
  verifyDirectory(parent);
  const filename = path.join(parent.filename, name);
  if (create) {
    try {
      fs.mkdirSync(filename, { mode: 0o700 });
    } catch (error) {
      if (!hasCode(error, 'EEXIST')) throw error;
    }
  }
  const directory = { filename, parent, stat: fs.lstatSync(filename, { bigint: true }) };
  if (directory.stat.dev !== parent.stat.dev) throw new WorkspaceError('Workspace crosses a filesystem boundary.');
  verifyDirectory(directory);
  return directory;
}

function openWorkspace(selected: string): Directory {
  if (!selected.trim()) throw new WorkspaceError('Select a local PYP workspace with --workspace.');
  try {
    const filename = path.resolve(selected);
    if (process.platform === 'win32' && !/^[A-Za-z]:\\/.test(filename)) throw new Error();
    const stat = fs.lstatSync(filename, { bigint: true });
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error();
    const root = { filename: fs.realpathSync.native(filename), stat };
    if (process.platform === 'win32' && !/^[A-Za-z]:\\/.test(root.filename)) throw new Error();
    verifyDirectory(root);
    const hasManifest = ['problem.json', 'problem.yaml', 'problem.yml'].some((name) => {
      const marker = fs.lstatSync(path.join(root.filename, name), { bigint: true, throwIfNoEntry: false });
      return marker?.isFile() && marker.nlink === 1n && marker.dev === root.stat.dev;
    });
    if (!hasManifest) throw new Error();
    openDirectory(root, 'statements');
    return root;
  } catch {
    throw new WorkspaceError('Select a local PYP workspace with a problem manifest and statements directory.');
  }
}

function contentState(content: string, bytes: Buffer): ContentState {
  return { content, sha256: createHash('sha256').update(bytes).digest('hex') };
}

function readSection(target: SectionTarget): { state: ContentState; stat: BigIntStats } {
  verifyDirectory(target.directory);
  const initial = fs.lstatSync(target.filename, { bigint: true, throwIfNoEntry: false });
  if (!initial) throw new WorkspaceError('Statement section does not exist.');
  if (!initial.isFile() || initial.nlink !== 1n || initial.dev !== target.directory.stat.dev) {
    throw new WorkspaceError('Statement section must be a regular, unlinked workspace file.');
  }
  if (initial.size > BigInt(MAX_SECTION_BYTES)) throw new WorkspaceError('Statement section exceeds 1 MiB.');
  const descriptor = fs.openSync(target.filename, READ_FLAGS);
  try {
    const opened = fs.fstatSync(descriptor, { bigint: true });
    if (!opened.isFile() || opened.nlink !== 1n || !sameRevision(initial, opened)) {
      throw new WorkspaceError('Statement section changed while opening. Read it again.');
    }
    const bytes = Buffer.alloc(Number(opened.size) + 1);
    let length = 0;
    while (length < bytes.length) {
      const count = fs.readSync(descriptor, bytes, length, bytes.length - length, null);
      if (count === 0) break;
      length += count;
    }
    verifyDirectory(target.directory);
    const current = fs.lstatSync(target.filename, { bigint: true });
    if (current.nlink !== 1n || !sameRevision(opened, current) || length !== Number(opened.size)) {
      throw new WorkspaceError('Statement section changed while reading. Read it again.');
    }
    const raw = bytes.subarray(0, length);
    let content: string;
    try {
      content = decoder.decode(raw);
      if (content.includes('\0')) throw new Error();
    } catch {
      throw new WorkspaceError('Statement section must contain valid UTF-8 text.');
    }
    return { state: contentState(content, raw), stat: current };
  } finally {
    fs.closeSync(descriptor);
  }
}

function writeExclusive(filename: string, bytes: Buffer | string, mode = 0o600): void {
  const descriptor = fs.openSync(filename, 'wx', 0o600);
  try {
    try {
      fs.writeFileSync(descriptor, bytes);
      if (process.platform !== 'win32') fs.fchmodSync(descriptor, mode);
      fs.fsyncSync(descriptor);
    } finally {
      fs.closeSync(descriptor);
    }
  } catch (error) {
    fs.unlinkSync(filename);
    throw error;
  }
}

function syncDirectory(directory: Directory): void {
  if (process.platform === 'win32') return;
  verifyDirectory(directory);
  const descriptor = fs.openSync(directory.filename, READ_FLAGS);
  try {
    fs.fsyncSync(descriptor);
  } finally {
    fs.closeSync(descriptor);
  }
}

function replaceSection(root: Directory, target: SectionTarget, language: string, section: Section, args: Record<string, unknown>) {
  const { expectedSha256, content } = args;
  if (typeof expectedSha256 !== 'string' || expectedSha256.length !== 64 || !sha256Pattern.test(expectedSha256)) {
    throw new WorkspaceError('expectedSha256 must be the lowercase SHA-256 returned by read_statement_section.');
  }
  if (typeof content !== 'string' || Buffer.byteLength(content) > MAX_SECTION_BYTES) {
    throw new WorkspaceError('content must be UTF-8 text of at most 1 MiB.');
  }
  const bytes = Buffer.from(content);
  if (content.includes('\0') || bytes.toString('utf8') !== content) throw new WorkspaceError('content must be valid UTF-8 text.');
  const after = contentState(content, bytes);
  const initial = readSection(target);
  if (initial.state.sha256 !== expectedSha256) throw new WorkspaceError('Stale statement section. Read it again before editing.');
  if (initial.state.sha256 === after.sha256) return { changed: false, path: target.relative, sha256: after.sha256 };

  const id = randomUUID();
  const record = JSON.stringify({
    version: 1, id, timestamp: new Date().toISOString(), language, section, path: target.relative,
    before: initial.state, after,
  }, null, 2) + '\n';
  if (Buffer.byteLength(record) > MAX_AUDIT_BYTES) throw new WorkspaceError('Before/after audit record exceeds 256 KiB.');

  const meta = openDirectory(root, 'meta', true);
  const audit = openDirectory(meta, 'mcp-audit', true);
  const lock = path.join(audit.filename, '.lock');
  try {
    writeExclusive(lock, '');
  } catch (error) {
    if (hasCode(error, 'EEXIST')) throw new WorkspaceError('MCP audit is locked by another edit or an interrupted edit.');
    throw error;
  }

  const pending = path.join(audit.filename, `${id}.pending.json`);
  const committed = path.join(audit.filename, `${id}.json`);
  const temporary = path.join(target.directory.filename, `.mcp-${id}.tmp`);
  let pendingExists = false;
  let temporaryExists = false;
  let applied = false;
  let finalized = false;
  try {
    verifyDirectory(audit);
    if (fs.readdirSync(audit.filename).some((name) => name.endsWith('.pending.json'))) {
      throw new WorkspaceError('Resolve the interrupted MCP edit in meta/mcp-audit before editing again.');
    }
    verifyDirectory(target.directory);
    writeExclusive(temporary, bytes, Number(initial.stat.mode & 0o777n));
    temporaryExists = true;
    // A crash between the two renames leaves a pending record with both revisions.
    verifyDirectory(audit);
    writeExclusive(pending, record);
    pendingExists = true;
    syncDirectory(root);
    syncDirectory(meta);
    syncDirectory(audit);
    const current = readSection(target);
    if (current.state.sha256 !== expectedSha256 || !sameRevision(initial.stat, current.stat)) {
      throw new WorkspaceError('Stale statement section. Read it again before editing.');
    }
    fs.renameSync(temporary, target.filename);
    temporaryExists = false;
    applied = true;
    syncDirectory(target.directory);
    verifyDirectory(audit);
    fs.renameSync(pending, committed);
    syncDirectory(audit);
    finalized = true;
    return { changed: true, path: target.relative, sha256: after.sha256, auditId: id };
  } catch (error) {
    if (applied) throw new WorkspaceError('Statement changed but audit finalization failed. Inspect meta/mcp-audit before retrying.');
    throw error;
  } finally {
    if (temporaryExists) {
      verifyDirectory(target.directory);
      fs.unlinkSync(temporary);
    }
    if (!applied || finalized) {
      verifyDirectory(audit);
      if (pendingExists && !applied) fs.unlinkSync(pending);
      fs.unlinkSync(lock);
    }
  }
}

const targetProperties = {
  language: { type: 'string', pattern: LANGUAGE_PATTERN, description: 'Existing language directory returned by list_statements.' },
  section: { type: 'string', enum: SECTIONS },
};
const TOOLS = [
  {
    name: 'list_statements',
    description: 'List existing statement languages and editable text sections in the selected local workspace.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'read_statement_section',
    description: 'Read a statement section as UTF-8 text, with its current SHA-256 precondition.',
    inputSchema: { type: 'object', properties: targetProperties, required: ['language', 'section'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'replace_statement_section',
    description: 'Replace one existing local statement section, only if its SHA-256 matches. Combined before/after audit record must fit in 256 KiB.',
    inputSchema: {
      type: 'object',
      properties: {
        ...targetProperties,
        expectedSha256: { type: 'string', pattern: '^[a-f0-9]{64}$', minLength: 64, maxLength: 64 },
        content: { type: 'string', maxLength: MAX_SECTION_BYTES, description: 'Full replacement UTF-8 text, at most 1 MiB.' },
      },
      required: ['language', 'section', 'expectedSha256', 'content'],
      additionalProperties: false,
    },
    annotations: { destructiveHint: true, openWorldHint: false },
  },
];

function callTool(root: Directory, tool: (typeof TOOLS)[number], args: Record<string, unknown>) {
  const { name } = tool;
  if (Object.keys(args).some((key) => !Object.hasOwn(tool.inputSchema.properties, key))) {
    throw new WorkspaceError('Tool arguments contain unsupported fields.');
  }
  const statements = openDirectory(root, 'statements');
  if (name === 'list_statements') {
    const entries = fs.readdirSync(statements.filename, { withFileTypes: true });
    verifyDirectory(statements);
    return { statements: entries.filter((entry) => entry.isDirectory() && isLanguage(entry.name)).map(({ name: language }) => {
      const directory = openDirectory(statements, language);
      const sections = SECTIONS.filter((section) => {
        const stat = fs.lstatSync(path.join(directory.filename, `${section}.tex`), { bigint: true, throwIfNoEntry: false });
        return stat?.isFile() && stat.nlink === 1n && stat.dev === directory.stat.dev;
      });
      verifyDirectory(directory);
      return { language, sections };
    }).sort((left, right) => left.language.localeCompare(right.language)) };
  }
  const { language, section } = args;
  if (!isLanguage(language) || !isSection(section)) throw new WorkspaceError('Invalid statement language or section.');
  const directory = openDirectory(statements, language);
  const target = { directory, filename: path.join(directory.filename, `${section}.tex`), relative: `statements/${language}/${section}.tex` };
  if (name === 'read_statement_section') return { path: target.relative, ...readSection(target).state };
  return replaceSection(root, target, language, section, args);
}

type RequestId = string | number | null;
const rpcError = (id: RequestId, code: number, message: string, data?: object) => ({ jsonrpc: '2.0', id, error: { code, message, data } });
const rpcResult = (id: RequestId, result: object) => ({ jsonrpc: '2.0', id, result });

function createHandler(root: Directory) {
  let legacyVersion: string | undefined;
  let initialized = false;

  return (request: unknown) => {
    if (!isObject(request) || request.jsonrpc !== '2.0' || typeof request.method !== 'string') {
      return rpcError(null, -32600, 'Invalid Request');
    }
    const { id, method, params } = request;
    if (id === undefined) {
      if (method === 'notifications/initialized' && legacyVersion) initialized = true;
      return undefined;
    }
    if (typeof id !== 'string' && (typeof id !== 'number' || !Number.isInteger(id))) {
      return rpcError(null, -32600, 'Invalid Request');
    }
    if (params !== undefined && !isObject(params)) return rpcError(id, -32602, 'Invalid params');
    const meta = isObject(params?._meta) ? params._meta : undefined;
    const requestedVersion = meta?.['io.modelcontextprotocol/protocolVersion'];
    const modern = requestedVersion !== undefined || method === 'server/discover';
    const result = (body: object) => rpcResult(id, modern
      ? { resultType: 'complete', _meta: { 'io.modelcontextprotocol/serverInfo': SERVER_INFO }, ...body }
      : body);
    if (modern) {
      if (typeof requestedVersion !== 'string' || !isObject(meta?.['io.modelcontextprotocol/clientCapabilities'])) {
        return rpcError(id, -32602, 'Missing required MCP metadata');
      }
      if (requestedVersion !== MODERN_VERSION) {
        return rpcError(id, -32022, 'Unsupported protocol version', { supported: SUPPORTED_VERSIONS, requested: requestedVersion });
      }
      if (method === 'server/discover') return result({ supportedVersions: SUPPORTED_VERSIONS, capabilities: CAPABILITIES });
    } else if (method === 'initialize') {
      const requested = params?.protocolVersion;
      if (legacyVersion || typeof requested !== 'string') return rpcError(id, -32602, 'Invalid initialize params');
      legacyVersion = LEGACY_VERSIONS.includes(requested) ? requested : LEGACY_VERSIONS[0];
      return result({ protocolVersion: legacyVersion, capabilities: CAPABILITIES, serverInfo: SERVER_INFO });
    }
    if (method === 'ping') return result({});
    if (!modern && !initialized) return rpcError(id, -32002, 'Server not initialized');
    if (method === 'tools/list') return result({ tools: TOOLS });
    if (method !== 'tools/call') return rpcError(id, -32601, 'Method not found');
    if (typeof params?.name !== 'string' || (params.arguments !== undefined && !isObject(params.arguments))) {
      return rpcError(id, -32602, 'Invalid params');
    }
    const tool = TOOLS.find((entry) => entry.name === params.name);
    if (!tool) return rpcError(id, -32602, 'Unknown tool');
    try {
      const data = callTool(root, tool, params.arguments ?? {});
      const body = { content: [{ type: 'text', text: JSON.stringify(data) }] };
      return result(modern || legacyVersion === '2025-11-25' || legacyVersion === '2025-06-18'
        ? { ...body, structuredContent: data } : body);
    } catch (error) {
      const message = error instanceof WorkspaceError ? error.message : 'Unable to access the selected workspace safely.';
      return result({ content: [{ type: 'text', text: message }], isError: true });
    }
  };
}

export async function serveMcp(workspace: string, input: Readable, output: Writable): Promise<void> {
  const handle = createHandler(openWorkspace(workspace));
  let frame = Buffer.alloc(4096);
  let length = 0;
  let oversized = false;
  for await (const incoming of input) {
    const chunk: Buffer = Buffer.isBuffer(incoming) ? incoming : Buffer.from(incoming);
    for (let start = 0; start < chunk.length;) {
      const newline = chunk.indexOf(10, start);
      const end = newline === -1 ? chunk.length : newline;
      const nextLength = length + end - start;
      if (!oversized && nextLength <= MAX_FRAME_BYTES) {
        if (nextLength > frame.length) {
          const larger = Buffer.alloc(Math.min(MAX_FRAME_BYTES, Math.max(nextLength, frame.length * 2)));
          frame.copy(larger, 0, 0, length);
          frame = larger;
        }
        chunk.copy(frame, length, start, end);
        length = nextLength;
      } else {
        oversized = true;
      }
      if (newline === -1) break;
      let response;
      if (oversized) {
        response = rpcError(null, -32700, 'Message too large');
      } else if (length > 0) {
        let request: unknown;
        try {
          request = JSON.parse(decoder.decode(frame.subarray(0, length)));
        } catch {
          response = rpcError(null, -32700, 'Parse error');
        }
        response ??= handle(request);
      }
      if (response) {
        await new Promise<void>((resolve, reject) => {
          output.write(`${JSON.stringify(response)}\n`, (error) => error ? reject(error) : resolve());
        });
      }
      start = newline + 1;
      length = 0;
      oversized = false;
    }
  }
}

export function registerMcpCommands(program: Command): void {
  program.command('mcp').description('Serve local statement tools via Model Context Protocol')
    .command('serve').description('Serve MCP over stdio for an explicitly selected workspace')
    .requiredOption('--workspace <path>', 'Local PYP workspace directory')
    .allowExcessArguments(false)
    .action(async ({ workspace }: { workspace: string }) => serveMcp(workspace, process.stdin, process.stdout));
}
