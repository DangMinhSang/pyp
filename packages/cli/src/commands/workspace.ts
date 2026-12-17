import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { Command } from 'commander';
import chalk from 'chalk';
import {
  CHECKER_PRESETS,
  DEFAULT_CHECKER_PRESET,
  hasProblemWorkspace,
  initProblemWorkspace,
  publishProblemWorkspace,
  pullProblemFromPolygon,
  pushProblemToPolygon,
  type WorkspaceManifestFormat,
} from '@pyp/core';
import { startServer } from '@pyp/server';
import type { CliContext } from '../context.js';
import { colorizeStepStatus, printInfo, printJson, printSuccess, printWarn } from '../output.js';
import { openBrowser, parseCommaList, parseIntStrict, promptInput } from '../utils.js';

const requireFromHere = createRequire(import.meta.url);

function parseWorkspaceProblemId(value: string, t: ReturnType<CliContext['getTranslator']>): number {
  const problemId = Number(value);
  if (!/^\d+$/.test(value.trim()) || !Number.isSafeInteger(problemId) || problemId <= 0) {
    throw new Error(t('cli.errInvalidProblemId', { id: value }));
  }
  return problemId;
}

/**
 * Resolve Electron binary and `@pyp/desktop` app directory if installed locally.
 * Kept dynamic so standalone npm CLI bundles (`pyp-polygon`) do not require Electron at bundle time.
 */
function resolveDesktopRuntime(): { electronBin: string; desktopDir: string } | null {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidateDirs = [
    path.resolve(currentDir, '../../../desktop'),
    path.resolve(currentDir, '../../desktop'),
    path.resolve(currentDir, '../packages/desktop'),
    path.resolve(process.cwd(), 'packages/desktop'),
  ];

  try {
    const pkgPath = requireFromHere.resolve('@pyp/desktop/package.json');
    candidateDirs.unshift(path.dirname(pkgPath));
  } catch {
    // @pyp/desktop not installed via node_modules
  }

  let desktopDir: string | null = null;
  for (const dir of candidateDirs) {
    if (fs.existsSync(path.join(dir, 'package.json')) && fs.existsSync(path.join(dir, 'dist', 'main.js'))) {
      desktopDir = dir;
      break;
    }
  }
  if (!desktopDir) {
    return null;
  }

  let electronBin: string | null = null;
  try {
    const desktopReq = createRequire(path.join(desktopDir, 'package.json'));
    const resolved = desktopReq('electron') as unknown;
    if (typeof resolved === 'string' && fs.existsSync(resolved)) {
      electronBin = resolved;
    }
  } catch {
    // Try resolving from current module or local node_modules/.bin
  }

  if (!electronBin) {
    try {
      const resolved = requireFromHere('electron') as unknown;
      if (typeof resolved === 'string' && fs.existsSync(resolved)) {
        electronBin = resolved;
      }
    } catch {
      // Fallback to .bin/electron
    }
  }

  if (!electronBin) {
    const binName = process.platform === 'win32' ? 'electron.cmd' : 'electron';
    const binCandidates = [
      path.resolve(desktopDir, '../../node_modules/.bin', binName),
      path.resolve(desktopDir, 'node_modules/.bin', binName),
      path.resolve(process.cwd(), 'node_modules/.bin', binName),
    ];
    for (const candidate of binCandidates) {
      if (fs.existsSync(candidate)) {
        electronBin = candidate;
        break;
      }
    }
  }

  if (!electronBin) {
    return null;
  }

  return { electronBin, desktopDir };
}

export function registerWorkspaceCommands(program: Command, ctx: CliContext): void {
  const t0 = ctx.getTranslator();

  // -------------------------------------------------------------------------
  // pyp init [dir]
  // -------------------------------------------------------------------------
  program
    .command('init [dir]')
    .description(t0('cli.cmdInit'))
    .option('-n, --name <name>', 'Problem name')
    .option('--langs <list>', 'Comma-separated statement languages (e.g. vi,en,zh)')
    .option('--time-limit <ms>', 'Time limit in milliseconds', '1000')
    .option('--memory-limit <mb>', 'Memory limit in megabytes', '256')
    .option('--interactive', 'Initialize as interactive problem', false)
    .option('--input-file <file>', 'Input file (default: stdin)', 'stdin')
    .option('--output-file <file>', 'Output file (default: stdout)', 'stdout')
    .option('--testset <testset>', 'Default testset name', 'tests')
    .option('--problem-id <id>', 'Associate with an existing Polygon problem ID')
    .option('--checker <preset>', 'Checker preset (see init --list-checkers)')
    .option('--no-libraries', 'Skip bundled offline testlib and standard checker sources')
    .option('--list-checkers', 'List checker presets without creating a workspace', false)
    .option('--format <format>', 'Manifest format (json or yaml)', 'json')
    .option('-f, --force', 'Overwrite existing problem manifest', false)
    .action(
      async (
        dirArg: string | undefined,
        opts: {
          name?: string;
          langs?: string;
          timeLimit: string;
          memoryLimit: string;
          interactive: boolean;
          inputFile: string;
          outputFile: string;
          testset: string;
          problemId?: string;
          checker?: string;
          libraries: boolean;
          listCheckers: boolean;
          format: string;
          force: boolean;
        }
      ) => {
        await ctx.runAction(async () => {
          const t = ctx.getTranslator();
          const out = ctx.getOutput();
          if (opts.listCheckers || dirArg === 'checkers') {
            if (out.json) {
              printJson(out, { defaultChecker: DEFAULT_CHECKER_PRESET, checkers: CHECKER_PRESETS });
            } else {
              for (const preset of CHECKER_PRESETS) {
                out.stdout(`${preset.id}${preset.id === DEFAULT_CHECKER_PRESET ? ' (default)' : ''}: ${preset.description}`);
              }
            }
            return;
          }
          const targetDir = path.resolve(dirArg ?? '.');
          const problemId = opts.problemId === undefined ? undefined : parseWorkspaceProblemId(opts.problemId, t);

          let problemName = opts.name;
          if (!problemName && !out.json && process.stdin.isTTY) {
            problemName = await promptInput(
              t('cli.promptProblemName'),
              path.basename(targetDir) || 'New Problem'
            );
          }

          let rawLangs = opts.langs;
          if (!rawLangs && !out.json && process.stdin.isTTY) {
            rawLangs = await promptInput(t('cli.promptLanguages'), 'vi,en');
          }
          const langList = (parseCommaList(rawLangs) ?? ['english']).map((l) =>
            ctx.normalizeStatementLanguage(l)
          );

          const format: WorkspaceManifestFormat = opts.format === 'yaml' ? 'yaml' : 'json';
          const project = await initProblemWorkspace(targetDir, {
            name: problemName,
            problemId,
            checker: opts.checker,
            includeLibraries: opts.libraries,
            languages: langList,
            timeLimit: parseIntStrict(opts.timeLimit, 'timeLimit'),
            memoryLimit: parseIntStrict(opts.memoryLimit, 'memoryLimit'),
            interactive: Boolean(opts.interactive),
            inputFile: opts.inputFile,
            outputFile: opts.outputFile,
            testset: opts.testset,
            format,
            overwrite: Boolean(opts.force),
          });

          printSuccess(out, t('workspace.initSuccess', { dir: targetDir }), {
            ok: true,
            dir: targetDir,
            languages: Object.keys(project.statements),
            project,
          });
        });
      }
    );

  // -------------------------------------------------------------------------
  // pyp pull <problemId> [dir]
  // -------------------------------------------------------------------------
  program
    .command('pull <problemId> [dir]')
    .description(t0('cli.cmdPull'))
    .option('--testset <testset>', 'Testset to pull', 'tests')
    .option('--no-tests', 'Skip pulling test inputs')
    .option('--no-resources', 'Skip pulling statement resources')
    .option('--no-files', 'Skip pulling problem files')
    .option('--no-solutions', 'Skip pulling solutions')
    .option('--no-judge-tests', 'Skip pulling validator/checker tests')
    .option('--format <format>', 'Manifest format (json or yaml)', 'json')
    .action(
      async (
        problemIdStr: string,
        dirArg: string | undefined,
        opts: {
          testset: string;
          tests: boolean;
          resources: boolean;
          files: boolean;
          solutions: boolean;
          judgeTests: boolean;
          format: string;
        }
      ) => {
        await ctx.runAction(async () => {
          const t = ctx.getTranslator();
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          const targetDir = path.resolve(dirArg ?? '.');
          const client = ctx.getClient();

          printInfo(out, t('cli.statusPulling', { problemId }));
          const project = await pullProblemFromPolygon(client, problemId, targetDir, {
            testset: opts.testset,
            includeTests: opts.tests,
            includeResources: opts.resources,
            includeFiles: opts.files,
            includeSolutions: opts.solutions,
            includeJudgeTests: opts.judgeTests,
            format: opts.format === 'yaml' ? 'yaml' : 'json',
          });

          printSuccess(out, t('workspace.pullComplete', { problemId, dir: targetDir }), {
            ok: true,
            problemId,
            dir: targetDir,
            statements: Object.keys(project.statements),
            project,
          });
        });
      }
    );

  // -------------------------------------------------------------------------
  // pyp push <problemId> [dir]
  // -------------------------------------------------------------------------
  program
    .command('push <problemId> [dir]')
    .description(t0('cli.cmdPush'))
    .option(
      '--sections <list>',
      'Comma-separated sections (info,meta,files,judge,solutions,groups,script,tests,resources,statements,commit)'
    )
    .option('--langs <list>', 'Comma-separated statement languages to push (e.g. vi,en,zh)')
    .option('--testset <testset>', 'Override testset name')
    .option('--commit', 'Commit changes to Polygon after pushing', false)
    .option('-m, --message <message>', 'Commit message')
    .option('--minor', 'Mark commit as minorChanges', false)
    .option('--stop-on-error', 'Stop immediately on first failed step', false)
    .action(
      async (
        problemIdStr: string,
        dirArg: string | undefined,
        opts: {
          sections?: string;
          langs?: string;
          testset?: string;
          commit: boolean;
          message?: string;
          minor: boolean;
          stopOnError: boolean;
        }
      ) => {
        await ctx.runAction(async () => {
          const t = ctx.getTranslator();
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          const targetDir = path.resolve(dirArg ?? '.');

          if (!hasProblemWorkspace(targetDir)) {
            throw new Error(t('cli.errWorkspaceNotFound', { dir: targetDir }));
          }

          const sections = parseCommaList(opts.sections);
          const languages = parseCommaList(opts.langs)?.map((l) =>
            ctx.normalizeStatementLanguage(l)
          );
          const client = ctx.getClient();

          printInfo(out, t('cli.statusPushing', { problemId }));
          const result = await pushProblemToPolygon(client, problemId, targetDir, {
            sections,
            languages,
            testset: opts.testset,
            commit: opts.commit,
            commitMessage: opts.message,
            minorChanges: opts.minor,
            stopOnError: opts.stopOnError,
          });

          if (out.json) {
            printJson(out, result);
          } else {
            for (const step of result.steps) {
              const icon = colorizeStepStatus(step.status);
              const label = step.target ? `${step.section}:${step.action} (${step.target})` : `${step.section}:${step.action}`;
              const detail = step.message ? chalk.dim(` — ${step.message}`) : '';
              out.stdout(`  ${icon} ${label}${detail}`);
            }
            const succeeded = result.steps.filter((s) => s.status === 'ok').length;
            const total = result.steps.length;
            if (result.ok) {
              printSuccess(out, t('workspace.pushComplete', { succeeded, total }));
            } else {
              printWarn(out, t('workspace.pushComplete', { succeeded, total }));
            }
          }

          if (!result.ok) {
            if (ctx.runtime.throwOnError) {
              throw new Error('One or more push steps failed.');
            }
            process.exitCode = 1;
          }
        });
      }
    );

  program
    .command('publish [dir]')
    .description('Publish a workspace to its remembered Polygon problem or explicitly create one')
    .option('--create', 'Allow creating a Polygon problem when no ID is remembered', false)
    .option('--problem-id <id>', 'Publish to an existing Polygon problem and remember its ID',
      (id: string, ids: string[] = []) => [...ids, id])
    .option('--sections <list>', 'Comma-separated sections to push')
    .option('--langs <list>', 'Comma-separated statement languages to push')
    .option('--testset <testset>', 'Override testset name')
    .option('--commit', 'Commit changes to Polygon after pushing', false)
    .option('-m, --message <message>', 'Commit message')
    .option('--minor', 'Mark commit as minorChanges', false)
    .option('--stop-on-error', 'Stop immediately on first failed step', false)
    .action(async (dirArg: string | undefined, opts: {
      create: boolean;
      problemId?: string[];
      sections?: string;
      langs?: string;
      testset?: string;
      commit: boolean;
      message?: string;
      minor: boolean;
      stopOnError: boolean;
    }) => {
      await ctx.runAction(async () => {
        const t = ctx.getTranslator();
        const [rawProblemId, repeatedProblemId] = opts.problemId ?? [];
        if (opts.create && rawProblemId !== undefined) {
          throw new Error('Choose either --problem-id or --create, not both');
        }
        if (repeatedProblemId !== undefined) {
          throw new Error('Specify --problem-id only once');
        }
        const problemId = rawProblemId === undefined ? undefined : parseWorkspaceProblemId(rawProblemId, t);
        const out = ctx.getOutput();
        const targetDir = path.resolve(dirArg ?? '.');
        if (!hasProblemWorkspace(targetDir)) {
          throw new Error(t('cli.errWorkspaceNotFound', { dir: targetDir }));
        }
        const result = await publishProblemWorkspace(ctx.getClient(), targetDir, {
          create: opts.create,
          problemId,
          sections: parseCommaList(opts.sections),
          languages: parseCommaList(opts.langs)?.map((language) => ctx.normalizeStatementLanguage(language)),
          testset: opts.testset,
          commit: opts.commit,
          commitMessage: opts.message,
          minorChanges: opts.minor,
          stopOnError: opts.stopOnError,
        });
        if (out.json) {
          printJson(out, result);
        } else {
          for (const step of result.steps) {
            out.stdout(`  ${colorizeStepStatus(step.status)} ${step.section}:${step.action}${step.target ? ` (${step.target})` : ''}${step.message ? ` - ${step.message}` : ''}`);
          }
          const message = `${result.created ? 'Created and published' : 'Published'} Polygon problem #${result.problemId}`;
          if (result.ok) printSuccess(out, message);
          else printWarn(out, `Publish incomplete for Polygon problem #${result.problemId}`);
        }
        if (!result.ok) {
          if (ctx.runtime.throwOnError) throw new Error('One or more publish steps failed.');
          process.exitCode = 1;
        }
      });
    });

  // -------------------------------------------------------------------------
  // pyp ui / pyp app
  // -------------------------------------------------------------------------
  program
    .command('ui')
    .alias('app')
    .description(t0('cli.cmdUi'))
    .option('-d, --dir <workspace>', 'Local problem workspace directory', process.cwd())
    .option('--web', 'Start local HTTP server & browser Web UI instead of Desktop App', false)
    .option('-p, --port <port>', 'Port for --web mode', '3847')
    .option('--host <host>', 'Host for --web mode', '127.0.0.1')
    .option('--no-open', 'Do not auto-open browser in --web mode')
    .option('--dev-url <url>', 'Renderer dev server URL (for Electron dev mode)')
    .action(
      async (opts: {
        dir: string;
        web: boolean;
        port: string;
        host: string;
        open: boolean;
        devUrl?: string;
      }) => {
        await ctx.runAction(async () => {
          const t = ctx.getTranslator();
          const out = ctx.getOutput();
          const workspaceDir = path.resolve(opts.dir);

          if (!opts.web) {
            const desktop = resolveDesktopRuntime();
            if (desktop) {
              printInfo(out, t('desktop.launching'));
              const env: NodeJS.ProcessEnv = { ...process.env, PYP_WORKSPACE_DIR: workspaceDir };
              delete env.ELECTRON_RUN_AS_NODE;
              if (opts.devUrl) {
                env.PYP_DEV_URL = opts.devUrl;
              }
              const args = [desktop.desktopDir, '--dir', workspaceDir];
              const useShell = process.platform === 'win32' && desktop.electronBin.toLowerCase().endsWith('.cmd');
              const child = spawn(desktop.electronBin, args, {
                env,
                stdio: 'inherit',
                shell: useShell,
              });
              await new Promise<void>((resolve, reject) => {
                child.once('error', reject);
                child.once('exit', (code) => {
                  if (code && code !== 0) {
                    process.exitCode = code;
                  }
                  resolve();
                });
              });
              return;
            }

            printWarn(
              out,
              'PYP Desktop App (Electron) is not installed in this environment. Download the standalone Windows .exe from https://github.com/DangMinhSang/pyp/releases or run `pyp ui --web` to start the local HTTP server.'
            );
            return;
          }

          const port = parseIntStrict(opts.port, 'port');
          const started = await startServer({
            port,
            host: opts.host,
            workspaceDir,
            profileStore: ctx.profileStore,
            requireStaticUi: true,
          });
          printSuccess(out, t('cli.statusServerStarted', { url: started.url }), {
            ok: true,
            url: started.url,
            port: started.port,
            workspaceDir,
          });
          if (opts.open) {
            openBrowser(started.url);
          }

          // Keep alive until SIGINT / SIGTERM
          await new Promise<void>((resolve) => {
            const shutdown = () => {
              started.close().finally(() => resolve());
            };
            process.once('SIGINT', shutdown);
            process.once('SIGTERM', shutdown);
          });
        });
      }
    );
}
