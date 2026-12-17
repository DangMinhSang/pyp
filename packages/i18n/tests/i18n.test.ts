import { describe, expect, it } from 'vitest';
import {
  POLYGON_LANGUAGE_MAP,
  POLYGON_STATEMENT_LANGUAGES,
  SUPPORTED_UI_LOCALES,
  UI_LOCALE_LIST,
  UI_LOCALE_META,
  createTranslator,
  detectLocale,
  en,
  getPolygonLanguage,
  getStatementPreviewLabels,
  getStatementStarterTemplate,
  interpolate,
  isUiLocale,
  ja,
  normalizeUiLocale,
  parseUiLocale,
  resolvePolygonLang,
  ru,
  t,
  translate,
  translations,
  vi,
  zh,
  type TranslationKey,
  type UiLocale,
} from '../src/index.js';

function extractPlaceholders(text: string): string[] {
  const matches = text.match(/\{([a-zA-Z0-9_]+)\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

describe('@pyp/i18n — UI & CLI locales', () => {
  const enKeys = Object.keys(en).sort() as TranslationKey[];

  it('exposes all 5 supported UI locales with metadata', () => {
    expect(SUPPORTED_UI_LOCALES).toEqual(['vi', 'en', 'zh', 'ja', 'ru']);
    expect(UI_LOCALE_LIST).toHaveLength(5);
    for (const locale of SUPPORTED_UI_LOCALES) {
      expect(UI_LOCALE_META[locale].code).toBe(locale);
      expect(UI_LOCALE_META[locale].nativeName.trim().length).toBeGreaterThan(0);
      expect(getPolygonLanguage(UI_LOCALE_META[locale].polygonLang)).toBeDefined();
    }
  });

  it('maintains 100% key parity and non-empty values across vi, en, zh, ja, ru', () => {
    const dicts: Record<UiLocale, Record<string, string>> = {
      en,
      vi,
      zh,
      ja,
      ru,
    };

    for (const locale of SUPPORTED_UI_LOCALES) {
      const dict = dicts[locale];
      const keys = Object.keys(dict).sort();
      expect(keys, `Key mismatch in locale "${locale}"`).toEqual(enKeys);

      for (const key of enKeys) {
        const value = dict[key];
        expect(typeof value, `Expected string for ${locale}.${key}`).toBe('string');
        expect(
          value.trim().length,
          `Empty translation for ${locale}.${key}`,
        ).toBeGreaterThan(0);
      }
    }
  });

  it('preserves identical {placeholder} tokens across all 5 locales for every key', () => {
    for (const key of enKeys) {
      const expectedPlaceholders = extractPlaceholders(en[key]);
      for (const locale of SUPPORTED_UI_LOCALES) {
        const actualPlaceholders = extractPlaceholders(translations[locale][key]);
        expect(
          actualPlaceholders,
          `Placeholder mismatch for ${locale}["${key}"]`,
        ).toEqual(expectedPlaceholders);
      }
    }
  });

  it('covers all required key namespaces', () => {
    const requiredPrefixes = [
      'app.',
      'nav.',
      'common.',
      'auth.',
      'problems.',
      'info.',
      'statements.',
      'files.',
      'solutions.',
      'tests.',
      'packages.',
      'vcs.',
      'workspace.',
      'sharing.',
      'api.',
      'cli.',
      'desktop.',
      'updater.',
    ];
    for (const prefix of requiredPrefixes) {
      const matching = enKeys.filter((k) => k.startsWith(prefix));
      expect(matching.length, `Missing keys for namespace "${prefix}"`).toBeGreaterThan(0);
    }

    const solutionTags = ['MA', 'OK', 'RJ', 'TL', 'TO', 'WA', 'PE', 'ML', 'RE', 'TM', 'NR'] as const;
    for (const tag of solutionTags) {
      for (const locale of SUPPORTED_UI_LOCALES) {
        expect(translate(locale, `solutions.tags.${tag}`)).toContain(tag);
      }
    }
  });

  it('resolves dynamic sharing labels and preserves Polygon permission names', () => {
    for (const locale of SUPPORTED_UI_LOCALES) {
      const t = createTranslator(locale);
      for (const reason of ['invalidContext', 'invalidLogin', 'invalidPermission', 'groupReadOnly', 'ownerReadOnly', 'unchanged']) {
        const key = `sharing.${reason}`;
        expect(t.raw(key), `${locale}.${key}`).not.toBe(key);
      }
      expect(t.raw('sharing.permission.NONE')).not.toBe('sharing.permission.NONE');
      expect(t.raw('sharing.permission.READ')).toContain('READ');
      expect(t.raw('sharing.permission.WRITE')).toContain('READ / WRITE');
      expect(t.raw('sharing.permission.OWNER')).toContain('OWNER');
    }
  });

  it('resolves workspace publishing and statement editor labels through t.raw', () => {
    const keys: TranslationKey[] = [
      'workspace.checkerPreset', 'workspace.includeLibraries', 'workspace.librariesHint',
      'workspace.publish', 'workspace.createRemote', 'workspace.createRemoteHint',
      'statements.unsavedChanges', 'statements.savedDraft', 'statements.compiling', 'statements.allSections',
      'statements.insertMath', 'statements.insertBold', 'statements.insertCode', 'statements.insertList',
      'statements.insertLink', 'statements.sectionNavigation', 'statements.tools', 'statements.source',
      'statements.language', 'statements.emptyTitle',
    ];
    for (const locale of SUPPORTED_UI_LOCALES) {
      const t = createTranslator(locale);
      for (const key of keys) {
        expect(t.raw(key), `${locale}.${key}`).not.toBe(key);
      }
    }
  });

  it('interpolates sharing and workspace messages without changing technical details', () => {
    const error = 'Polygon API error: [403] $& {login}\nmethod=problem.setAccess';
    const messages = [
      ['sharing.permissionFor', { login: 'alice' }],
      ['sharing.confirmChange', { login: 'alice', permission: 'READ / WRITE' }],
      ['sharing.confirmRevoke', { login: 'alice' }],
      ['sharing.error', { error }],
      ['workspace.createRemoteConfirm', { name: 'Range Sum', profile: 'contest-profile' }],
      ['workspace.publishSuccess', { problemId: 9142 }],
      ['statements.resourceUploaded', { count: 3 }],
      ['cli.errApiFailed', { message: error }],
    ] as const;
    for (const locale of SUPPORTED_UI_LOCALES) {
      const t = createTranslator(locale);
      for (const [key, params] of messages) {
        const placeholders = Object.keys(params).map((param) => `{${param}}`).sort();
        expect(extractPlaceholders(t.raw(key)), `${locale}.${key}`).toEqual(placeholders);
        const rendered = t.raw(key, params);
        for (const value of Object.values(params)) {
          expect(rendered, `${locale}.${key}`).toContain(String(value));
        }
      }
    }
  });

  it('keeps empty and multiline title errors distinct', () => {
    expect(en['statements.emptyTitle']).toContain('cannot be empty');
    expect(en['statements.multilineError']).toContain('single line');
    for (const locale of SUPPORTED_UI_LOCALES) {
      const t = createTranslator(locale);
      expect(t.raw('statements.emptyTitle')).not.toBe(t.raw('statements.multilineError'));
    }
  });

  it('interpolates placeholders accurately including zero and repeated tokens', () => {
    expect(interpolate('Hello {name}!', { name: 'PYP' })).toBe('Hello PYP!');
    expect(interpolate('{x} + {x} = {y}', { x: 0, y: 0 })).toBe('0 + 0 = 0');
    expect(interpolate('Keep {missing} intact', { other: 1 })).toBe(
      'Keep {missing} intact',
    );

    expect(t('en', 'auth.connectionOk', { count: 0 })).toContain('0');
    expect(t('vi', 'workspace.pushComplete', { succeeded: 4, total: 5 })).toBe(
      'Hoàn tất đẩy bài (4/5 bước thành công).',
    );
    expect(t('zh', 'workspace.pushComplete', { succeeded: 3, total: 3 })).toBe(
      '推送完成（3/3 步成功）。',
    );
    expect(t('ja', 'auth.connectionOk', { count: 7 })).toContain('7');
    expect(t('ru', 'tests.testSaved', { index: 12 })).toContain('12');

    // Prefetch & loading keys
    expect(t('en', 'problems.fetchingProblem', { id: 12345, loaded: 10, total: 16 })).toBe(
      'Fetching problem #12345 (10/16)...',
    );
    expect(t('vi', 'problems.fetchingProblem', { id: 12345, loaded: 10, total: 16 })).toBe(
      'Đang tải dữ liệu bài #12345 (10/16)...',
    );
    expect(t('vi', 'problems.prefetchingAll', { done: 4, total: 12 })).toBe(
      'Đang tải trước 4/12...',
    );
    expect(t('vi', 'problems.prefetchDone', { count: 8 })).toBe(
      'Đã tải sẵn 8 bài vào bộ nhớ đệm',
    );
    expect(t('en', 'common.fetching')).toBe('Fetching data...');
    expect(t('vi', 'common.instantCache')).toBe('Hiển thị tức thì từ bộ nhớ đệm');

    // In-app updater keys
    expect(t('en', 'updater.available', { version: '1.1.0' })).toBe(
      'New version v1.1.0 is available!',
    );
    expect(t('vi', 'updater.downloading', { percent: 45 })).toBe(
      'Đang tải bản cập nhật (45%)...',
    );
    expect(t('zh', 'updater.downloaded', { version: '1.2.0' })).toContain('1.2.0');
    expect(t('ja', 'updater.upToDate', { version: '1.0.0' })).toContain('1.0.0');
    expect(t('ru', 'updater.checkFailed', { error: 'timeout' })).toContain('timeout');

    // Audit fix regression assertions (#87)
    expect(t('en', 'statements.multilineError')).toContain('single line');
    expect(t('en', 'statements.previewRenderError', { error: 'syntax' })).toContain('syntax');
    expect(t('en', 'workspace.sectionTests')).toBe('Tests');
    expect(t('vi', 'nav.workspaceGroup')).toBe('Không gian làm việc');
    expect(t('vi', 'vcs.shortDiscard')).toBe('Hoàn tác');
    expect(t('en', 'statements.outputUnavailable')).toContain('Main Solution');
    expect(t('en', 'common.discardChangesConfirm')).toContain('Discard');
  });

  it('handles locale resolution, translator factory, and fallbacks gracefully', () => {
    expect(isUiLocale('vi')).toBe(true);
    expect(isUiLocale('fr')).toBe(false);
    expect(parseUiLocale('vi-VN')).toBe('vi');
    expect(parseUiLocale('zh_CN.UTF-8')).toBe('zh');
    expect(parseUiLocale('russian')).toBe('ru');
    expect(parseUiLocale('ja-JP')).toBe('ja');
    expect(parseUiLocale('unknown')).toBeUndefined();
    expect(normalizeUiLocale('unknown-XX')).toBe('en');
    expect(normalizeUiLocale('unknown-XX', 'vi')).toBe('vi');

    // Unknown locale falls back to English
    expect(t('fr', 'nav.dashboard')).toBe(en['nav.dashboard']);

    // BCP-47 locale resolves cleanly
    expect(t('vi-VN', 'nav.statements')).toBe(vi['nav.statements']);

    // Unknown key falls back to the raw key string
    expect(translate('vi', 'nonexistent.custom.key')).toBe('nonexistent.custom.key');
    expect(translate('en', 'custom.{id}', { id: 42 })).toBe('custom.42');

    // Bound translator
    const tv = createTranslator('vi');
    expect(tv.locale).toBe('vi');
    expect(tv('common.save')).toBe('Lưu');
    expect(tv.raw('solutions.tags.MA')).toBe(vi['solutions.tags.MA']);

    const tFallback = createTranslator('xx');
    expect(tFallback.locale).toBe('en');
    expect(tFallback('common.save')).toBe('Save');
  });

  it('detectLocale respects explicit preference and PYP_LANG env variable', () => {
    expect(detectLocale('vi')).toBe('vi');
    expect(detectLocale('zh-CN')).toBe('zh');
    expect(detectLocale('japanese')).toBe('ja');
    expect(detectLocale('ru_RU.UTF-8')).toBe('ru');

    const prevPypLang = process.env.PYP_LANG;
    try {
      process.env.PYP_LANG = 'vi';
      expect(detectLocale()).toBe('vi');
      expect(detectLocale('invalid-lang')).toBe('vi');
    } finally {
      if (prevPypLang === undefined) {
        delete process.env.PYP_LANG;
      } else {
        process.env.PYP_LANG = prevPypLang;
      }
    }
  });
});

describe('@pyp/i18n — Polygon Statement Language Registry', () => {
  const requiredPolygonLangs = [
    'english',
    'vietnamese',
    'chinese',
    'russian',
    'japanese',
    'korean',
    'french',
    'german',
    'spanish',
    'italian',
    'portuguese',
    'polish',
    'ukrainian',
    'belarusian',
    'kazakh',
    'turkish',
    'arabic',
    'thai',
    'indonesian',
    'hungarian',
    'romanian',
    'czech',
    'persian',
  ];

  it('includes all 23+ required Polygon statement languages with unique keys and UTF-8 encoding', () => {
    expect(POLYGON_STATEMENT_LANGUAGES.length).toBeGreaterThanOrEqual(23);

    const polygonLangSet = new Set<string>();
    const isoSet = new Set<string>();

    for (const lang of POLYGON_STATEMENT_LANGUAGES) {
      expect(polygonLangSet.has(lang.polygonLang)).toBe(false);
      expect(isoSet.has(lang.isoCode)).toBe(false);
      polygonLangSet.add(lang.polygonLang);
      isoSet.add(lang.isoCode);

      expect(lang.encoding).toBe('UTF-8');
      expect(lang.nativeName.trim().length).toBeGreaterThan(0);
      expect(lang.englishName.trim().length).toBeGreaterThan(0);
      expect(POLYGON_LANGUAGE_MAP[lang.polygonLang]).toBe(lang);

      // Every section label must be populated
      for (const [labelKey, labelValue] of Object.entries(lang.sectionLabels)) {
        expect(
          labelValue.trim().length,
          `Missing sectionLabel "${labelKey}" for ${lang.polygonLang}`,
        ).toBeGreaterThan(0);
      }

      // Starter template fields must be populated
      expect(lang.starterTemplate.name.trim().length).toBeGreaterThan(0);
      expect(lang.starterTemplate.legend.trim().length).toBeGreaterThan(0);
      expect(lang.starterTemplate.input.trim().length).toBeGreaterThan(0);
      expect(lang.starterTemplate.output.trim().length).toBeGreaterThan(0);
      expect(lang.starterTemplate.notes.trim().length).toBeGreaterThan(0);
    }

    for (const required of requiredPolygonLangs) {
      expect(
        getPolygonLanguage(required),
        `Missing Polygon language "${required}"`,
      ).toBeDefined();
    }
  });

  it('marks RTL scripts accurately', () => {
    expect(getPolygonLanguage('arabic')?.rtl).toBe(true);
    expect(getPolygonLanguage('persian')?.rtl).toBe(true);
    expect(getPolygonLanguage('hebrew')?.rtl).toBe(true);
    expect(getPolygonLanguage('english')?.rtl).toBe(false);
    expect(getPolygonLanguage('vietnamese')?.rtl).toBe(false);
    expect(getPolygonLanguage('chinese')?.rtl).toBe(false);
    expect(getPolygonLanguage('russian')?.rtl).toBe(false);
    expect(getPolygonLanguage('japanese')?.rtl).toBe(false);
  });

  it('supports lookup by polygonLang, ISO 639-1, and BCP-47 codes', () => {
    expect(getPolygonLanguage('vietnamese')?.isoCode).toBe('vi');
    expect(getPolygonLanguage('VI')?.polygonLang).toBe('vietnamese');
    expect(getPolygonLanguage('vi-VN')?.polygonLang).toBe('vietnamese');
    expect(getPolygonLanguage('zh-CN')?.polygonLang).toBe('chinese');
    expect(getPolygonLanguage('ru')?.nativeName).toBe('Русский');
    expect(getPolygonLanguage('nonexistent')).toBeUndefined();

    expect(resolvePolygonLang('vi')).toBe('vietnamese');
    expect(resolvePolygonLang('zh-Hans')).toBe('chinese');
    expect(resolvePolygonLang('Japanese')).toBe('japanese');
    expect(resolvePolygonLang('customlang')).toBe('customlang');
  });

  it('returns localized preview labels and starter templates with English fallback', () => {
    const viLabels = getStatementPreviewLabels('vietnamese');
    expect(viLabels.input).toBe('Dữ liệu vào');
    expect(viLabels.output).toBe('Dữ liệu ra');
    expect(viLabels.examples).toBe('Ví dụ');

    const zhLabels = getStatementPreviewLabels('zh');
    expect(zhLabels.input).toBe('输入格式');
    expect(zhLabels.examples).toBe('样例');

    const ruLabels = getStatementPreviewLabels('russian');
    expect(ruLabels.input).toBe('Входные данные');
    expect(ruLabels.note).toBe('Примечание');

    const fallbackLabels = getStatementPreviewLabels('klingon');
    expect(fallbackLabels.input).toBe('Input');
    expect(fallbackLabels.examples).toBe('Examples');

    // Starter templates for all 5 main locales + custom name override without mutation
    const viStarter = getStatementStarterTemplate('vi', 'Tổng hai số');
    expect(viStarter.name).toBe('Tổng hai số');
    expect(viStarter.legend).toContain('Cho hai số nguyên');
    expect(getPolygonLanguage('vietnamese')?.starterTemplate.name).not.toBe('Tổng hai số');

    expect(getStatementStarterTemplate('zh').legend).toContain('给定两个整数');
    expect(getStatementStarterTemplate('ja').legend).toContain('整数');
    expect(getStatementStarterTemplate('ru').legend).toContain('Даны два целых числа');
    expect(getStatementStarterTemplate('unknown').name).toBe('A + B Problem');
  });
});
