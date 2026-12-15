import fs from 'node:fs';
import path from 'node:path';
import type { Command } from 'commander';
import {
  isValidStatementName,
  type CheckerTestVerdict,
  type ValidatorTestVerdict,
} from '@pyp/core';
import type { CliContext } from '../context.js';
import { printJson, printSuccess, printWarn } from '../output.js';
import {
  formatTable,
  parseBool,
  parseIntStrict,
  readTextOrFile,
  writeOutputFile,
} from '../utils.js';

export function registerStatementsAndJudgeCommands(program: Command, ctx: CliContext): void {
  const t0 = ctx.getTranslator();

  // -------------------------------------------------------------------------
  // pyp statement
  // -------------------------------------------------------------------------
  const statement = program.command('statement').description(t0('cli.cmdStatement'));

  statement
    .command('list <problemId>')
    .description('List all statements for a problem (problem.statements)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const map = await ctx.getClient().problemStatements({ problemId });
        if (out.json) {
          printJson(out, map);
          return;
        }
        const entries = Object.entries(map);
        if (entries.length === 0) {
          printWarn(out, `No statements found for problem #${problemId}.`);
          return;
        }
        out.stdout(
          formatTable(
            ['Language', 'Encoding', 'Name', 'Legend Len', 'Tutorial Len'],
            entries.map(([lang, s]) => [
              lang,
              s.encoding || 'UTF-8',
              s.name || '',
              (s.legend || '').length,
              (s.tutorial || '').length,
            ])
          )
        );
      });
    });

  statement
    .command('save <problemId>')
    .description('Create or update a problem statement in any language (problem.saveStatement)')
    .requiredOption('--lang <language>', 'Statement language (e.g. vietnamese, vi, chinese, zh, english, en)')
    .option('--encoding <encoding>', 'Text encoding (default: UTF-8)', 'UTF-8')
    .option('--name <name>', 'Problem title (single-line)')
    .option('--legend <text>', 'Problem legend')
    .option('--legend-file <path>', 'Read problem legend from file')
    .option('--input <text>', 'Input format description')
    .option('--input-file <path>', 'Read input format from file')
    .option('--output <text>', 'Output format description')
    .option('--output-file <path>', 'Read output format from file')
    .option('--interaction <text>', 'Interaction protocol')
    .option('--interaction-file <path>', 'Read interaction protocol from file')
    .option('--scoring <text>', 'Scoring description')
    .option('--scoring-file <path>', 'Read scoring description from file')
    .option('--notes <text>', 'Notes section')
    .option('--notes-file <path>', 'Read notes from file')
    .option('--tutorial <text>', 'Tutorial / editorial text')
    .option('--tutorial-file <path>', 'Read tutorial from file')
    .option('--show-in-review <bool>', 'Show statement in review (true/false)')
    .option('--show-cautions <bool>', 'Show cautions and grammatical fixes (true/false)')
    .action(
      async (
        problemIdStr: string,
        opts: {
          lang: string;
          encoding?: string;
          name?: string;
          legend?: string;
          legendFile?: string;
          input?: string;
          inputFile?: string;
          output?: string;
          outputFile?: string;
          interaction?: string;
          interactionFile?: string;
          scoring?: string;
          scoringFile?: string;
          notes?: string;
          notesFile?: string;
          tutorial?: string;
          tutorialFile?: string;
          showInReview?: string;
          showCautions?: string;
        }
      ) => {
        await ctx.runAction(async () => {
          const t = ctx.getTranslator();
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          const lang = ctx.normalizeStatementLanguage(opts.lang);

          if (opts.name !== undefined && !isValidStatementName(opts.name)) {
            throw new Error('Statement name must be single-line (no newline characters allowed).');
          }

          await ctx.getClient().problemSaveStatement({
            problemId,
            lang,
            encoding: opts.encoding,
            name: opts.name,
            legend: readTextOrFile(opts.legend, opts.legendFile),
            input: readTextOrFile(opts.input, opts.inputFile),
            output: readTextOrFile(opts.output, opts.outputFile),
            interaction: readTextOrFile(opts.interaction, opts.interactionFile),
            scoring: readTextOrFile(opts.scoring, opts.scoringFile),
            notes: readTextOrFile(opts.notes, opts.notesFile),
            tutorial: readTextOrFile(opts.tutorial, opts.tutorialFile),
            showInReview: parseBool(opts.showInReview),
            showCautionsAndGrammaticalFixes: parseBool(opts.showCautions),
          });
          printSuccess(out, t('statements.statementSaved', { lang }), {
            ok: true,
            problemId,
            lang,
          });
        });
      }
    );

  statement
    .command('delete <problemId>')
    .description('Delete a statement language (problem.deleteStatement)')
    .requiredOption('--lang <language>', 'Statement language to delete')
    .action(async (problemIdStr: string, opts: { lang: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const lang = ctx.normalizeStatementLanguage(opts.lang);
        await ctx.getClient().problemDeleteStatement({ problemId, lang });
        printSuccess(out, `Deleted statement (${lang}) from problem #${problemId}.`, {
          ok: true,
          problemId,
          lang,
        });
      });
    });

  statement
    .command('render <problemId>')
    .description('Render statements to HTML/PDF on Polygon (problem.renderStatements)')
    .option('--include-content', 'Include base64 rendered HTML/PDF content', false)
    .action(async (problemIdStr: string, opts: { includeContent: boolean }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const rendered = await ctx.getClient().problemRenderStatements({
          problemId,
          includeContent: opts.includeContent || undefined,
        });
        if (out.json) {
          printJson(out, rendered);
          return;
        }
        out.stdout(
          formatTable(
            ['Language', 'HTML Status', 'PDF Status', 'HTML Size', 'PDF Size'],
            rendered.statements.map((s) => [
              s.language,
              s.html.status,
              s.pdf.status,
              s.html.sizeBytes ?? '',
              s.pdf.sizeBytes ?? '',
            ])
          )
        );
      });
    });

  statement
    .command('resources <problemId>')
    .description('List statement resources (problem.statementResources)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const list = await ctx.getClient().problemStatementResources({ problemId });
        if (out.json) {
          printJson(out, list);
          return;
        }
        if (list.length === 0) {
          printWarn(out, 'No statement resources found.');
          return;
        }
        out.stdout(
          formatTable(
            ['Name', 'Length (bytes)', 'Modified'],
            list.map((f) => [f.name, f.length, new Date(f.modificationTimeSeconds * 1000).toISOString()])
          )
        );
      });
    });

  statement
    .command('view-resource <problemId>')
    .description('Download a statement resource file (problem.viewStatementResource)')
    .requiredOption('--name <name>', 'Resource filename')
    .option('-o, --out <path>', 'Write binary resource to file path')
    .action(async (problemIdStr: string, opts: { name: string; out?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const res = await ctx.getClient().problemViewStatementResource({
          problemId,
          name: opts.name,
        });
        if (opts.out) {
          const savedPath = writeOutputFile(opts.out, res.data);
          printSuccess(out, `Saved resource "${opts.name}" (${res.data.length} bytes) to ${savedPath}`, {
            ok: true,
            path: savedPath,
            size: res.data.length,
          });
        } else if (out.json) {
          printJson(out, {
            name: opts.name,
            size: res.data.length,
            contentType: res.contentType,
            base64: res.data.toString('base64'),
          });
        } else {
          process.stdout.write(res.data);
        }
      });
    });

  statement
    .command('save-resource <problemId>')
    .description('Upload a statement resource file (problem.saveStatementResource)')
    .requiredOption('--file <path>', 'Local file path to upload')
    .option('--name <name>', 'Resource name on Polygon (defaults to file basename)')
    .option('--check-existing <bool>', 'Fail if file already exists (true/false)')
    .action(
      async (
        problemIdStr: string,
        opts: { file: string; name?: string; checkExisting?: string }
      ) => {
        await ctx.runAction(async () => {
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          const absFile = path.resolve(opts.file);
          const data = fs.readFileSync(absFile);
          const name = opts.name?.trim() || path.basename(absFile);
          await ctx.getClient().problemSaveStatementResource({
            problemId,
            name,
            file: data,
            checkExisting: parseBool(opts.checkExisting),
          });
          printSuccess(out, `Uploaded statement resource "${name}" (${data.length} bytes).`, {
            ok: true,
            problemId,
            name,
            size: data.length,
          });
        });
      }
    );

  statement
    .command('delete-resource <problemId>')
    .description('Delete a statement resource file (problem.deleteStatementResource)')
    .requiredOption('--name <name>', 'Resource name')
    .action(async (problemIdStr: string, opts: { name: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        await ctx.getClient().problemDeleteStatementResource({ problemId, name: opts.name });
        printSuccess(out, `Deleted statement resource "${opts.name}".`, {
          ok: true,
          problemId,
          name: opts.name,
        });
      });
    });

  // -------------------------------------------------------------------------
  // pyp checker
  // -------------------------------------------------------------------------
  const checker = program.command('checker').description(t0('cli.cmdChecker'));

  checker
    .command('get <problemId>')
    .description('Get currently configured checker (problem.checker)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const value = await ctx.getClient().problemChecker({ problemId });
        if (out.json) printJson(out, { problemId, checker: value });
        else out.stdout(value || '(none)');
      });
    });

  checker
    .command('set <problemId> <checker>')
    .description('Set problem checker (e.g. std::ncmp.cpp or check.cpp) (problem.setChecker)')
    .action(async (problemIdStr: string, checkerName: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        await ctx.getClient().problemSetChecker({ problemId, checker: checkerName });
        printSuccess(out, `Set checker for problem #${problemId} to "${checkerName}".`, {
          ok: true,
          problemId,
          checker: checkerName,
        });
      });
    });

  checker
    .command('tests <problemId>')
    .description('List checker tests (problem.checkerTests)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const tests = await ctx.getClient().problemCheckerTests({ problemId });
        if (out.json) {
          printJson(out, tests);
          return;
        }
        if (tests.length === 0) {
          printWarn(out, 'No checker tests found.');
          return;
        }
        out.stdout(
          formatTable(
            ['Index', 'Expected Verdict', 'Run Verdict', 'Comment'],
            tests.map((ct) => [ct.index, ct.expectedVerdict, ct.runVerdict ?? '', ct.runComment ?? ''])
          )
        );
      });
    });

  checker
    .command('save-test <problemId>')
    .description('Add or edit a checker test (problem.saveCheckerTest)')
    .requiredOption('--index <index>', 'Checker test index (1-based)')
    .option('--verdict <verdict>', 'Expected verdict (OK|WRONG_ANSWER|CRASHED|PRESENTATION_ERROR)')
    .option('--input <text>', 'Test input')
    .option('--input-file <path>', 'Read test input from file')
    .option('--output <text>', 'Participant output')
    .option('--output-file <path>', 'Read participant output from file')
    .option('--answer <text>', 'Jury answer')
    .option('--answer-file <path>', 'Read jury answer from file')
    .option('--check-existing <bool>', 'Fail if test already exists (true/false)')
    .action(
      async (
        problemIdStr: string,
        opts: {
          index: string;
          verdict?: string;
          input?: string;
          inputFile?: string;
          output?: string;
          outputFile?: string;
          answer?: string;
          answerFile?: string;
          checkExisting?: string;
        }
      ) => {
        await ctx.runAction(async () => {
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          const testIndex = parseIntStrict(opts.index, 'index');
          await ctx.getClient().problemSaveCheckerTest({
            problemId,
            testIndex,
            testInput: readTextOrFile(opts.input, opts.inputFile),
            testOutput: readTextOrFile(opts.output, opts.outputFile),
            testAnswer: readTextOrFile(opts.answer, opts.answerFile),
            testVerdict: opts.verdict?.toUpperCase() as CheckerTestVerdict | undefined,
            checkExisting: parseBool(opts.checkExisting),
          });
          printSuccess(out, `Saved checker test #${testIndex}.`, { ok: true, problemId, testIndex });
        });
      }
    );

  checker
    .command('delete-test <problemId> <testIndex>')
    .description('Delete a checker test (problem.deleteCheckerTest)')
    .action(async (problemIdStr: string, testIndexStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const testIndex = parseIntStrict(testIndexStr, 'testIndex');
        await ctx.getClient().problemDeleteCheckerTest({ problemId, testIndex });
        printSuccess(out, `Deleted checker test #${testIndex}.`, { ok: true, problemId, testIndex });
      });
    });

  // -------------------------------------------------------------------------
  // pyp validator
  // -------------------------------------------------------------------------
  const validator = program.command('validator').description(t0('cli.cmdValidator'));

  validator
    .command('get <problemId>')
    .description('Get currently configured validator (problem.validator)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const value = await ctx.getClient().problemValidator({ problemId });
        if (out.json) printJson(out, { problemId, validator: value });
        else out.stdout(value || '(none)');
      });
    });

  validator
    .command('set <problemId> <validator>')
    .description('Set problem validator source file (problem.setValidator)')
    .action(async (problemIdStr: string, validatorName: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        await ctx.getClient().problemSetValidator({ problemId, validator: validatorName });
        printSuccess(out, `Set validator for problem #${problemId} to "${validatorName}".`, {
          ok: true,
          problemId,
          validator: validatorName,
        });
      });
    });

  validator
    .command('extra <problemId>')
    .description('List extra validators (problem.extraValidators)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const list = await ctx.getClient().problemExtraValidators({ problemId });
        if (out.json) printJson(out, list);
        else out.stdout(list.length > 0 ? list.join('\n') : '(none)');
      });
    });

  validator
    .command('tests <problemId>')
    .description('List validator tests (problem.validatorTests)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const tests = await ctx.getClient().problemValidatorTests({ problemId });
        if (out.json) {
          printJson(out, tests);
          return;
        }
        if (tests.length === 0) {
          printWarn(out, 'No validator tests found.');
          return;
        }
        out.stdout(
          formatTable(
            ['Index', 'Expected', 'Run Verdict', 'Testset', 'Group'],
            tests.map((vt) => [
              vt.index,
              vt.expectedVerdict,
              vt.runVerdict ?? '',
              vt.testset ?? '',
              vt.group ?? '',
            ])
          )
        );
      });
    });

  validator
    .command('save-test <problemId>')
    .description('Add or edit a validator test (problem.saveValidatorTest)')
    .requiredOption('--index <index>', 'Validator test index (1-based)')
    .option('--verdict <verdict>', 'Expected verdict (VALID|INVALID)')
    .option('--input <text>', 'Validator test input')
    .option('--input-file <path>', 'Read validator test input from file')
    .option('--group <group>', 'Test group name')
    .option('--testset <testset>', 'Testset name')
    .option('--check-existing <bool>', 'Fail if test already exists (true/false)')
    .action(
      async (
        problemIdStr: string,
        opts: {
          index: string;
          verdict?: string;
          input?: string;
          inputFile?: string;
          group?: string;
          testset?: string;
          checkExisting?: string;
        }
      ) => {
        await ctx.runAction(async () => {
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          const testIndex = parseIntStrict(opts.index, 'index');
          await ctx.getClient().problemSaveValidatorTest({
            problemId,
            testIndex,
            testInput: readTextOrFile(opts.input, opts.inputFile),
            testVerdict: opts.verdict?.toUpperCase() as ValidatorTestVerdict | undefined,
            testGroup: opts.group,
            testset: opts.testset,
            checkExisting: parseBool(opts.checkExisting),
          });
          printSuccess(out, `Saved validator test #${testIndex}.`, {
            ok: true,
            problemId,
            testIndex,
          });
        });
      }
    );

  validator
    .command('delete-test <problemId> <testIndex>')
    .description('Delete a validator test (problem.deleteValidatorTest)')
    .action(async (problemIdStr: string, testIndexStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const testIndex = parseIntStrict(testIndexStr, 'testIndex');
        await ctx.getClient().problemDeleteValidatorTest({ problemId, testIndex });
        printSuccess(out, `Deleted validator test #${testIndex}.`, {
          ok: true,
          problemId,
          testIndex,
        });
      });
    });

  // -------------------------------------------------------------------------
  // pyp interactor
  // -------------------------------------------------------------------------
  const interactor = program.command('interactor').description(t0('cli.cmdInteractor'));

  interactor
    .command('get <problemId>')
    .description('Get currently configured interactor (problem.interactor)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const value = await ctx.getClient().problemInteractor({ problemId });
        if (out.json) printJson(out, { problemId, interactor: value });
        else out.stdout(value || '(none)');
      });
    });

  interactor
    .command('set <problemId> <interactor>')
    .description('Set problem interactor source file (problem.setInteractor)')
    .action(async (problemIdStr: string, interactorName: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        await ctx.getClient().problemSetInteractor({ problemId, interactor: interactorName });
        printSuccess(out, `Set interactor for problem #${problemId} to "${interactorName}".`, {
          ok: true,
          problemId,
          interactor: interactorName,
        });
      });
    });
}
