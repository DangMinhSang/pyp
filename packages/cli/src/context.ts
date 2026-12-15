import type { Command } from 'commander';
import {
  PolygonApiError,
  PolygonClient,
  ProfileStore,
  normalizePolygonLang,
  type PolygonClientOptions,
} from '@pyp/core';
import {
  createTranslator,
  detectLocale,
  resolvePolygonLang,
  type TranslatorFn,
  type UiLocale,
} from '@pyp/i18n';
import { createOutputContext, printError, type OutputContext } from './output.js';

export interface GlobalCliOptions {
  profile?: string;
  lang?: string;
  json?: boolean;
  apiUrl?: string;
  pin?: string;
}

export interface CliRuntimeOptions {
  profileStore?: ProfileStore;
  clientFactory?: (options: PolygonClientOptions) => PolygonClient;
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
  /** Pre-parsed initial UI locale (e.g. from leading `--lang` before `--help`). */
  initialLang?: string;
  /** When true, throw errors instead of setting process.exitCode (handy for tests). */
  throwOnError?: boolean;
  /** Suppress Commander's process.exit() on parse errors (handy for tests). */
  exitOverride?: boolean;
}

export class CliContext {
  readonly profileStore: ProfileStore;
  readonly runtime: CliRuntimeOptions;
  private readonly program: Command;
  private activeCommand: Command | null = null;

  constructor(program: Command, runtime: CliRuntimeOptions = {}) {
    this.program = program;
    this.runtime = runtime;
    this.profileStore = runtime.profileStore ?? new ProfileStore();
  }

  setActiveCommand(cmd: Command): void {
    this.activeCommand = cmd;
  }

  getGlobalOpts(): GlobalCliOptions {
    const rootOpts = this.program.opts<GlobalCliOptions>();
    if (!this.activeCommand || this.activeCommand === this.program) {
      return rootOpts;
    }
    const subOpts = this.activeCommand.opts<GlobalCliOptions & { uiLang?: string }>();
    const ownsStatementLang =
      this.activeCommand.parent?.name() === 'statement' &&
      (this.activeCommand.name() === 'save' || this.activeCommand.name() === 'delete');

    return {
      profile: subOpts.profile ?? rootOpts.profile,
      lang: ownsStatementLang ? (subOpts.uiLang ?? rootOpts.lang) : (subOpts.lang ?? rootOpts.lang),
      json: Boolean(subOpts.json || rootOpts.json),
      apiUrl: subOpts.apiUrl ?? rootOpts.apiUrl,
      pin: subOpts.pin ?? rootOpts.pin,
    };
  }

  getLocale(): UiLocale {
    const opts = this.getGlobalOpts();
    const cfg = this.profileStore.load();
    return detectLocale(opts.lang ?? this.runtime.initialLang ?? process.env.PYP_LANG ?? cfg.defaultLang);
  }

  getTranslator(): TranslatorFn {
    return createTranslator(this.getLocale());
  }

  getOutput(): OutputContext {
    const opts = this.getGlobalOpts();
    return createOutputContext(Boolean(opts.json), {
      stdout: this.runtime.stdout,
      stderr: this.runtime.stderr,
    });
  }

  makeClient(options: PolygonClientOptions): PolygonClient {
    if (this.runtime.clientFactory) {
      return this.runtime.clientFactory(options);
    }
    return new PolygonClient(options);
  }

  getClient(profileOverride?: string): PolygonClient {
    const opts = this.getGlobalOpts();
    const profileName = profileOverride ?? opts.profile;
    const profile = this.profileStore.resolveProfile(profileName);
    if (!profile) {
      const t = this.getTranslator();
      throw new Error(
        profileName
          ? `Polygon profile "${profileName}" not found.`
          : t('cli.errNoProfile')
      );
    }
    return this.makeClient({
      apiKey: profile.apiKey,
      apiSecret: profile.apiSecret,
      baseUrl: opts.apiUrl?.trim() || profile.apiUrl,
      defaultPin: opts.pin?.trim() || profile.pin,
    });
  }

  normalizeStatementLanguage(raw: string): string {
    return resolvePolygonLang(raw) || normalizePolygonLang(raw);
  }

  async runAction(fn: () => Promise<void> | void): Promise<void> {
    try {
      await fn();
    } catch (err) {
      const out = this.getOutput();
      const t = this.getTranslator();
      if (err instanceof PolygonApiError) {
        printError(out, t('cli.errApiFailed', { message: err.comment }), {
          method: err.method,
          comment: err.comment,
          httpStatus: err.httpStatus,
        });
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        printError(out, msg);
      }

      if (this.runtime.throwOnError) {
        throw err;
      }
      process.exitCode = 1;
    }
  }
}
