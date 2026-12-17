import path from 'node:path';
import type { Command } from 'commander';
import chalk from 'chalk';
import { DEFAULT_POLYGON_API_URL } from '@pyp/core';
import { SUPPORTED_UI_LOCALES, isUiLocale } from '@pyp/i18n';
import type { CliContext } from '../context.js';
import { printError, printJson, printSuccess, printWarn } from '../output.js';
import { formatTable, promptInput, promptSecret } from '../utils.js';

export function registerAuthAndConfigCommands(program: Command, ctx: CliContext): void {
  const t0 = ctx.getTranslator();

  // -------------------------------------------------------------------------
  // pyp auth
  // -------------------------------------------------------------------------
  const auth = program.command('auth').description(t0('cli.cmdAuth'));

  auth
    .command('add [name]')
    .description(t0('cli.cmdAuthAdd'))
    .option('-n, --name <name>', 'Profile name')
    .option('-k, --key <apiKey>', 'Polygon API key')
    .option('-s, --secret <apiSecret>', 'Polygon API secret')
    .option('-u, --url <apiUrl>', 'Polygon API base URL')
    .option('--pin <pin>', 'Optional default PIN')
    .option('--active', 'Set this profile as active (default for first profile)')
    .action(
      async (
        nameArg: string | undefined,
        opts: {
          name?: string;
          key?: string;
          secret?: string;
          url?: string;
          pin?: string;
          active?: boolean;
        }
      ) => {
        await ctx.runAction(async () => {
          const t = ctx.getTranslator();
          const out = ctx.getOutput();

          let name = nameArg ?? opts.name;
          if (!name) {
            name = await promptInput(t('cli.promptProfileName'), 'default');
          }
          let apiKey = opts.key;
          if (!apiKey) {
            apiKey = await promptInput(t('cli.promptApiKey'));
          }
          let apiSecret = opts.secret;
          if (!apiSecret && !ctx.profileStore.getProfile(name)) {
            apiSecret = await promptSecret(t('cli.promptApiSecret'));
          }

          const saved = ctx.profileStore.saveProfile({
            name,
            apiKey,
            apiSecret,
            apiUrl: opts.url ?? ctx.getGlobalOpts().apiUrl,
            pin: opts.pin,
            setActive: opts.active,
          });
          const active = ctx.profileStore.getActiveProfileName();

          printSuccess(out, t('auth.profileSaved', { name: saved.name }), {
            ok: true,
            active,
            profile: saved,
          });
        });
      }
    );

  auth
    .command('list')
    .description(t0('cli.cmdAuthList'))
    .action(async () => {
      await ctx.runAction(() => {
        const t = ctx.getTranslator();
        const out = ctx.getOutput();
        const cfg = ctx.profileStore.load();
        const profiles = ctx.profileStore.listProfiles();

        if (out.json) {
          printJson(out, {
            active: cfg.activeProfile,
            profiles,
            configPath: ctx.profileStore.getConfigPath(),
          });
          return;
        }

        if (profiles.length === 0) {
          printWarn(out, t('auth.noProfile'));
          return;
        }

        const rows = profiles.map((p) => [
          p.name === cfg.activeProfile ? chalk.green('* ' + p.name) : '  ' + p.name,
          p.apiKey,
          p.secretMasked,
          p.apiUrl,
        ]);
        out.stdout(
          formatTable([t('auth.profileName'), t('auth.apiKey'), t('auth.apiSecret'), t('auth.apiUrl')], rows)
        );
      });
    });

  auth
    .command('use <name>')
    .description(t0('cli.cmdAuthUse'))
    .action(async (name: string) => {
      await ctx.runAction(() => {
        const t = ctx.getTranslator();
        const out = ctx.getOutput();
        ctx.profileStore.setActiveProfile(name);
        printSuccess(out, t('auth.profileActivated', { name }), { ok: true, active: name });
      });
    });

  auth
    .command('remove <name>')
    .alias('rm')
    .description(t0('cli.cmdAuthRemove'))
    .action(async (name: string) => {
      await ctx.runAction(() => {
        const t = ctx.getTranslator();
        const out = ctx.getOutput();
        const res = ctx.profileStore.deleteProfile(name);
        if (!res.deleted) {
          throw new Error(`Profile "${name}" not found.`);
        }
        printSuccess(out, t('auth.profileDeleted', { name }), {
          ok: true,
          deleted: name,
          active: res.activeProfile,
        });
      });
    });

  auth
    .command('test [name]')
    .description(t0('cli.cmdAuthTest'))
    .option('-k, --key <apiKey>', 'Test explicit API key')
    .option('-s, --secret <apiSecret>', 'Test explicit API secret')
    .option('-u, --url <apiUrl>', 'Test explicit API URL')
    .action(
      async (
        name: string | undefined,
        opts: { key?: string; secret?: string; url?: string }
      ) => {
        await ctx.runAction(async () => {
          const t = ctx.getTranslator();
          const out = ctx.getOutput();
          const client =
            opts.key && opts.secret
              ? ctx.makeClient({
                  apiKey: opts.key,
                  apiSecret: opts.secret,
                  baseUrl: opts.url,
                })
              : ctx.getClient(name);

          const problems = await client.problemsList();
          printSuccess(out, t('auth.connectionOk', { count: problems.length }), {
            ok: true,
            problemCount: problems.length,
          });
        });
      }
    );

  // -------------------------------------------------------------------------
  // pyp config
  // -------------------------------------------------------------------------
  const config = program.command('config').description(t0('cli.cmdConfig'));

  config
    .command('lang <locale>')
    .description(t0('cli.cmdConfigLang'))
    .action(async (locale: string) => {
      await ctx.runAction(() => {
        const t = ctx.getTranslator();
        const out = ctx.getOutput();
        const normalized = locale.trim().toLowerCase();
        if (!isUiLocale(normalized)) {
          printError(out, t('cli.errInvalidLang', { lang: locale }), {
            supported: SUPPORTED_UI_LOCALES,
          });
          if (ctx.runtime.throwOnError) {
            throw new Error(t('cli.errInvalidLang', { lang: locale }));
          }
          process.exitCode = 1;
          return;
        }
        const updated = ctx.profileStore.updateConfig({ defaultLang: normalized });
        printSuccess(out, `Default language set to "${updated.defaultLang}".`, {
          ok: true,
          defaultLang: updated.defaultLang,
        });
      });
    });

  config
    .command('workspace <dir>')
    .description('Set default local problem workspace directory')
    .action(async (dir: string) => {
      await ctx.runAction(() => {
        const out = ctx.getOutput();
        const resolved = path.resolve(dir);
        const updated = ctx.profileStore.updateConfig({ workspaceDir: resolved });
        printSuccess(out, `Default workspace directory set to "${updated.workspaceDir}".`, {
          ok: true,
          workspaceDir: updated.workspaceDir,
        });
      });
    });

  config
    .command('show')
    .description(t0('cli.cmdConfigShow'))
    .action(async () => {
      await ctx.runAction(() => {
        const out = ctx.getOutput();
        const cfg = ctx.profileStore.load();
        const data = {
          configPath: ctx.profileStore.getConfigPath(),
          activeProfile: cfg.activeProfile,
          defaultLang: cfg.defaultLang,
          effectiveLang: ctx.getLocale(),
          workspaceDir: cfg.workspaceDir ?? process.cwd(),
          profileCount: Object.keys(cfg.profiles).length,
          envOverride: Boolean(process.env.POLYGON_API_KEY && process.env.POLYGON_API_SECRET),
        };
        if (out.json) {
          printJson(out, data);
          return;
        }
        out.stdout(
          formatTable(
            ['Key', 'Value'],
            [
              ['Config Path', data.configPath],
              ['Active Profile', data.activeProfile ?? '(none)'],
              ['Default Language', data.defaultLang],
              ['Effective Language', data.effectiveLang],
              ['Workspace Dir', data.workspaceDir],
              ['Saved Profiles', data.profileCount],
              ['Env Override', data.envOverride ? 'yes (POLYGON_API_KEY)' : 'no'],
            ]
          )
        );
      });
    });
}
