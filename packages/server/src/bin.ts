#!/usr/bin/env node
import { startServer } from './index.js';

function parseArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

const portRaw = parseArg('--port') ?? process.env.PORT ?? '3847';
const port = Number.parseInt(portRaw, 10);
const host = parseArg('--host') ?? process.env.HOST ?? '127.0.0.1';
const workspaceDir = parseArg('--dir') ?? process.env.PYP_WORKSPACE_DIR ?? process.cwd();
const staticDir = parseArg('--static-dir') ?? process.env.PYP_STATIC_DIR;

startServer({
  port: Number.isFinite(port) ? port : 3847,
  host,
  workspaceDir,
  staticDir,
})
  .then((started) => {
    console.log(`PYP Server listening at ${started.url}`);
    console.log(`Workspace directory: ${workspaceDir}`);
  })
  .catch((err: unknown) => {
    console.error('Failed to start PYP server:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
