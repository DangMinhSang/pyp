import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ProfileStore } from '@pyp/core';
import { startServer, type StartedServer } from '../src/index.js';

describe('local server auth, origins, paths, and Unicode fixtures', () => {
  let root: string;
  let workspaceDir: string;
  let started: StartedServer;

  beforeAll(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'pyp-server-security-'));
    workspaceDir = path.join(root, 'workspace');
    const staticDir = path.join(root, 'web');
    fs.mkdirSync(workspaceDir);
    fs.mkdirSync(staticDir);
    fs.writeFileSync(path.join(staticDir, 'index.html'), '<html><head></head><body>Fixture UI</body></html>');
    started = await startServer({ port: 0, workspaceDir, staticDir,
      profileStore: new ProfileStore(path.join(root, 'config.json')) });
  });

  afterAll(async () => {
    await started?.close();
    if (root) fs.rmSync(root, { recursive: true, force: true });
  });

  const authHeaders = () => ({ 'X-PYP-Token': started.authToken });

  it('requires session auth except health and rejects query tokens outside downloads', async () => {
    expect(started.authToken).toMatch(/^[a-f0-9]{48}$/);
    expect((await fetch(`${started.url}/api/health`)).status).toBe(200);
    for (const endpoint of ['/api/profiles', '/api/config', '/api/workspace', '/api/polygon/methods']) {
      expect((await fetch(`${started.url}${endpoint}`)).status).toBe(401);
      expect((await fetch(`${started.url}${endpoint}?token=${started.authToken}`)).status).toBe(401);
      expect((await fetch(`${started.url}${endpoint}`, { headers: { 'X-PYP-Token': 'wrong-token' } })).status).toBe(401);
    }
    const authorized = await fetch(`${started.url}/api/workspace`, {
      headers: { Authorization: `Bearer ${started.authToken}` },
    });
    expect(authorized.status).toBe(200);
    expect(authorized.headers.get('cache-control')).toBe('no-store');
    expect((await fetch(`${started.url}/api/workspace/publish`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"create":true}',
    })).status).toBe(401);
  });

  it('blocks foreign origins and DNS rebinding before exposing the UI token', async () => {
    for (const origin of ['https://evil.example', 'http://localhost:1', 'null']) {
      expect((await fetch(`${started.url}/`, { headers: { Origin: origin } })).status).toBe(403);
      expect((await fetch(`${started.url}/api/workspace`, {
        headers: { ...authHeaders(), Origin: origin },
      })).status).toBe(403);
    }
    const sameOrigin = await fetch(`${started.url}/api/workspace`, {
      headers: { ...authHeaders(), Origin: started.url },
    });
    expect(sameOrigin.status).toBe(200);
    expect(sameOrigin.headers.get('access-control-allow-origin')).toBe(started.url);
    const hostResponse = await new Promise<{ status: number | undefined; body: string }>((resolve, reject) => {
      const request = http.get(`${started.url}/`, { headers: { Host: 'evil.example' } }, (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks).toString() }));
      });
      request.on('error', reject);
    });
    expect(hostResponse.status).toBe(403);
    expect(hostResponse.body).not.toContain(started.authToken);
    const index = await fetch(`${started.url}/index.html`);
    expect(await index.text()).toContain(`<meta name="pyp-token" content="${started.authToken}">`);
    expect(index.headers.get('cache-control')).toBe('no-store');
    expect(index.headers.get('x-frame-options')).toBe('DENY');
  });

  it('confines existing and nonexistent paths, including directory junctions', async () => {
    const outside = path.join(root, 'outside');
    fs.mkdirSync(outside);
    const link = path.join(workspaceDir, 'escape');
    fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
    for (const dir of [outside, path.join(outside, 'new/deeper'), path.join(link, 'new/deeper')]) {
      const read = await fetch(`${started.url}/api/workspace?dir=${encodeURIComponent(dir)}`, { headers: authHeaders() });
      expect(read.status).toBe(403);
      for (const endpoint of ['init', 'publish']) {
        const write = await fetch(`${started.url}/api/workspace/${endpoint}`, {
          method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ dir, create: true }),
        });
        expect(write.status).toBe(403);
      }
    }
    expect(fs.readdirSync(outside)).toEqual([]);
    fs.unlinkSync(link);
  });

  it('round-trips Unicode workspace paths and multipart resource filenames', async () => {
    const dir = path.join(workspaceDir, 'T\u1ed5ng-\u4e2d\u6587-\u65e5\u672c\u8a9e-\u0421\u0443\u043c\u043c\u0430');
    const initialized = await fetch(`${started.url}/api/workspace/init`, {
      method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir, name: 'T\u1ed5ng hai s\u1ed1', includeLibraries: false }),
    });
    expect(initialized.status).toBe(200);
    const filename = '\u0111\u1ed3-th\u1ecb-\u4e2d\u6587.png';
    const bytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff]);
    const form = new FormData();
    form.append('dir', dir);
    form.append('file', new Blob([bytes]), filename);
    const uploaded = await fetch(`${started.url}/api/workspace/resource`, {
      method: 'POST', headers: authHeaders(), body: form,
    });
    expect(uploaded.status).toBe(200);
    expect(await uploaded.json()).toMatchObject({ ok: true, name: filename, size: bytes.length });
    expect(fs.readFileSync(path.join(dir, 'resources', filename))).toEqual(Buffer.from(bytes));
    const workspace = await fetch(`${started.url}/api/workspace?dir=${encodeURIComponent(dir)}`, { headers: authHeaders() });
    expect((await workspace.json()).project.name).toBe('T\u1ed5ng hai s\u1ed1');
  });
});
