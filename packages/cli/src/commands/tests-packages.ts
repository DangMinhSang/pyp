import type { Command } from 'commander';
import chalk from 'chalk';
import {
  POLYGON_API_CATALOG,
  getPolygonApiMethod,
  type FeedbackPolicy,
  type IssueType,
  type IssueUpdateStatus,
  type MaterialPublishStrategy,
  type PackageType,
  type PointsPolicy,
  type PolygonResponseType,
} from '@pyp/core';
import type { CliContext } from '../context.js';
import { printJson, printSuccess, printWarn } from '../output.js';
import {
  formatTable,
  parseBool,
  parseIntStrict,
  parseKeyValuePairs,
  parseNumberStrict,
  readTextOrFile,
  writeOutputFile,
} from '../utils.js';

export function registerTestsPackagesAndApiCommands(program: Command, ctx: CliContext): void {
  const t0 = ctx.getTranslator();

  // -------------------------------------------------------------------------
  // pyp script
  // -------------------------------------------------------------------------
  const script = program.command('script').description('View, save, or clear test generator script');

  script
    .command('get <problemId>')
    .description('Get generator script (problem.script)')
    .option('--testset <testset>', 'Testset name', 'tests')
    .option('-o, --out <path>', 'Write script to file')
    .action(async (problemIdStr: string, opts: { testset: string; out?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const content = await ctx.getClient().problemScript({ problemId, testset: opts.testset });
        if (opts.out) {
          const saved = writeOutputFile(opts.out, content);
          printSuccess(out, `Saved script to ${saved}`, { ok: true, path: saved });
          return;
        }
        if (out.json) printJson(out, { problemId, testset: opts.testset, script: content });
        else out.stdout(content);
      });
    });

  script
    .command('save <problemId>')
    .description('Save generator script (problem.saveScript)')
    .option('--testset <testset>', 'Testset name', 'tests')
    .option('--source <text>', 'Inline script text')
    .option('--file <path>', 'Read script from file')
    .action(
      async (problemIdStr: string, opts: { testset: string; source?: string; file?: string }) => {
        await ctx.runAction(async () => {
          const t = ctx.getTranslator();
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          const source = readTextOrFile(opts.source, opts.file) ?? '';
          await ctx.getClient().problemSaveScript({ problemId, testset: opts.testset, source });
          printSuccess(out, t('tests.scriptSaved'), { ok: true, problemId, testset: opts.testset });
        });
      }
    );

  script
    .command('clear <problemId>')
    .description('Clear generator script for a testset (problem.clearScript)')
    .option('--testset <testset>', 'Testset name', 'tests')
    .action(async (problemIdStr: string, opts: { testset: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        await ctx.getClient().problemClearScript({ problemId, testset: opts.testset });
        printSuccess(out, `Cleared script for testset "${opts.testset}".`, {
          ok: true,
          problemId,
          testset: opts.testset,
        });
      });
    });

  // -------------------------------------------------------------------------
  // pyp test
  // -------------------------------------------------------------------------
  const test = program.command('test').description(t0('cli.cmdTest'));

  test
    .command('list <problemId>')
    .description('List tests in a testset (problem.tests)')
    .option('--testset <testset>', 'Testset name', 'tests')
    .option('--no-inputs', 'Exclude test inputs from response')
    .action(async (problemIdStr: string, opts: { testset: string; inputs: boolean }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const tests = await ctx.getClient().problemTests({
          problemId,
          testset: opts.testset,
          noInputs: !opts.inputs ? true : undefined,
        });
        if (out.json) {
          printJson(out, tests);
          return;
        }
        if (tests.length === 0) {
          printWarn(out, `No tests in testset "${opts.testset}".`);
          return;
        }
        out.stdout(
          formatTable(
            ['#', 'Manual', 'Sample', 'Group', 'Points', 'Description / Script'],
            tests.map((item) => [
              item.index,
              item.manual ? 'yes' : 'no',
              item.useInStatements ? 'yes' : 'no',
              item.group ?? '',
              item.points ?? '',
              item.description || item.scriptLine || '',
            ])
          )
        );
      });
    });

  test
    .command('preview <problemId>')
    .description('Preview generated tests & answers (problem.previewTests)')
    .option('--testset <testset>', 'Testset name', 'tests')
    .action(async (problemIdStr: string, opts: { testset: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const previews = await ctx.getClient().problemPreviewTests({
          problemId,
          testset: opts.testset,
        });
        if (out.json) {
          printJson(out, previews);
          return;
        }
        out.stdout(
          formatTable(
            ['#', 'Sample', 'Changed', 'Description', 'SHA1'],
            previews.map((p) => [
              p.testIndex,
              p.useInStatements ? 'yes' : 'no',
              p.changeAfterLastGenerate ? chalk.yellow('yes') : 'no',
              p.description ?? '',
              (p.inputSha1 ?? '').slice(0, 10),
            ])
          )
        );
      });
    });

  test
    .command('save <problemId>')
    .description('Add or edit a test (problem.saveTest)')
    .option('--testset <testset>', 'Testset name', 'tests')
    .requiredOption('--index <index>', 'Test index (1-based)')
    .option('--input <text>', 'Manual test input text')
    .option('--input-file <path>', 'Read manual test input from file')
    .option('--group <group>', 'Test group name')
    .option('--points <points>', 'Test points')
    .option('--description <desc>', 'Test description')
    .option('--use-in-statements <bool>', 'Use test as statement example (true/false)')
    .option('--input-for-statements <text>', 'Custom statement input')
    .option('--output-for-statements <text>', 'Custom statement output')
    .option('--interaction-log <text>', 'Custom statement interaction log')
    .option('--verify-statements <bool>', 'Verify statement input/output (true/false)')
    .option('--check-existing <bool>', 'Fail if test already exists (true/false)')
    .action(
      async (
        problemIdStr: string,
        opts: {
          testset: string;
          index: string;
          input?: string;
          inputFile?: string;
          group?: string;
          points?: string;
          description?: string;
          useInStatements?: string;
          inputForStatements?: string;
          outputForStatements?: string;
          interactionLog?: string;
          verifyStatements?: string;
          checkExisting?: string;
        }
      ) => {
        await ctx.runAction(async () => {
          const t = ctx.getTranslator();
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          const testIndex = parseIntStrict(opts.index, 'index');
          await ctx.getClient().problemSaveTest({
            problemId,
            testset: opts.testset,
            testIndex,
            testInput: readTextOrFile(opts.input, opts.inputFile),
            testGroup: opts.group,
            testPoints: opts.points !== undefined ? parseNumberStrict(opts.points, 'points') : undefined,
            testDescription: opts.description,
            testUseInStatements: parseBool(opts.useInStatements),
            testInputForStatements: opts.inputForStatements,
            testOutputForStatements: opts.outputForStatements,
            testInteractionLogForStatements: opts.interactionLog,
            verifyInputOutputForStatements: parseBool(opts.verifyStatements),
            checkExisting: parseBool(opts.checkExisting),
          });
          printSuccess(out, t('tests.testSaved', { index: testIndex }), {
            ok: true,
            problemId,
            testset: opts.testset,
            testIndex,
          });
        });
      }
    );

  test
    .command('delete <problemId>')
    .description('Delete one or more tests (problem.deleteTest)')
    .option('--testset <testset>', 'Testset name', 'tests')
    .option('--index <index>', 'Single test index')
    .option('--indices <list>', 'Comma-separated test indices')
    .action(
      async (problemIdStr: string, opts: { testset: string; index?: string; indices?: string }) => {
        await ctx.runAction(async () => {
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          await ctx.getClient().problemDeleteTest({
            problemId,
            testset: opts.testset,
            testIndex: opts.index !== undefined ? parseIntStrict(opts.index, 'index') : undefined,
            testIndices: opts.indices,
          });
          printSuccess(out, `Deleted specified test(s) from "${opts.testset}".`, {
            ok: true,
            problemId,
            testset: opts.testset,
          });
        });
      }
    );

  test
    .command('input <problemId> <testIndex>')
    .description('Get generated or manual test input (problem.testInput)')
    .option('--testset <testset>', 'Testset name', 'tests')
    .option('-o, --out <path>', 'Write test input to file')
    .action(async (problemIdStr: string, testIndexStr: string, opts: { testset: string; out?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const testIndex = parseIntStrict(testIndexStr, 'testIndex');
        if (opts.out) {
          const bin = await ctx.getClient().problemTestInputBinary({
            problemId,
            testset: opts.testset,
            testIndex,
          });
          const saved = writeOutputFile(opts.out, bin.data);
          printSuccess(out, `Saved test #${testIndex} input to ${saved}`, { ok: true, path: saved });
          return;
        }
        const content = await ctx.getClient().problemTestInput({
          problemId,
          testset: opts.testset,
          testIndex,
        });
        if (out.json) printJson(out, { problemId, testset: opts.testset, testIndex, input: content });
        else out.stdout(content);
      });
    });

  test
    .command('answer <problemId> <testIndex>')
    .description('Get generated test answer (problem.testAnswer)')
    .option('--testset <testset>', 'Testset name', 'tests')
    .option('-o, --out <path>', 'Write test answer to file')
    .action(async (problemIdStr: string, testIndexStr: string, opts: { testset: string; out?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const testIndex = parseIntStrict(testIndexStr, 'testIndex');
        if (opts.out) {
          const bin = await ctx.getClient().problemTestAnswerBinary({
            problemId,
            testset: opts.testset,
            testIndex,
          });
          const saved = writeOutputFile(opts.out, bin.data);
          printSuccess(out, `Saved test #${testIndex} answer to ${saved}`, { ok: true, path: saved });
          return;
        }
        const content = await ctx.getClient().problemTestAnswer({
          problemId,
          testset: opts.testset,
          testIndex,
        });
        if (out.json) printJson(out, { problemId, testset: opts.testset, testIndex, answer: content });
        else out.stdout(content);
      });
    });

  test
    .command('set-group <problemId>')
    .description('Assign test(s) to a group (problem.setTestGroup)')
    .option('--testset <testset>', 'Testset name', 'tests')
    .requiredOption('--group <group>', 'Target group name')
    .option('--index <index>', 'Single test index')
    .option('--indices <list>', 'Comma-separated test indices')
    .action(
      async (
        problemIdStr: string,
        opts: { testset: string; group: string; index?: string; indices?: string }
      ) => {
        await ctx.runAction(async () => {
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          await ctx.getClient().problemSetTestGroup({
            problemId,
            testset: opts.testset,
            testGroup: opts.group,
            testIndex: opts.index !== undefined ? parseIntStrict(opts.index, 'index') : undefined,
            testIndices: opts.indices,
          });
          printSuccess(out, `Assigned test(s) to group "${opts.group}".`, {
            ok: true,
            problemId,
            testset: opts.testset,
            testGroup: opts.group,
          });
        });
      }
    );

  // -------------------------------------------------------------------------
  // pyp group
  // -------------------------------------------------------------------------
  const group = program.command('group').description('Manage test groups and points scoring');

  group
    .command('enable <problemId>')
    .description('Enable or disable test groups for a testset (problem.enableGroups)')
    .option('--testset <testset>', 'Testset name', 'tests')
    .option('--enabled <bool>', 'Enable groups (true/false)')
    .option('--enable <bool>', 'Alias for --enabled (true/false)')
    .action(
      async (problemIdStr: string, opts: { testset: string; enabled?: string; enable?: string }) => {
        await ctx.runAction(async () => {
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          const enable = parseBool(opts.enabled ?? opts.enable ?? 'true')!;
          await ctx.getClient().problemEnableGroups({ problemId, testset: opts.testset, enable });
          printSuccess(out, `Set groups enabled=${enable} for testset "${opts.testset}".`, {
            ok: true,
            problemId,
            testset: opts.testset,
            enable,
          });
        });
      }
    );

  group
    .command('enable-points <problemId>')
    .description('Enable or disable points scoring (problem.enablePoints)')
    .option('--enabled <bool>', 'Enable points (true/false)')
    .option('--enable <bool>', 'Alias for --enabled (true/false)')
    .action(async (problemIdStr: string, opts: { enabled?: string; enable?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const enable = parseBool(opts.enabled ?? opts.enable ?? 'true')!;
        await ctx.getClient().problemEnablePoints({ problemId, enable });
        printSuccess(out, `Set points enabled=${enable} for problem #${problemId}.`, {
          ok: true,
          problemId,
          enable,
        });
      });
    });

  group
    .command('enable-percent <problemId>')
    .description('Enable/disable treating checker points as percent (problem.enableTreatPointsFromCheckerAsPercent)')
    .option('--enabled <bool>', 'Enable flag (true/false)', 'true')
    .action(async (problemIdStr: string, opts: { enabled: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const enable = parseBool(opts.enabled)!;
        await ctx.getClient().problemEnableTreatPointsFromCheckerAsPercent({ problemId, enable });
        printSuccess(out, `Set treatPointsFromCheckerAsPercent=${enable}.`, {
          ok: true,
          problemId,
          enable,
        });
      });
    });

  group
    .command('view <problemId>')
    .description('View test group(s) configuration (problem.viewTestGroup)')
    .option('--testset <testset>', 'Testset name', 'tests')
    .option('--group <group>', 'Optional specific group name')
    .action(async (problemIdStr: string, opts: { testset: string; group?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const groups = await ctx.getClient().problemViewTestGroup({
          problemId,
          testset: opts.testset,
          group: opts.group,
        });
        if (out.json) {
          printJson(out, groups);
          return;
        }
        if (groups.length === 0) {
          printWarn(out, 'No test groups configured.');
          return;
        }
        out.stdout(
          formatTable(
            ['Group', 'Points Policy', 'Feedback Policy', 'Dependencies'],
            groups.map((g) => [g.name, g.pointsPolicy, g.feedbackPolicy, g.dependencies.join(', ')])
          )
        );
      });
    });

  group
    .command('save <problemId>')
    .description('Create or update a test group (problem.saveTestGroup)')
    .option('--testset <testset>', 'Testset name', 'tests')
    .requiredOption('--group <group>', 'Group name')
    .option('--points-policy <policy>', 'COMPLETE_GROUP | EACH_TEST')
    .option('--feedback-policy <policy>', 'NONE | POINTS | ICPC | COMPLETE')
    .option('--dependencies <list>', 'Comma-separated dependency group names')
    .action(
      async (
        problemIdStr: string,
        opts: {
          testset: string;
          group: string;
          pointsPolicy?: string;
          feedbackPolicy?: string;
          dependencies?: string;
        }
      ) => {
        await ctx.runAction(async () => {
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          await ctx.getClient().problemSaveTestGroup({
            problemId,
            testset: opts.testset,
            group: opts.group,
            pointsPolicy: opts.pointsPolicy?.toUpperCase() as PointsPolicy | undefined,
            feedbackPolicy: opts.feedbackPolicy?.toUpperCase() as FeedbackPolicy | undefined,
            dependencies: opts.dependencies,
          });
          printSuccess(out, `Saved test group "${opts.group}".`, {
            ok: true,
            problemId,
            testset: opts.testset,
            group: opts.group,
          });
        });
      }
    );

  // -------------------------------------------------------------------------
  // pyp package
  // -------------------------------------------------------------------------
  const pkg = program.command('package').description(t0('cli.cmdPackage'));

  pkg
    .command('list <problemId>')
    .description('List built problem packages (problem.packages)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const list = await ctx.getClient().problemPackages({ problemId });
        if (out.json) {
          printJson(out, list);
          return;
        }
        if (list.length === 0) {
          printWarn(out, 'No packages built yet.');
          return;
        }
        out.stdout(
          formatTable(
            ['ID', 'Rev', 'State', 'Type', 'Created', 'Comment'],
            list.map((p) => [
              p.id,
              p.revision,
              p.state,
              p.type,
              new Date(p.creationTimeSeconds * 1000).toISOString(),
              p.comment,
            ])
          )
        );
      });
    });

  pkg
    .command('download <problemId> <packageId>')
    .description('Download a problem package .zip archive (problem.package)')
    .option('--type <type>', 'Package type (standard|linux|windows)')
    .option('-o, --out <path>', 'Output zip file path')
    .action(
      async (problemIdStr: string, packageIdStr: string, opts: { type?: string; out?: string }) => {
        await ctx.runAction(async () => {
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          const packageId = parseIntStrict(packageIdStr, 'packageId');
          const bin = await ctx.getClient().problemPackage({
            problemId,
            packageId,
            type: opts.type as PackageType | undefined,
          });
          const defaultFile = bin.filename || `problem-${problemId}-package-${packageId}.zip`;
          const targetPath = opts.out || defaultFile;
          const savedPath = writeOutputFile(targetPath, bin.data);
          printSuccess(out, `Downloaded package #${packageId} (${bin.data.length} bytes) to ${savedPath}`, {
            ok: true,
            problemId,
            packageId,
            size: bin.data.length,
            path: savedPath,
          });
        });
      }
    );

  pkg
    .command('build <problemId>')
    .description('Trigger a standard or full package build (problem.buildPackage)')
    .option('--full <bool>', 'Build full package (true/false)', 'false')
    .option('--verify <bool>', 'Verify package by running solutions (true/false)', 'false')
    .action(async (problemIdStr: string, opts: { full: string; verify: string }) => {
      await ctx.runAction(async () => {
        const t = ctx.getTranslator();
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const full = parseBool(opts.full) ?? false;
        const verify = parseBool(opts.verify) ?? false;
        await ctx.getClient().problemBuildPackage({ problemId, full, verify });
        printSuccess(out, t('packages.buildStarted'), { ok: true, problemId, full, verify });
      });
    });

  // -------------------------------------------------------------------------
  // Extended official Polygon groups: material, invocation, cautions, issue, stress
  // -------------------------------------------------------------------------
  const material = program.command('material').description('Manage problem materials');
  material
    .command('list <problemId>')
    .description('List problem materials (problem.materials)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const list = await ctx.getClient().problemMaterials({ problemId });
        printJson(out, list);
      });
    });
  material
    .command('set <problemId> <name>')
    .description('Create, update, or remove a problem material (problem.setMaterial)')
    .option('--original-name <name>', 'Original material name when renaming')
    .option('--publish-strategy <strategy>', 'NONE | WITH_TUTORIAL | WITH_STATEMENT')
    .option('--items <json>', 'JSON array of MaterialItem objects')
    .option('--remove <bool>', 'Remove material (true/false)')
    .action(
      async (
        problemIdStr: string,
        name: string,
        opts: { originalName?: string; publishStrategy?: string; items?: string; remove?: string }
      ) => {
        await ctx.runAction(async () => {
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          await ctx.getClient().problemSetMaterial({
            problemId,
            name,
            originalName: opts.originalName,
            publishStrategy: opts.publishStrategy?.toUpperCase() as MaterialPublishStrategy | undefined,
            items: opts.items,
            remove: parseBool(opts.remove),
          });
          printSuccess(out, `Updated material "${name}".`, { ok: true, problemId, name });
        });
      }
    );

  const invocation = program.command('invocation').description('Inspect problem invocations & cautions');
  invocation
    .command('list <problemId>')
    .description('List invocations (problem.invocations)')
    .option('--package-id <id>', 'Filter by package ID')
    .action(async (problemIdStr: string, opts: { packageId?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const list = await ctx.getClient().problemInvocations({
          problemId,
          packageId: opts.packageId ? parseIntStrict(opts.packageId, 'packageId') : undefined,
        });
        if (out.json) {
          printJson(out, list);
          return;
        }
        out.stdout(
          formatTable(
            ['ID', 'Status', 'Testset', 'Violate Tag', 'Description'],
            list.map((inv) => [inv.id, inv.status, inv.testset, inv.violateTag, inv.description])
          )
        );
      });
    });
  invocation
    .command('get <problemId> <invocationId>')
    .description('Get invocation details (problem.invocation)')
    .action(async (problemIdStr: string, invocationIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const invocationId = parseIntStrict(invocationIdStr, 'invocationId');
        const details = await ctx.getClient().problemInvocation({ problemId, invocationId });
        printJson(out, details);
      });
    });
  invocation
    .command('cautions <problemId>')
    .description('View problem cautions & warnings (problem.cautions)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const cautions = await ctx.getClient().problemCautions({ problemId });
        printJson(out, cautions);
      });
    });

  const issue = program.command('issue').description('Manage problem issues');
  issue
    .command('list <problemId>')
    .description('List problem issues (problem.issues)')
    .action(async (problemIdStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const issues = await ctx.getClient().problemIssues({ problemId });
        if (out.json) {
          printJson(out, issues);
          return;
        }
        out.stdout(
          formatTable(
            ['ID', 'Type', 'Status', 'Author', 'Assignee'],
            issues.map((i) => [i.id, i.type, i.status, i.author, i.assignee ?? ''])
          )
        );
      });
    });
  issue
    .command('add <problemId>')
    .description('Create a problem issue (problem.addIssue)')
    .requiredOption('--type <type>', 'DISCUSSION | ENHANCEMENT | BUG')
    .requiredOption('--content <text>', 'Issue content')
    .option('--assignee <login>', 'Assignee login')
    .action(async (problemIdStr: string, opts: { type: string; content: string; assignee?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const created = await ctx.getClient().problemAddIssue({
          problemId,
          type: opts.type.toUpperCase() as IssueType,
          content: opts.content,
          assignee: opts.assignee,
        });
        printSuccess(out, `Created issue #${created.id}.`, created);
      });
    });
  issue
    .command('update <problemId> <issueId>')
    .description('Update or comment on an issue (problem.updateIssue)')
    .option('--comment <text>', 'Comment text')
    .option('--status <status>', 'CLOSED | REOPENED')
    .option('--type <type>', 'DISCUSSION | ENHANCEMENT | BUG')
    .option('--assignee <login>', 'Assignee login')
    .action(
      async (
        problemIdStr: string,
        issueIdStr: string,
        opts: { comment?: string; status?: string; type?: string; assignee?: string }
      ) => {
        await ctx.runAction(async () => {
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          const issueId = parseIntStrict(issueIdStr, 'issueId');
          const updated = await ctx.getClient().problemUpdateIssue({
            problemId,
            issueId,
            comment: opts.comment,
            status: opts.status?.toUpperCase() as IssueUpdateStatus | undefined,
            type: opts.type?.toUpperCase() as IssueType | undefined,
            assignee: opts.assignee,
          });
          printSuccess(out, `Updated issue #${updated.id}.`, updated);
        });
      }
    );

  const stress = program.command('stress').description('Manage problem stress tests');
  stress
    .command('list <problemId>')
    .description('List stresses (problem.stresses)')
    .option('--index <index>', 'Optional single stress index')
    .action(async (problemIdStr: string, opts: { index?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const list = await ctx.getClient().problemStresses({
          problemId,
          stressIndex: opts.index ? parseIntStrict(opts.index, 'index') : undefined,
        });
        printJson(out, list);
      });
    });
  stress
    .command('save <problemId>')
    .description('Create or edit a stress test (problem.saveStress)')
    .option('--index <index>', 'Stress index (omit to create new)')
    .option('--script-pattern <pattern>', 'Generator command pattern')
    .option('--solutions <list>', 'Comma-separated solution names')
    .option('--time-limit <ms>', 'Per-test time limit (ms)')
    .option('--memory-limit <mb>', 'Per-test memory limit (MB)')
    .option('--total-time-limit <s>', 'Total stress time limit (seconds)')
    .option('--testset <testset>', 'Testset name')
    .option('--group <group>', 'Group name')
    .option('--ignore-validators <bool>', 'Ignore validators (true/false)')
    .option('--description <desc>', 'Stress description')
    .action(
      async (
        problemIdStr: string,
        opts: {
          index?: string;
          scriptPattern?: string;
          solutions?: string;
          timeLimit?: string;
          memoryLimit?: string;
          totalTimeLimit?: string;
          testset?: string;
          group?: string;
          ignoreValidators?: string;
          description?: string;
        }
      ) => {
        await ctx.runAction(async () => {
          const out = ctx.getOutput();
          const problemId = parseIntStrict(problemIdStr, 'problemId');
          const saved = await ctx.getClient().problemSaveStress({
            problemId,
            stressIndex: opts.index ? parseIntStrict(opts.index, 'index') : undefined,
            scriptPattern: opts.scriptPattern,
            solutionNames: opts.solutions,
            timeLimit: opts.timeLimit ? parseIntStrict(opts.timeLimit, 'timeLimit') : undefined,
            memoryLimit: opts.memoryLimit ? parseIntStrict(opts.memoryLimit, 'memoryLimit') : undefined,
            totalTimeLimit: opts.totalTimeLimit
              ? parseIntStrict(opts.totalTimeLimit, 'totalTimeLimit')
              : undefined,
            testset: opts.testset,
            group: opts.group,
            ignoreValidators: parseBool(opts.ignoreValidators),
            description: opts.description,
          });
          printSuccess(out, `Saved stress #${saved.index}.`, saved);
        });
      }
    );
  stress
    .command('delete <problemId> <stressIndex>')
    .description('Delete a stress test (problem.deleteStress)')
    .action(async (problemIdStr: string, stressIndexStr: string) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const stressIndex = parseIntStrict(stressIndexStr, 'stressIndex');
        await ctx.getClient().problemDeleteStress({ problemId, stressIndex });
        printSuccess(out, `Deleted stress #${stressIndex}.`, { ok: true, problemId, stressIndex });
      });
    });
  stress
    .command('run <problemId>')
    .description('Start stress tests (problem.runStresses)')
    .option('--indices <list>', 'Comma-separated stress indices')
    .action(async (problemIdStr: string, opts: { indices?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        await ctx.getClient().problemRunStresses({ problemId, stressIndices: opts.indices });
        printSuccess(out, `Started stresses for problem #${problemId}.`, { ok: true, problemId });
      });
    });
  stress
    .command('cancel <problemId>')
    .description('Cancel running stress tests (problem.cancelStresses)')
    .option('--indices <list>', 'Comma-separated stress indices')
    .action(async (problemIdStr: string, opts: { indices?: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        await ctx.getClient().problemCancelStresses({ problemId, stressIndices: opts.indices });
        printSuccess(out, `Canceled stresses for problem #${problemId}.`, { ok: true, problemId });
      });
    });
  stress
    .command('add-countertest <problemId> <stressIndex>')
    .description('Add found stress countertest to a testset (problem.addStressCountertest)')
    .option('--testset <testset>', 'Target testset', 'tests')
    .action(async (problemIdStr: string, stressIndexStr: string, opts: { testset: string }) => {
      await ctx.runAction(async () => {
        const out = ctx.getOutput();
        const problemId = parseIntStrict(problemIdStr, 'problemId');
        const stressIndex = parseIntStrict(stressIndexStr, 'stressIndex');
        const created = await ctx.getClient().problemAddStressCountertest({
          problemId,
          stressIndex,
          testset: opts.testset,
        });
        printSuccess(out, `Added countertest as test #${created.index}.`, created);
      });
    });

  // -------------------------------------------------------------------------
  // pyp api (100% direct Polygon API catalog & raw caller)
  // -------------------------------------------------------------------------
  const api = program.command('api').description(t0('cli.cmdApi'));

  api
    .command('methods')
    .description('List all official Polygon API methods supported by PYP')
    .option('-c, --category <category>', 'Filter by category (e.g. statements, tests, judge)')
    .option('-s, --search <query>', 'Search by method name or description')
    .action(async (opts: { category?: string; search?: string }) => {
      await ctx.runAction(() => {
        const out = ctx.getOutput();
        let list = [...POLYGON_API_CATALOG];
        if (opts.category) {
          const cat = opts.category.trim().toLowerCase();
          list = list.filter((m) => m.category.toLowerCase() === cat);
        }
        if (opts.search) {
          const q = opts.search.trim().toLowerCase();
          list = list.filter(
            (m) =>
              m.name.toLowerCase().includes(q) ||
              m.description.toLowerCase().includes(q) ||
              m.category.toLowerCase().includes(q)
          );
        }

        if (out.json) {
          printJson(out, list);
          return;
        }
        out.stdout(
          formatTable(
            ['Method', 'Category', 'Access', 'Response', 'Description'],
            list.map((m) => [m.name, m.category, m.accessLevel, m.responseType, m.description])
          )
        );
        out.stdout(chalk.dim(`\nTotal: ${list.length} methods`));
      });
    });

  api
    .command('call <method> [pairs...]')
    .description('Call ANY Polygon API method directly with key=value or key=@file arguments')
    .option('-o, --out <path>', 'Write text or binary response directly to file')
    .option('--response-type <type>', 'Override response type (auto|json|text|binary)', 'auto')
    .option('--multipart', 'Force multipart/form-data encoding', false)
    .action(
      async (
        method: string,
        pairs: string[],
        opts: { out?: string; responseType: string; multipart: boolean }
      ) => {
        await ctx.runAction(async () => {
          const out = ctx.getOutput();
          const params = parseKeyValuePairs(pairs);
          const client = ctx.getClient();

          const spec = getPolygonApiMethod(method);
          const responseType =
            opts.responseType === 'auto'
              ? (spec?.responseType ?? 'auto')
              : (opts.responseType as PolygonResponseType);

          const raw = await client.callRaw(method, params, {
            responseType,
            transport: opts.multipart ? 'multipart' : 'auto',
          });

          if (opts.out) {
            const payload =
              raw.responseType === 'binary'
                ? (raw.data ?? Buffer.alloc(0))
                : raw.responseType === 'text'
                  ? (raw.text ?? '')
                  : JSON.stringify(raw.result, null, 2);
            const savedPath = writeOutputFile(opts.out, payload);
            printSuccess(out, `Saved "${method}" output to ${savedPath}`, {
              ok: true,
              method,
              path: savedPath,
            });
            return;
          }

          if (raw.responseType === 'binary') {
            const buf = raw.data ?? Buffer.alloc(0);
            if (out.json) {
              printJson(out, {
                status: 'OK',
                method,
                contentType: raw.contentType,
                size: buf.length,
                filename: raw.filename,
                resultBase64: buf.toString('base64'),
              });
            } else {
              out.stdout(
                `Binary response (${buf.length} bytes, ${raw.contentType}). Use --out <path> to save to disk.`
              );
            }
            return;
          }

          if (raw.responseType === 'text') {
            if (out.json) {
              printJson(out, { status: 'OK', method, result: raw.text ?? '' });
            } else {
              out.stdout(raw.text ?? '');
            }
            return;
          }

          printJson(out, raw.result ?? { status: 'OK' });
        });
      }
    );
}
