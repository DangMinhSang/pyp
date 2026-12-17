import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import readline from 'node:readline/promises';
import { Writable } from 'node:stream';
import { stdin as input, stdout as output } from 'node:process';
import chalk from 'chalk';

/**
 * Parse a CLI boolean flag value ("true"/"false"/"1"/"0"/"yes"/"no").
 */
export function parseBool(value: string | boolean | undefined): boolean | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'boolean') return value;
  const v = value.trim().toLowerCase();
  if (v === 'true' || v === '1' || v === 'yes' || v === 'y') return true;
  if (v === 'false' || v === '0' || v === 'no' || v === 'n') return false;
  throw new Error(`Invalid boolean value: "${value}" (expected true or false)`);
}

/**
 * Parse an integer CLI argument/option.
 */
export function parseIntStrict(value: string | number, label = 'number'): number {
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) throw new Error(`Invalid integer for ${label}: ${value}`);
    return value;
  }
  const trimmed = String(value).trim();
  if (!/^-?\d+$/.test(trimmed)) {
    throw new Error(`Invalid integer for ${label}: "${value}"`);
  }
  return Number.parseInt(trimmed, 10);
}

/**
 * Parse a finite number CLI option (e.g. points).
 */
export function parseNumberStrict(value: string | number, label = 'number'): number {
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(n)) {
    throw new Error(`Invalid number for ${label}: "${value}"`);
  }
  return n;
}

/**
 * Resolve inline text or file content (UTF-8) from mutually exclusive CLI options.
 */
export function readTextOrFile(
  inlineText?: string,
  filePath?: string
): string | undefined {
  if (filePath !== undefined) {
    return fs.readFileSync(path.resolve(filePath), 'utf8');
  }
  return inlineText;
}

/**
 * Parse `key=value` and `key=@filepath` arguments for `pyp api call`.
 */
export function parseKeyValuePairs(
  pairs: string[]
): Record<string, string | Buffer> {
  const result: Record<string, string | Buffer> = {};
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) {
      throw new Error(`Invalid parameter "${pair}". Expected key=value or key=@file`);
    }
    const key = pair.slice(0, eqIdx).trim();
    const rawVal = pair.slice(eqIdx + 1);
    if (rawVal.startsWith('@') && rawVal.length > 1) {
      const filePath = path.resolve(rawVal.slice(1));
      result[key] = fs.readFileSync(filePath);
    } else {
      result[key] = rawVal;
    }
  }
  return result;
}

/**
 * Split a comma-separated list into trimmed non-empty strings.
 */
export function parseCommaList(raw?: string): string[] | undefined {
  if (!raw) return undefined;
  const items = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

/**
 * Render a clean ASCII/Unicode aligned table for terminal output.
 */
export function formatTable(headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>): string {
  const strRows = rows.map((row) =>
    headers.map((_, i) => {
      const cell = row[i];
      if (cell === null || cell === undefined) return '';
      return String(cell).replace(/\r?\n/g, ' ');
    })
  );
  const widths = headers.map((h, i) =>
    Math.max(stripAnsi(h).length, ...strRows.map((r) => stripAnsi(r[i] ?? '').length))
  );

  const pad = (text: string, width: number): string => {
    const visibleLen = stripAnsi(text).length;
    return text + ' '.repeat(Math.max(0, width - visibleLen));
  };

  const headerLine = headers.map((h, i) => chalk.bold.cyan(pad(h, widths[i]))).join('  ');
  const sepLine = widths.map((w) => chalk.dim('─'.repeat(w))).join('  ');
  const bodyLines = strRows.map((row) =>
    row.map((cell, i) => pad(cell, widths[i])).join('  ')
  );

  return [headerLine, sepLine, ...bodyLines].join('\n');
}

export function stripAnsi(str: string): string {
  // eslint-disable-next-line no-control-regex
  return str.replace(/\x1b\[[0-9;]*m/g, '');
}

/**
 * Prompt interactively via readline (returns defaultVal if not a TTY).
 */
export async function promptInput(question: string, defaultVal = ''): Promise<string> {
  if (!input.isTTY) {
    return defaultVal;
  }
  const rl = readline.createInterface({ input, output });
  try {
    const suffix = defaultVal ? ` (${defaultVal})` : '';
    const answer = await rl.question(`${question}${suffix}: `);
    return answer.trim() || defaultVal;
  } finally {
    rl.close();
  }
}

export async function promptSecret(
  question: string,
  streams: { input?: typeof input; output?: typeof output } = {}
): Promise<string> {
  const secretInput = streams.input ?? input;
  const secretOutput = streams.output ?? output;
  if (!secretInput.isTTY) return '';

  const wasRaw = Boolean(secretInput.isRaw);
  const wasPaused = secretInput.isPaused();
  const mutedOutput = new Writable({
    write(_chunk, _encoding, callback) {
      callback();
    },
  });
  const rl = readline.createInterface({ input: secretInput, output: mutedOutput, terminal: true });
  const controller = new AbortController();
  const cancel = () => controller.abort();
  rl.once('SIGINT', cancel);
  rl.once('close', cancel);
  try {
    secretOutput.write(`${question}: `);
    return (await rl.question('', { signal: controller.signal })).trim();
  } finally {
    rl.removeListener('SIGINT', cancel);
    rl.removeListener('close', cancel);
    rl.close();
    secretInput.setRawMode?.(wasRaw);
    if (wasPaused) secretInput.pause();
    mutedOutput.end();
    secretOutput.write('\n');
  }
}

/**
 * Open a URL in the user's default browser cross-platform without external deps.
 */
export function openBrowser(url: string): void {
  try {
    if (process.platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', url], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
    } else if (process.platform === 'darwin') {
      const child = spawn('open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    } else {
      const child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    }
  } catch {
    // Non-fatal if headless or browser cannot be opened
  }
}

/**
 * Write string or Buffer output to a file path, creating parent dirs if needed.
 */
export function writeOutputFile(filePath: string, data: string | Buffer | Uint8Array): string {
  const abs = path.resolve(filePath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  if (typeof data === 'string') {
    fs.writeFileSync(abs, data, 'utf8');
  } else {
    fs.writeFileSync(abs, Buffer.from(data));
  }
  return abs;
}
