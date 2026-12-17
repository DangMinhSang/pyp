import { Command } from 'commander';
import { CliContext, type CliRuntimeOptions, type GlobalCliOptions } from './context.js';
import { registerAuthAndConfigCommands } from './commands/auth-config.js';
import { registerWorkspaceCommands } from './commands/workspace.js';
import { registerProblemsAndInfoCommands } from './commands/problems-info.js';
import { registerStatementsAndJudgeCommands } from './commands/statements-judge.js';
import { registerFilesAndSolutionsCommands } from './commands/files-solutions.js';
import { registerTestsPackagesAndApiCommands } from './commands/tests-packages.js';
import { registerMcpCommands } from './mcp.js';

export const CLI_VERSION = '1.2.0';

export { CliContext, type CliRuntimeOptions, type GlobalCliOptions } from './context.js';
export * from './utils.js';
export * from './output.js';

/**
 * Create a fully configured Commander program for the `pyp` CLI.
 */
export function createProgram(runtime: CliRuntimeOptions = {}): Command {
  const program = new Command();
  const ctx = new CliContext(program, runtime);
  const t = ctx.getTranslator();

  program
    .name('pyp')
    .description(t('cli.appDescription'))
    .version(CLI_VERSION, '-V, --version')
    .enablePositionalOptions()
    .option('-p, --profile <name>', t('cli.optProfile'))
    .option('-l, --lang <locale>', t('cli.optLang'))
    .option('--json', t('cli.optJson'), false)
    .option('--api-url <url>', 'Override Polygon API base URL')
    .option('--pin <pin>', 'Optional Polygon problem/contest PIN');

  if (runtime.exitOverride) {
    program.exitOverride();
  }
  if (runtime.stdout || runtime.stderr) {
    program.configureOutput({
      writeOut: (str) => (runtime.stdout ? runtime.stdout(str.replace(/\r?\n$/, '')) : process.stdout.write(str)),
      writeErr: (str) => (runtime.stderr ? runtime.stderr(str.replace(/\r?\n$/, '')) : process.stderr.write(str)),
    });
  }

  registerAuthAndConfigCommands(program, ctx);
  registerWorkspaceCommands(program, ctx);
  registerProblemsAndInfoCommands(program, ctx);
  registerStatementsAndJudgeCommands(program, ctx);
  registerFilesAndSolutionsCommands(program, ctx);
  registerTestsPackagesAndApiCommands(program, ctx);
  registerMcpCommands(program);

  // Propagate positional parsing & global convenience options to all subcommands so
  // both `pyp --json problems list` and `pyp problems list --json` work cleanly
  // without colliding with `pyp statement save --lang <statementLang>`.
  const attachGlobalOptions = (cmd: Command): void => {
    for (const sub of cmd.commands) {
      if (sub.name() === 'mcp') continue;
      sub.enablePositionalOptions();
      if (sub.commands.length > 0) {
        attachGlobalOptions(sub);
      } else {
        const hasLong = (flag: string) => sub.options.some((o) => o.long === flag);
        const hasShort = (flag: string) => sub.options.some((o) => o.short === flag);

        if (!hasLong('--profile')) {
          sub.option(hasShort('-p') ? '--profile <name>' : '-p, --profile <name>', t('cli.optProfile'));
        }
        if (!hasLong('--json')) {
          sub.option('--json', t('cli.optJson'));
        }
        if (!hasLong('--api-url')) {
          sub.option('--api-url <url>', 'Override Polygon API base URL');
        }
        if (!hasLong('--pin')) {
          sub.option('--pin <pin>', 'Optional Polygon problem/contest PIN');
        }
        if (!hasLong('--lang')) {
          sub.option(hasShort('-l') ? '--lang <locale>' : '-l, --lang <locale>', t('cli.optLang'));
        } else if (!hasLong('--ui-lang')) {
          sub.option('--ui-lang <locale>', t('cli.optLang'));
        }
      }
    }
  };
  attachGlobalOptions(program);

  program.hook('preAction', (_thisCommand, actionCommand) => {
    ctx.setActiveCommand(actionCommand);
  });

  return program;
}

function peekLeadingLang(argv: string[]): string | undefined {
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('-')) break;
    if ((arg === '--lang' || arg === '-l') && i + 1 < argv.length) {
      return argv[i + 1];
    }
    if (arg.startsWith('--lang=')) {
      return arg.slice('--lang='.length);
    }
  }
  return undefined;
}

/**
 * Parse argv and execute the `pyp` CLI.
 */
export async function runCli(
  argv: string[] = process.argv,
  runtime: CliRuntimeOptions = {}
): Promise<void> {
  if (argv[2] === 'mcp') {
    const program = new Command().name('pyp');
    if (runtime.exitOverride) program.exitOverride();
    registerMcpCommands(program);
    await program.parseAsync(argv);
    return;
  }
  const initialLang = runtime.initialLang ?? peekLeadingLang(argv);
  const program = createProgram(initialLang ? { ...runtime, initialLang } : runtime);
  await program.parseAsync(argv);
}
