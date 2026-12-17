import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { McpHistoryDiff, McpHistoryPanel } from '../src/components/McpHistoryPanel';
import { api } from '../src/lib/api';
import { diffMcpSnapshots } from '../src/lib/mcpHistory';

afterEach(() => vi.unstubAllGlobals());

describe('MCP history diff', () => {
  it('highlights separated changes and preserves exact snapshot strings', () => {
    const diff = diffMcpSnapshots('same\r\nold\nkeep\nend', 'same\r\nnew\nkeep\nextra\nend\n');
    expect(diff.before).toEqual([
      { text: 'same\r\n', changed: false }, { text: 'old\n', changed: true },
      { text: 'keep\n', changed: false }, { text: 'end', changed: true },
    ]);
    expect(diff.after).toEqual([
      { text: 'same\r\n', changed: false }, { text: 'new\n', changed: true },
      { text: 'keep\n', changed: false }, { text: 'extra\nend\n', changed: true },
    ]);
    expect(diffMcpSnapshots('', '')).toEqual({ before: [], after: [] });
  });

  it('keeps complete text for large comparisons without allocating an unbounded matrix', () => {
    const before = 'start\n' + 'old\n'.repeat(30_000) + 'end';
    const after = 'start\n' + 'new\n'.repeat(30_000) + 'end';
    const diff = diffMcpSnapshots(before, after);
    expect(diff.before.map(({ text }) => text).join('')).toBe(before);
    expect(diff.after.map(({ text }) => text).join('')).toBe(after);
    expect(diff.before.map(({ changed }) => changed)).toEqual([false, true, false]);
  });

  it('renders snapshots as escaped text and renders a prompt without an active workspace', () => {
    const html = renderToStaticMarkup(<McpHistoryDiff before="<img src=x onerror=alert(1)>" after="<script>bad()</script>" />);
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;script&gt;bad()&lt;/script&gt;');
    expect(html).not.toMatch(/<(img|script)\b/);
    expect(renderToStaticMarkup(<McpHistoryPanel workspaceDir="" />)).toContain('Open a problem workspace');
  });
});

describe('MCP history transport', () => {
  const dir = 'D:\\contest workspace';
  const mcpHistory = { entries: [], truncated: false };

  it('uses the existing desktop channel in history-only mode and does not fetch HTTP', async () => {
    const getWorkspace = vi.fn().mockResolvedValue({ exists: true, dir, mcpHistory });
    const fetchMock = vi.fn();
    vi.stubGlobal('window', { pypDesktop: { isDesktop: true, getWorkspace } });
    vi.stubGlobal('fetch', fetchMock);
    expect(await api.getMcpHistory(dir)).toEqual(mcpHistory);
    expect(getWorkspace).toHaveBeenCalledWith(dir, 'mcp-history');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses authenticated HTTP with an encoded workspace path and abort signal', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: async () => JSON.stringify({ exists: true, dir, mcpHistory }) });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('document', { querySelector: () => ({ getAttribute: () => 'session-token' }) });
    const controller = new AbortController();
    expect(await api.getMcpHistory(dir, { signal: controller.signal })).toEqual(mcpHistory);
    expect(fetchMock).toHaveBeenCalledWith('/api/workspace?dir=D%3A%5Ccontest+workspace&view=mcp-history', expect.objectContaining({
      signal: controller.signal,
      headers: expect.objectContaining({ 'X-PYP-Token': 'session-token' }),
    }));
  });
});
