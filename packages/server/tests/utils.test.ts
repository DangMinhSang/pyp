import { describe, expect, it } from 'vitest';
import {
  buildContentDispositionHeader, decodeMultipartFilename, isAllowedCorsOrigin,
  isAllowedHostHeader, isValidPolygonMethod, sanitizeFilename,
} from '../src/utils.js';

describe('local HTTP utility regressions', () => {
  it('requires exact same-origin or explicitly allowed origins, not any loopback port', () => {
    expect(isAllowedCorsOrigin(undefined)).toBe(true);
    expect(isAllowedCorsOrigin('http://127.0.0.1:3847', [], 'http://127.0.0.1:3847')).toBe(true);
    expect(isAllowedCorsOrigin('http://localhost:5173', ['http://localhost:5173'])).toBe(true);
    for (const origin of ['http://localhost:5173', 'null', 'file:///', 'https://evil.example', 'http://127.0.0.1:3847/']) {
      expect(isAllowedCorsOrigin(origin, [], 'http://127.0.0.1:3847')).toBe(false);
    }
    expect(isAllowedHostHeader('evil.example')).toBe(false);
    expect(isAllowedHostHeader('[::1]:3847')).toBe(true);
  });

  it('decodes real multipart UTF-8 bytes and emits ASCII plus RFC 5987 download headers', () => {
    const filename = '\u0111\u1ed3-th\u1ecb-\u4e2d\u6587.png';
    const wireFilename = Buffer.from(filename, 'utf8').toString('latin1');
    expect(decodeMultipartFilename(wireFilename)).toBe(filename);
    expect(decodeMultipartFilename(filename)).toBe(filename);
    const header = buildContentDispositionHeader(filename);
    expect(header).toMatch(/^[\x20-\x7e]+$/);
    expect(header).toContain(`filename*=UTF-8''${encodeURIComponent(filename)}`);
    expect(sanitizeFilename('..\\folder\\CON.png')).toBe('_CON.png');
    expect(buildContentDispositionHeader('bad\r\nname.png')).not.toMatch(/[\r\n]/);
  });

  it('rejects encoded-path payloads and trailing newlines without removing valid methods', () => {
    for (const method of ['problem.saveFile', 'problem.commitChanges', 'problems.list']) {
      expect(isValidPolygonMethod(method)).toBe(true);
    }
    for (const method of ['problem.info\n', '../problem.info', 'problem/info', 'problem.%2e%2e']) {
      expect(isValidPolygonMethod(method)).toBe(false);
    }
  });
});
