import chalk from 'chalk';

export interface OutputContext {
  json: boolean;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

export function createOutputContext(json: boolean, io?: {
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
}): OutputContext {
  return {
    json,
    stdout: io?.stdout ?? ((text: string) => process.stdout.write(`${text}\n`)),
    stderr: io?.stderr ?? ((text: string) => process.stderr.write(`${text}\n`)),
  };
}

export function printJson(ctx: OutputContext, data: unknown): void {
  ctx.stdout(JSON.stringify(data, null, 2));
}

export function printSuccess(ctx: OutputContext, message: string, data?: unknown): void {
  if (ctx.json) {
    printJson(ctx, data ?? { ok: true, message });
  } else {
    ctx.stdout(`${chalk.green('✔')} ${message}`);
  }
}

export function printError(ctx: OutputContext, message: string, details?: unknown): void {
  if (ctx.json) {
    ctx.stderr(JSON.stringify({ ok: false, error: message, ...(details ? { details } : {}) }, null, 2));
  } else {
    ctx.stderr(`${chalk.red('✖')} ${chalk.red(message)}`);
  }
}

export function printWarn(ctx: OutputContext, message: string): void {
  if (!ctx.json) {
    ctx.stdout(`${chalk.yellow('!')} ${chalk.yellow(message)}`);
  }
}

export function printInfo(ctx: OutputContext, message: string): void {
  if (!ctx.json) {
    ctx.stdout(`${chalk.cyan('ℹ')} ${message}`);
  }
}

export function colorizeSolutionTag(tag: string): string {
  switch (tag) {
    case 'MA':
      return chalk.bold.green(tag);
    case 'OK':
      return chalk.green(tag);
    case 'TL':
    case 'TO':
      return chalk.yellow(tag);
    case 'WA':
    case 'RJ':
    case 'PE':
    case 'ML':
    case 'RE':
      return chalk.red(tag);
    default:
      return chalk.white(tag);
  }
}

export function colorizeStepStatus(status: string): string {
  switch (status) {
    case 'ok':
    case 'success':
      return chalk.green('✔');
    case 'skipped':
      return chalk.dim('⊘');
    case 'error':
    case 'failed':
      return chalk.red('✖');
    default:
      return chalk.cyan('•');
  }
}
