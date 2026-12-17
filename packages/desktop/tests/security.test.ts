import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { IpcMainInvokeEvent, WebContents } from 'electron';
import { describe, expect, it } from 'vitest';
import {
  buildContentSecurityPolicy,
  isTrustedIpcSender,
  isTrustedRendererUrl,
  resolveLocalPath,
  validateDevUrl,
} from '../src/security.js';

describe('desktop security boundaries', () => {
  it.each(['http://localhost:5173/', 'https://127.0.0.1:443/', 'http://[::1]:5173/'])('accepts loopback development URL %s', (url) => {
    expect(validateDevUrl(url)).toBe(new URL(url).href);
  });

  it.each(['https://example.com', 'file:///tmp/index.html', 'http://localhost.attacker.test', 'http://user:secret@localhost:5173'])('rejects unsafe development URL %s', (url) => {
    expect(() => validateDevUrl(url)).toThrow();
  });

  it('trusts only exact renderer entry with hash routes, including Unicode file paths', () => {
    const entry = pathToFileURL(path.resolve('build', '\u0110\u1ec1 #1', 'index.html')).href;
    expect(isTrustedRendererUrl(`${entry}#workspace`, entry)).toBe(true);
    expect(isTrustedRendererUrl(entry.replace('index.html', 'other.html'), entry)).toBe(false);
    expect(isTrustedRendererUrl('file://attacker/share/index.html', entry)).toBe(false);
    expect(isTrustedRendererUrl('not a URL', entry)).toBe(false);
    const dev = 'http://localhost:5173/';
    expect(isTrustedRendererUrl(`${dev}#editor`, dev)).toBe(true);
    for (const url of ['http://localhost:5174/', `${dev}other`, `${dev}?page=evil`, 'http://user@localhost:5173/']) {
      expect(isTrustedRendererUrl(url, dev)).toBe(false);
    }
  });

  it('requires live matching webContents and its main frame', () => {
    const expectedUrl = 'http://localhost:5173/';
    const mainFrame = { url: expectedUrl };
    const contents = { mainFrame, isDestroyed: () => false } as unknown as WebContents;
    const event = { sender: contents, senderFrame: mainFrame } as unknown as IpcMainInvokeEvent;
    expect(isTrustedIpcSender(event, contents, expectedUrl)).toBe(true);
    expect(isTrustedIpcSender(event, undefined, expectedUrl)).toBe(false);
    expect(isTrustedIpcSender(event, contents, undefined)).toBe(false);
    expect(isTrustedIpcSender({ ...event, sender: {} } as IpcMainInvokeEvent, contents, expectedUrl)).toBe(false);
    expect(isTrustedIpcSender({ ...event, senderFrame: { url: expectedUrl } } as IpcMainInvokeEvent, contents, expectedUrl)).toBe(false);
    mainFrame.url = 'https://attacker.example';
    expect(isTrustedIpcSender(event, contents, expectedUrl)).toBe(false);
    mainFrame.url = expectedUrl;
    contents.isDestroyed = () => true;
    expect(isTrustedIpcSender(event, contents, expectedUrl)).toBe(false);
  });

  it('limits CSP connections to development loopback, blocks frames, objects and forms', () => {
    const production = buildContentSecurityPolicy();
    expect(production).toContain("connect-src 'none'");
    expect(production).toContain("script-src 'self';");
    for (const directive of ['frame-src', 'object-src', 'form-action', 'base-uri', 'frame-ancestors']) {
      expect(production).toContain(`${directive} 'none'`);
    }
    expect(buildContentSecurityPolicy('http://localhost:5173/')).toContain("connect-src 'self' http://localhost:5173 ws://localhost:5173");
    expect(buildContentSecurityPolicy('https://localhost:5173/')).toContain('wss://localhost:5173');
    expect(() => buildContentSecurityPolicy('https://attacker.example')).toThrow();
  });

  it.each(['', '  ', '\u0000bad', 'bad\npath', '\\\\server\\share', '//server/share', '\\\\?\\C:\\file', 'https://example.com', 'C:relative', 'file.txt:stream'])('blocks invalid local path %j', (value) => {
    expect(() => resolveLocalPath(value)).toThrow();
  });

  it('preserves Unicode and shell metacharacters as literal local paths', () => {
    const base = path.resolve('workspace');
    const name = "\u0110\u1ec1 O'Brien & 100% ^ [draft]";
    expect(resolveLocalPath(name, base)).toBe(path.join(base, name));
  });
});
