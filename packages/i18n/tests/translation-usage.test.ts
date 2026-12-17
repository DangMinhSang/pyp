import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { SUPPORTED_UI_LOCALES, translations } from '../src/index.js';

function isTranslatorCall(callee: ts.Expression): boolean {
  if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'raw') {
    callee = callee.expression;
  }
  return ts.isIdentifier(callee) && callee.text === 't';
}

function* literalKeys(argument: ts.Expression): IterableIterator<ts.StringLiteralLike> {
  if (ts.isStringLiteralLike(argument)) {
    yield argument;
  } else if (ts.isParenthesizedExpression(argument)) {
    yield* literalKeys(argument.expression);
  } else if (ts.isConditionalExpression(argument)) {
    yield* literalKeys(argument.whenTrue);
    yield* literalKeys(argument.whenFalse);
  } else if (ts.isBinaryExpression(argument) && argument.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
    yield* literalKeys(argument.right);
  }
}

function findTranslationKeys(path: string, text: string) {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest);
  const usages: { key: string; line: number }[] = [];
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && isTranslatorCall(node.expression) && node.arguments[0]) {
      for (const literal of literalKeys(node.arguments[0])) {
        const { line } = source.getLineAndCharacterOfPosition(literal.getStart(source));
        usages.push({ key: literal.text, line: line + 1 });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return usages;
}

describe('web and CLI translation keys', () => {
  it('finds literal calls and conditional choices, ignoring dynamic keys and non-calls', () => {
    const source = [
      '// t("ignored.comment")',
      'const text = "t.raw(\'ignored.string\')";',
      '<p>{t(',
      "  'common.confirm', { fallback: 'ignored.parameter' },",
      ')}</p>;',
      't.raw(`common.cancel`);',
      "t.raw(pending && (revoke ? 'sharing.confirmRevoke' : 'sharing.confirmChange'));",
      't.raw(`sharing.permission.${permission}`);',
      't.raw(key);',
      'other.t("ignored.method");',
    ].join('\n');
    expect(findTranslationKeys('fixture.tsx', source)).toEqual([
      { key: 'common.confirm', line: 4 },
      { key: 'common.cancel', line: 6 },
      { key: 'sharing.confirmRevoke', line: 7 },
      { key: 'sharing.confirmChange', line: 7 },
    ]);
  });

  it.each(['web', 'cli'])('finds every literal key used by %s in all locales', (name) => {
    const packagesDir = fileURLToPath(new URL('../../', import.meta.url));
    const sourceDir = fileURLToPath(new URL(`../../${name}/src/`, import.meta.url));
    const paths = ts.sys.readDirectory(sourceDir, ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs']).sort();
    const missing: string[] = [];
    let usageCount = 0;
    for (const path of paths) {
      const source = ts.sys.readFile(path);
      if (source === undefined) throw new Error(`Unable to read ${path}`);
      for (const { key, line } of findTranslationKeys(path, source)) {
        usageCount += 1;
        const missingLocales = SUPPORTED_UI_LOCALES.filter((locale) => !Object.hasOwn(translations[locale], key));
        if (missingLocales.length) {
          missing.push(`${relative(packagesDir, path)}:${line}: ${key} (${missingLocales.join(', ')})`);
        }
      }
    }
    expect(usageCount).toBeGreaterThan(0);
    expect(missing, missing.join('\n')).toEqual([]);
  });
});
