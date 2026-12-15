import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  buildSignatureBaseBytes,
  buildSignatureBaseString,
  generateApiSig,
  generateRand,
  normalizeParams,
  signPolygonRequest,
  sortParamEntries,
  verifyApiSig,
} from '../src/signer.js';

describe('Polygon SHA-512 signer', () => {
  it('generates 6-char lowercase alphanumeric rand', () => {
    for (let i = 0; i < 30; i++) {
      const r = generateRand();
      expect(r).toMatch(/^[a-z0-9]{6}$/);
    }
    expect(() => generateRand(0)).toThrow(RangeError);
  });

  it('matches official Polygon apiSig formula with deterministic test vector', () => {
    const method = 'problems.list';
    const secret = 'my-super-secret';
    const rand = '123456';
    const params = {
      time: 1700000000,
      apiKey: 'abcKey',
      showDeleted: false,
      owner: 'tourist',
    };

    const expectedBase =
      '123456/problems.list?apiKey=abcKey&owner=tourist&showDeleted=false&time=1700000000#my-super-secret';
    const expectedHash = createHash('sha512').update(expectedBase, 'utf8').digest('hex');

    const baseStr = buildSignatureBaseString(method, params, secret, rand);
    expect(baseStr).toBe(expectedBase);

    const { apiSig, sha512Hex } = generateApiSig({ method, params, apiSecret: secret, rand });
    expect(sha512Hex).toBe(expectedHash);
    expect(apiSig).toBe(`${rand}${expectedHash}`);
    expect(apiSig).toHaveLength(134);
    expect(verifyApiSig({ method, params, apiSecret: secret, apiSig })).toBe(true);
    expect(verifyApiSig({ method, params, apiSecret: 'wrong-secret', apiSig })).toBe(false);
  });

  it('sorts duplicate parameter keys lexicographically by value', () => {
    const entries = normalizeParams({
      testset: 'tests',
      testIndex: [10, 2, 1, 20],
      apiKey: 'k',
      time: 100,
    });
    const sorted = sortParamEntries(entries);
    expect(sorted.map((e) => `${e.key}=${e.textValue}`)).toEqual([
      'apiKey=k',
      'testIndex=1',
      'testIndex=10',
      'testIndex=2',
      'testIndex=20',
      'testset=tests',
      'time=100',
    ]);
  });

  it('preserves empty strings while skipping null, undefined, and apiSig', () => {
    const entries = normalizeParams({
      note: '',
      forTypes: '',
      optionalNull: null,
      optionalUndef: undefined,
      apiSig: 'should-be-ignored',
    });
    expect(entries.map((e) => `${e.key}=${e.textValue}`)).toEqual(['note=', 'forTypes=']);
  });

  it('hashes multi-byte UTF-8 Vietnamese, Chinese, Japanese, and Russian text accurately without URL-encoding', () => {
    const method = 'problem.saveStatement';
    const secret = 's3cr3t';
    const rand = 'abcdef';
    const params = {
      apiKey: 'key1',
      time: 1730000000,
      problemId: 42,
      lang: 'vietnamese',
      name: 'Tính tổng hai số — 两数之和 — 二数の和 — Сумма',
      legend: 'Cho $a, b$ ($-10^9 \\le a, b \\le 10^9$). Tính $a + b$.',
    };

    const baseStr = buildSignatureBaseString(method, params, secret, rand);
    expect(baseStr).toContain('name=Tính tổng hai số — 两数之和 — 二数の和 — Сумма');
    expect(baseStr).not.toContain('%');

    const expectedHex = createHash('sha512').update(Buffer.from(baseStr, 'utf8')).digest('hex');
    const result = signPolygonRequest({
      method,
      params,
      apiKey: 'key1',
      apiSecret: secret,
      time: 1730000000,
      rand,
    });

    expect(result.hasBinary).toBe(false);
    expect(result.apiSig).toBe(`${rand}${expectedHex}`);
    expect(
      verifyApiSig({
        method,
        params: result.entries,
        apiSecret: secret,
        apiSig: result.apiSig,
      }),
    ).toBe(true);
  });

  it('signs raw binary Buffer / Uint8Array uploads byte-for-byte matching polygon-py', () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff]);
    const method = 'problem.saveStatementResource';
    const secret = 'bin-secret';
    const rand = 'z9y8x7';

    const signed = signPolygonRequest({
      method,
      params: {
        problemId: 99,
        name: 'graph.png',
        file: pngBytes,
      },
      apiKey: 'binKey',
      apiSecret: secret,
      time: 1700001234,
      rand,
    });

    expect(signed.hasBinary).toBe(true);

    const expectedBase = Buffer.concat([
      Buffer.from(`${rand}/${method}?apiKey=binKey&file=`, 'utf8'),
      pngBytes,
      Buffer.from('&name=graph.png&problemId=99&time=1700001234#bin-secret', 'utf8'),
    ]);
    expect(signed.signatureBase.equals(expectedBase)).toBe(true);
    expect(buildSignatureBaseBytes(method, signed.entries, secret, rand).equals(expectedBase)).toBe(true);

    const expectedSig = rand + createHash('sha512').update(expectedBase).digest('hex');
    expect(signed.apiSig).toBe(expectedSig);
    expect(
      verifyApiSig({
        method,
        params: signed.entries,
        apiSecret: secret,
        apiSig: signed.apiSig,
      }),
    ).toBe(true);
  });

  it('rejects malformed rand or apiSig lengths', () => {
    expect(() =>
      generateApiSig({ method: 'problems.list', params: {}, apiSecret: 'sec', rand: '123' }),
    ).toThrow(RangeError);
    expect(verifyApiSig({ method: 'problems.list', params: {}, apiSecret: 'sec', apiSig: 'short' })).toBe(
      false,
    );
  });
});
