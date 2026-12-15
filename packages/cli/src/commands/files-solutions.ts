import fs from 'node:fs';
import path from 'node:path';
import type { Command } from 'commander';
import type {
  ProblemFileType,
  SolutionExtraTag,
  SolutionTag,
} from '@pyp/core';
import type { CliContext } from '../context.js';
import { colorizeSolutionTag, printJson, printSuccess, printWarn } from '../output.js';
import {
  formatTable,
  parseBool,
  parseIntStrict,
  writeOutputFile,
} from '../utils.js';

export function registerFilesAndSolutionsCommands(program: Command, ctx: CliContext): void {
  const t0 = ctx.getTranslator();

  // -------------------------------------------------------------------------
  // pyp file
  // -------------------------------------------------------------------------
  const file = program.command('file').description(t0('cli.cmdFile'));

  file
    .command('list <problemId>')
    .description('List source, resource, and auxiliary files (problem.files)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const files = await ctx.getClient().problemFiles({ problemId });
        if (out.json) {
          printJson(out, files);
          return;
        }
        const rows = [
          ...files.sourceFiles.map((f) => ['source', f.name, f.length, f.sourceType ?? '']),
          ...files.resourceFiles.map((f) => ['resource', f.name, f.length, f.resourceAdvancedProperties?.forTypes ?? '']),
          ...files.auxFiles.map((f) => ['aux', f.name, f.length, '']),
        ];
        if (rows.length === 0) {
          printWarn(out, 'No files found.');
          return;
        }
        out.stdout(formatTable(['Type', 'Name', 'Length', 'Source/Meta'], rows));
      });
    });

  file
    .command('view <problemId>')
    .description('View or download a problem file (problem.viewFile)')
    .requiredOption('--type <type>', 'File type (source|resource|aux)')
    .requiredOption('--name <name>', 'File name')
    .option('-o, --out <path>', 'Write file contents to local path')
    .action(async (problemIdStr: string, opts: { type: string; name: string; out?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const type = opts.type as ProblemFileType;
        if (opts.out) {
          const bin = await ctx.getClient().problemViewFileBinary({ problemId, type, name: opts.name });
          const savedPath = writeOutputFile(opts.out, bin.data);
          printSuccess(out, `Saved file "${opts.name}" (${bin.data.length} bytes) to ${savedPath}`, {
            ok: true,
            path: savedPath,
            size: bin.data.length,
          });
          return;
        }
        const content = await ctx.getClient().problemViewFile({ problemId, type, name: opts.name });
        if (out.json) printJson(out, { problemId, type, name: opts.name, content });
        else out.stdout(content);
      });
    });

  file
    .command('save <problemId>')
    .description('Upload or update a problem file (problem.saveFile)')
    .requiredOption('--type <type>', 'File type (source|resource|aux)')
    .option('--name <name>', 'File name on Polygon (defaults to basename of --file)')
    .option('--file <path>', 'Local file path to upload')
    .option('--content <text>', 'Inline text content')
    .option('--source-type <sourceType>', 'Compiler/sourceType for source files')
    .option('--for-types <forTypes>', 'Semicolon-separated types for resource files')
    .option('--stages <stages>', 'Semicolon-separated stages (COMPILE;RUN)')
    .option('--assets <assets>', 'Semicolon-separated assets (VALIDATOR;INTERACTOR;CHECKER;SOLUTION)')
    .option('--check-existing <bool>', 'Fail if file already exists (true/false)')
    .action(
      async (
        problemIdStr: string,
        opts: {
          type: string;
          name?: string;
          file?: string;
          content?: string;
          sourceType?: string;
          forTypes?: string;
          stages?: string;
          assets?: string;
          checkExisting?: string;
        }
      ) => {
        await ctx.runAction(async () => {
          const t = ctx.getTranslator();
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          const type = opts.type as ProblemFileType;

          let fileData: string | Buffer | undefined = opts.content;
          let name = opts.name?.trim();
          if (opts.file) {
            const abs = path.resolve(opts.file);
            fileData = fs.readFileSync(abs);
            if (!name) name = path.basename(abs);
          }
          if (!name) {
            throw new Error('Either --name or --file must be provided.');
          }

          await ctx.getClient().problemSaveFile({
            problemId,
            type,
            name,
            file: fileData,
            sourceType: opts.sourceType,
            forTypes: opts.forTypes,
            stages: opts.stages,
            assets: opts.assets,
            checkExisting: parseBool(opts.checkExisting),
          });
          printSuccess(out, t('files.fileSaved', { name }), { ok: true, problemId, type, name });
        });
      }
    );

  file
    .command('delete <problemId>')
    .description('Delete a problem file (problem.deleteFile)')
    .requiredOption('--type <type>', 'File type (source|resource|aux)')
    .requiredOption('--name <name>', 'File name')
    .action(async (problemIdStr: string, opts: { type: string; name: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const type = opts.type as ProblemFileType;
        await ctx.getClient().problemDeleteFile({ problemId, type, name: opts.name });
        printSuccess(out, `Deleted ${type} file "${opts.name}".`, {
          ok: true,
          problemId,
          type,
          name: opts.name,
        });
      });
    });

  // -------------------------------------------------------------------------
  // pyp solution
  // -------------------------------------------------------------------------
  const solution = program.command('solution').description(t0('cli.cmdSolution'));

  solution
    .command('list <problemId>')
    .description('List problem solutions (problem.solutions)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const list = await ctx.getClient().problemSolutions({ problemId });
        if (out.json) {
          printJson(out, list);
          return;
        }
        if (list.length === 0) {
          printWarn(out, 'No solutions found.');
          return;
        }
        out.stdout(
          formatTable(
            ['Name', 'Tag', 'Source Type', 'Length'],
            list.map((s) => [s.name, colorizeSolutionTag(s.tag), s.sourceType, s.length])
          )
        );
      });
    });

  solution
    .command('view <problemId> <name>')
    .description('View or download solution source code (problem.viewSolution)')
    .option('-o, --out <path>', 'Write solution source code to file')
    .action(async (problemIdStr: string, name: string, opts: { out?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const content = await ctx.getClient().problemViewSolution({ problemId, name });
        if (opts.out) {
          const savedPath = writeOutputFile(opts.out, content);
          printSuccess(out, `Saved solution "${name}" to ${savedPath}`, { ok: true, path: savedPath });
          return;
        }
        if (out.json) printJson(out, { problemId, name, content });
        else out.stdout(content);
      });
    });

  solution
    .command('save <problemId>')
    .description('Upload or update a solution (problem.saveSolution)')
    .option('--name <name>', 'Solution filename on Polygon (defaults to basename of --file)')
    .option('--file <path>', 'Local solution source file path')
    .option('--content <text>', 'Inline source code')
    .option('--tag <tag>', 'Solution tag (MA|OK|RJ|TL|TO|TM|WA|PE|ML|NR|RE)')
    .option('--source-type <sourceType>', 'Compiler / sourceType')
    .option('--check-existing <bool>', 'Fail if solution already exists (true/false)')
    .action(
      async (
        problemIdStr: string,
        opts: {
          name?: string;
          file?: string;
          content?: string;
          tag?: string;
          sourceType?: string;
          checkExisting?: string;
        }
      ) => {
        await ctx.runAction(async () => {
          const t = ctx.getTranslator();
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');

          let fileData: string | Buffer | undefined = opts.content;
          let name = opts.name?.trim();
          if (opts.file) {
            const abs = path.resolve(opts.file);
            fileData = fs.readFileSync(abs);
            if (!name) name = path.basename(abs);
          }
          if (!name) {
            throw new Error('Either --name or --file must be provided.');
          }

          await ctx.getClient().problemSaveSolution({
            problemId,
            name,
            file: fileData,
            tag: opts.tag?.toUpperCase() as SolutionTag | undefined,
            sourceType: opts.sourceType,
            checkExisting: parseBool(opts.checkExisting),
          });
          printSuccess(out, t('solutions.solutionSaved', { name }), { ok: true, problemId, name });
        });
      }
    );

  solution
    .command('extra-tags <problemId>')
    .description('Add or remove extra testset/group tags for a solution (problem.editSolutionExtraTags)')
    .requiredOption('--name <name>', 'Solution filename')
    .requiredOption('--remove <bool>', 'Remove extra tag (true) or set it (false)')
    .option('--tag <tag>', 'Extra tag (OK|RJ|TL|TO|TM|WA|PE|ML|NR|RE)')
    .option('--testset <testset>', 'Target testset name')
    .option('--test-group <group>', 'Target test group name')
    .action(
      async (
        problemIdStr: string,
        opts: {
          name: string;
          remove: string;
          tag?: string;
          testset?: string;
          testGroup?: string;
        }
      ) => {
        await ctx.runAction(async () => {
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          const remove = parseBool(opts.remove);
          if (remove === undefined) {
            throw new Error('--remove must be true or false');
          }
          await ctx.getClient().problemEditSolutionExtraTags({
            problemId,
            name: opts.name,
            remove,
            tag: opts.tag?.toUpperCase() as SolutionExtraTag | undefined,
            testset: opts.testset,
            testGroup: opts.testGroup,
          });
          printSuccess(out, `Updated extra tags for solution "${opts.name}".`, {
            ok: true,
            problemId,
            name: opts.name,
          });
        });
      }
    );

  solution
    .command('delete <problemId> <name>')
    .description('Delete a solution (problem.deleteSolution)')
    .action(async (problemIdStr: string, name: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        await ctx.getClient().problemDeleteSolution({ problemId, name });
        printSuccess(out, `Deleted solution "${name}".`, { ok: true, problemId, name });
      });
    });
}
