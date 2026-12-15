import type { Command } from 'commander';
import chalk from 'chalk';
import type { DirectAccessType } from '@pyp/core';
import type { CliContext } from '../context.js';
import { printJson, printSuccess, printWarn } from '../output.js';
import { formatTable, parseBool, parseIntStrict, readTextOrFile } from '../utils.js';

export function registerProblemsAndInfoCommands(program: Command, ctx: CliContext): void {
  const t0 = ctx.getTranslator();

  // -------------------------------------------------------------------------
  // pyp problems
  // -------------------------------------------------------------------------
  const problems = program.command('problems').description(t0('cli.cmdProblems'));

  problems
    .command('list')
    .description('List accessible Polygon problems (problems.list)')
    .option('--show-deleted', 'Include deleted problems', false)
    .option('--id <id>', 'Filter by problem ID')
    .option('--name <name>', 'Filter by exact problem name')
    .option('--owner <owner>', 'Filter by owner handle')
    .action(
      async (opts: {
        showDeleted: boolean;
        id?: string;
        name?: string;
        owner?: string;
      }) => {
        await ctx.runAction(async () => {
          const t = ctx.getTranslator();
          const out = ctx.getOutput();
          const client = ctx.getClient();

          const list = await client.problemsList({
            showDeleted: opts.showDeleted || undefined,
            id: opts.id ? parseIntStrict(opts.id, 'id') : undefined,
            name: opts.name,
            owner: opts.owner,
          });

          if (out.json) {
            printJson(out, list);
            return;
          }
          if (list.length === 0) {
            printWarn(out, t('problems.noProblems'));
            return;
          }
          out.stdout(
            formatTable(
              ['ID', 'Name', 'Owner', 'Access', 'Rev', 'Modified', 'Deleted'],
              list.map((p) => [
                p.id,
                p.name,
                p.owner,
                p.accessType,
                p.revision,
                p.modified ? chalk.yellow('yes') : 'no',
                p.deleted ? chalk.red('yes') : 'no',
              ])
            )
          );
        });
      }
    );

  problems
    .command('create <name>')
    .description('Create a new empty problem in Polygon (problem.create)')
    .action(async (name: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const client = ctx.getClient();
        const created = await client.problemCreate({ name });
        printSuccess(out, `Created problem #${created.id} (${created.name}).`, created);
      });
    });

  // -------------------------------------------------------------------------
  // pyp contest
  // -------------------------------------------------------------------------
  const contest = program.command('contest').description('Inspect Polygon contests');

  contest
    .command('problems <contestId>')
    .description('List problems in a Polygon contest (contest.problems)')
    .action(async (contestIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const contestId = parseIntStrict(contestIdStr, 'contestId');
        const client = ctx.getClient();
        const map = await client.contestProblems({ contestId });

        if (out.json) {
          printJson(out, map);
          return;
        }
        const entries = Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
        if (entries.length === 0) {
          printWarn(out, `No problems found in contest #${contestId}.`);
          return;
        }
        out.stdout(
          formatTable(
            ['Index', 'ID', 'Name', 'Owner', 'Access', 'Rev'],
            entries.map(([idx, p]) => [idx, p.id, p.name, p.owner, p.accessType, p.revision])
          )
        );
      });
    });

  // -------------------------------------------------------------------------
  // pyp access
  // -------------------------------------------------------------------------
  const access = program.command('access').description('Manage problem user access permissions');

  access
    .command('list <problemId>')
    .description('List users with access to a problem (problem.accesses)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const list = await ctx.getClient().problemAccesses({ problemId });
        if (out.json) {
          printJson(out, list);
          return;
        }
        out.stdout(formatTable(['Login', 'Access Type'], list.map((a) => [a.login, a.accessType])));
      });
    });

  access
    .command('set <problemId> <login> <accessType>')
    .description('Grant or revoke direct access (READ|WRITE|NONE) (problem.setAccess)')
    .action(async (problemIdStr: string, login: string, accessType: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const normalized = accessType.toUpperCase() as DirectAccessType;
        await ctx.getClient().problemSetAccess({ problemId, login, accessType: normalized });
        printSuccess(out, `Set access for ${login} on #${problemId} to ${normalized}.`, {
          ok: true,
          problemId,
          login,
          accessType: normalized,
        });
      });
    });

  // -------------------------------------------------------------------------
  // pyp info
  // -------------------------------------------------------------------------
  const info = program.command('info').description(t0('cli.cmdInfo'));

  info
    .command('get <problemId>')
    .description('Get problem limits and I/O info (problem.info)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const data = await ctx.getClient().problemInfo({ problemId });
        if (out.json) {
          printJson(out, data);
          return;
        }
        out.stdout(
          formatTable(
            ['Field', 'Value'],
            [
              ['Input File', data.inputFile],
              ['Output File', data.outputFile],
              ['Time Limit (ms)', data.timeLimit],
              ['Memory Limit (MB)', data.memoryLimit],
              ['Interactive', data.interactive],
              ['Run Twice', data.runTwice ?? false],
              ['Well-Formed', data.wellFormed ?? ''],
            ]
          )
        );
      });
    });

  info
    .command('update <problemId>')
    .description('Update problem limits and I/O info (problem.updateInfo)')
    .option('--input-file <file>', 'Input filename or stdin')
    .option('--output-file <file>', 'Output filename or stdout')
    .option('--time-limit <ms>', 'Time limit in milliseconds (250..15000)')
    .option('--memory-limit <mb>', 'Memory limit in megabytes (4..1024)')
    .option('--interactive <bool>', 'Interactive mode (true/false)')
    .option('--well-formed <bool>', 'Well-formed flag (true/false)')
    .option('--run-twice <bool>', 'Run solution twice flag (true/false)')
    .option('--interactive-second-run <bool>', 'Interactive second run flag (true/false)')
    .option('--use-interaction-log <bool>', 'Use interaction log in examples (true/false)')
    .option('--skip-dup-tests <bool>', 'Skip duplicated tests validation (true/false)')
    .action(
      async (
        problemIdStr: string,
        opts: {
          inputFile?: string;
          outputFile?: string;
          timeLimit?: string;
          memoryLimit?: string;
          interactive?: string;
          wellFormed?: string;
          runTwice?: string;
          interactiveSecondRun?: string;
          useInteractionLog?: string;
          skipDupTests?: string;
        }
      ) => {
        await ctx.runAction(async () => {
          const t = ctx.getTranslator();
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          await ctx.getClient().problemUpdateInfo({
            problemId,
            inputFile: opts.inputFile,
            outputFile: opts.outputFile,
            timeLimit: opts.timeLimit !== undefined ? parseIntStrict(opts.timeLimit, 'timeLimit') : undefined,
            memoryLimit: opts.memoryLimit !== undefined ? parseIntStrict(opts.memoryLimit, 'memoryLimit') : undefined,
            interactive: parseBool(opts.interactive),
            wellFormed: parseBool(opts.wellFormed),
            runTwice: parseBool(opts.runTwice),
            interactiveSecondRun: parseBool(opts.interactiveSecondRun),
            useInteractionLogInExampleTests: parseBool(opts.useInteractionLog),
            skipDuplicatedTestsValidation: parseBool(opts.skipDupTests),
          });
          printSuccess(out, t('info.infoSaved'), { ok: true, problemId });
        });
      }
    );

  info
    .command('note-get <problemId>')
    .description('Get personal note for a problem (problem.note)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const note = await ctx.getClient().problemNote({ problemId });
        if (out.json) printJson(out, { problemId, note });
        else out.stdout(note);
      });
    });

  info
    .command('note-save <problemId>')
    .description('Save personal note for a problem (problem.saveNote)')
    .option('--text <text>', 'Note text')
    .option('--file <path>', 'Read note text from file')
    .action(async (problemIdStr: string, opts: { text?: string; file?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const note = readTextOrFile(opts.text, opts.file) ?? '';
        await ctx.getClient().problemSaveNote({ problemId, note });
        printSuccess(out, `Saved note for problem #${problemId}.`, { ok: true, problemId });
      });
    });

  // -------------------------------------------------------------------------
  // pyp meta
  // -------------------------------------------------------------------------
  const meta = program.command('meta').description('Manage general description, tutorial, and tags');

  meta
    .command('desc-get <problemId>')
    .description('View general description (problem.viewGeneralDescription)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const description = await ctx.getClient().problemViewGeneralDescription({ problemId });
        if (out.json) printJson(out, { problemId, description });
        else out.stdout(description);
      });
    });

  meta
    .command('desc-save <problemId>')
    .description('Save general description (problem.saveGeneralDescription)')
    .option('--text <text>', 'Description text')
    .option('--file <path>', 'Read description from file')
    .action(async (problemIdStr: string, opts: { text?: string; file?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const description = readTextOrFile(opts.text, opts.file) ?? '';
        await ctx.getClient().problemSaveGeneralDescription({ problemId, description });
        printSuccess(out, `Saved general description for problem #${problemId}.`, { ok: true, problemId });
      });
    });

  meta
    .command('tutorial-get <problemId>')
    .description('View general tutorial (problem.viewGeneralTutorial)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const tutorial = await ctx.getClient().problemViewGeneralTutorial({ problemId });
        if (out.json) printJson(out, { problemId, tutorial });
        else out.stdout(tutorial);
      });
    });

  meta
    .command('tutorial-save <problemId>')
    .description('Save general tutorial (problem.saveGeneralTutorial)')
    .option('--text <text>', 'Tutorial text')
    .option('--file <path>', 'Read tutorial from file')
    .action(async (problemIdStr: string, opts: { text?: string; file?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const tutorial = readTextOrFile(opts.text, opts.file) ?? '';
        await ctx.getClient().problemSaveGeneralTutorial({ problemId, tutorial });
        printSuccess(out, `Saved general tutorial for problem #${problemId}.`, { ok: true, problemId });
      });
    });

  meta
    .command('tags-get <problemId>')
    .description('View problem tags (problem.viewTags)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const tags = await ctx.getClient().problemViewTags({ problemId });
        if (out.json) printJson(out, tags);
        else out.stdout(tags.join(', '));
      });
    });

  meta
    .command('tags-save <problemId> [tags]')
    .description('Save problem tags (comma-separated) (problem.saveTags)')
    .option('--tags <tags>', 'Comma-separated list of tags')
    .action(async (problemIdStr: string, tagsArg: string | undefined, opts: { tags?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const tags = tagsArg ?? opts.tags ?? '';
        await ctx.getClient().problemSaveTags({ problemId, tags });
        printSuccess(out, `Saved tags for problem #${problemId}: ${tags}`, { ok: true, problemId, tags });
      });
    });

  // -------------------------------------------------------------------------
  // pyp vcs
  // -------------------------------------------------------------------------
  const vcs = program.command('vcs').description(t0('cli.cmdVcs'));

  vcs
    .command('update <problemId>')
    .description('Update working copy (problem.updateWorkingCopy)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const t = ctx.getTranslator();
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        await ctx.getClient().problemUpdateWorkingCopy({ problemId });
        printSuccess(out, t('vcs.updated'), { ok: true, problemId });
      });
    });

  vcs
    .command('discard <problemId>')
    .description('Discard uncommitted working copy changes (problem.discardWorkingCopy)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const t = ctx.getTranslator();
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        await ctx.getClient().problemDiscardWorkingCopy({ problemId });
        printSuccess(out, t('vcs.discarded'), { ok: true, problemId });
      });
    });

  vcs
    .command('commit <problemId>')
    .description('Commit working copy changes (problem.commitChanges)')
    .option('-m, --message <message>', 'Commit message')
    .option('--minor', 'Mark as minor changes (no email notification)', false)
    .action(async (problemIdStr: string, opts: { message?: string; minor: boolean }) => {
      await ctx.runAction(async () => {
        const t = ctx.getTranslator();
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const result = await ctx.getClient().problemCommitChanges({
          problemId,
          message: opts.message,
          minorChanges: opts.minor || undefined,
        });
        printSuccess(out, result.message || t('vcs.committed'), result);
      });
    });
}
