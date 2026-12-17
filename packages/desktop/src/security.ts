import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IpcMainInvokeEvent, WebContents } from 'electron';

export function validateDevUrl(raw: string): string {
  const parsed = new URL(raw);
  if (
    !['http:', 'https:'].includes(parsed.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) ||
    parsed.username || parsed.password
  ) {
    throw new Error('Desktop development URL must use a local HTTP or HTTPS server');
  }
  return parsed.href;
}

export function isTrustedRendererUrl(raw: string, expected: string): boolean {
  try {
    const candidate = new URL(raw);
    const trusted = new URL(expected);
    if (candidate.username || candidate.password || candidate.protocol !== trusted.protocol) {
      return false;
    }
    if (candidate.protocol === 'file:') {
      if (candidate.host || trusted.host) return false;
      const candidatePath = path.resolve(fileURLToPath(candidate));
      const trustedPath = path.resolve(fileURLToPath(trusted));
      return process.platform === 'win32'
        ? candidatePath.toLowerCase() === trustedPath.toLowerCase()
        : candidatePath === trustedPath;
    }
    candidate.hash = '';
    trusted.hash = '';
    return candidate.href === trusted.href;
  } catch {
    return false;
  }
}

export function isTrustedIpcSender(
  event: IpcMainInvokeEvent,
  contents: WebContents | undefined,
  expectedUrl: string | undefined,
): boolean {
  return Boolean(
    contents && expectedUrl && !contents.isDestroyed() &&
    event.sender === contents && event.senderFrame &&
    event.senderFrame === contents.mainFrame &&
    isTrustedRendererUrl(event.senderFrame.url, expectedUrl),
  );
}

export function buildContentSecurityPolicy(devUrl?: string): string {
  const dev = devUrl ? new URL(validateDevUrl(devUrl)) : null;
  const connections = dev
    ? `'self' ${dev.origin} ${dev.protocol === 'https:' ? 'wss:' : 'ws:'}//${dev.host}`
    : "'none'";
  return [
    "default-src 'none'",
    `script-src 'self'${dev ? " 'unsafe-inline'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connections}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function resolveLocalPath(raw: string, base = process.cwd()): string {
  if (typeof raw !== 'string' || !raw.trim() || /[\x00-\x1f\x7f]/.test(raw)) {
    throw new Error('Local path must be a non-empty string without control characters');
  }
  const value = raw.trim();
  if (/^[\\/]{2}/.test(value)) {
    throw new Error('Remote UNC and device paths are blocked');
  }
  const rest = /^[a-z]:[\\/]/i.test(value) ? value.slice(2) : value;
  if (/[<>:"|?*]/.test(rest)) {
    throw new Error('Invalid local path: URLs, drive-relative paths, and alternate data streams are blocked');
  }
  const resolved = path.resolve(base, value);
  if (/^[\\/]{2}/.test(resolved)) {
    throw new Error('Remote UNC and device paths are blocked');
  }
  return resolved;
}
