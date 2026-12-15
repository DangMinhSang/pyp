import { describe, expect, it } from 'vitest';
import {
  getPolygonApiMethod,
  getPolygonApiMethodsByCategory,
  POLYGON_API_CATALOG,
  POLYGON_API_CATEGORIES,
  POLYGON_API_METHOD_MAP,
  SOLUTION_TAGS,
  STANDARD_CHECKERS,
} from '../src/catalog.js';
import { PolygonClient } from '../src/client.js';

function polygonMethodToClientKey(method: string): string {
  const [prefix, rest] = method.split('.');
  return `${prefix}${rest[0].toUpperCase()}${rest.slice(1)}`;
}

describe('POLYGON_API_CATALOG completeness', () => {
  it('contains all 80 official Codeforces Polygon API methods with unique names', () => {
    expect(POLYGON_API_CATALOG.length).toBe(80);
    expect(POLYGON_API_METHOD_MAP.size).toBe(80);

    const requiredOfficialMethods = [
      'problems.list',
      'problem.create',
      'contest.problems',
      'problem.accesses',
      'problem.setAccess',
      'problem.info',
      'problem.updateInfo',
      'problem.note',
      'problem.saveNote',
      'problem.viewTags',
      'problem.saveTags',
      'problem.viewGeneralDescription',
      'problem.saveGeneralDescription',
      'problem.viewGeneralTutorial',
      'problem.saveGeneralTutorial',
      'problem.updateWorkingCopy',
      'problem.discardWorkingCopy',
      'problem.commitChanges',
      'problem.statements',
      'problem.renderStatements',
      'problem.saveStatement',
      'problem.deleteStatement',
      'problem.statementResources',
      'problem.viewStatementResource',
      'problem.saveStatementResource',
      'problem.deleteStatementResource',
      'problem.checker',
      'problem.setChecker',
      'problem.validator',
      'problem.setValidator',
      'problem.extraValidators',
      'problem.interactor',
      'problem.setInteractor',
      'problem.validatorTests',
      'problem.saveValidatorTest',
      'problem.deleteValidatorTest',
      'problem.checkerTests',
      'problem.saveCheckerTest',
      'problem.deleteCheckerTest',
      'problem.files',
      'problem.viewFile',
      'problem.saveFile',
      'problem.deleteFile',
      'problem.solutions',
      'problem.viewSolution',
      'problem.saveSolution',
      'problem.editSolutionExtraTags',
      'problem.deleteSolution',
      'problem.script',
      'problem.saveScript',
      'problem.clearScript',
      'problem.tests',
      'problem.previewTests',
      'problem.testInput',
      'problem.testAnswer',
      'problem.saveTest',
      'problem.deleteTest',
      'problem.setTestGroup',
      'problem.enableGroups',
      'problem.enablePoints',
      'problem.enableTreatPointsFromCheckerAsPercent',
      'problem.viewTestGroup',
      'problem.saveTestGroup',
      'problem.materials',
      'problem.setMaterial',
      'problem.packages',
      'problem.package',
      'problem.buildPackage',
      'problem.invocations',
      'problem.invocation',
      'problem.cautions',
      'problem.issues',
      'problem.addIssue',
      'problem.updateIssue',
      'problem.stresses',
      'problem.saveStress',
      'problem.deleteStress',
      'problem.runStresses',
      'problem.cancelStresses',
      'problem.addStressCountertest',
    ];

    for (const method of requiredOfficialMethods) {
      expect(getPolygonApiMethod(method), `Missing catalog method: ${method}`).toBeDefined();
    }
  });

  it('exposes a matching strongly-typed method on PolygonClient for every single catalog entry', () => {
    const proto = PolygonClient.prototype as unknown as Record<string, unknown>;
    for (const spec of POLYGON_API_CATALOG) {
      const clientMethod = polygonMethodToClientKey(spec.name);
      expect(
        typeof proto[clientMethod],
        `Missing PolygonClient.${clientMethod} for ${spec.name}`,
      ).toBe('function');
    }
  });

  it('categorizes methods cleanly and marks binary/text endpoints accurately', () => {
    let total = 0;
    for (const category of POLYGON_API_CATEGORIES) {
      const list = getPolygonApiMethodsByCategory(category);
      expect(list.length).toBeGreaterThan(0);
      total += list.length;
    }
    expect(total).toBe(POLYGON_API_CATALOG.length);

    expect(getPolygonApiMethod('problem.package')?.responseType).toBe('binary');
    expect(getPolygonApiMethod('problem.viewStatementResource')?.responseType).toBe('binary');
    expect(getPolygonApiMethod('problem.viewFile')?.responseType).toBe('text');
    expect(getPolygonApiMethod('problem.viewSolution')?.responseType).toBe('text');
    expect(getPolygonApiMethod('problem.script')?.responseType).toBe('text');
    expect(getPolygonApiMethod('problem.testInput')?.responseType).toBe('text');
    expect(getPolygonApiMethod('problem.testAnswer')?.responseType).toBe('text');
    expect(getPolygonApiMethod('problems.list')?.responseType).toBe('json');

    expect(STANDARD_CHECKERS.some((c) => c.name === 'std::ncmp.cpp')).toBe(true);
    expect(SOLUTION_TAGS.map((t) => t.code)).toContain('MA');
    expect(SOLUTION_TAGS.map((t) => t.code)).toContain('TM');
    expect(SOLUTION_TAGS.map((t) => t.code)).toContain('NR');
  });
});
