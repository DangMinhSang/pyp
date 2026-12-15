import { en } from './locales/en.js';
import { ja } from './locales/ja.js';
import { ru } from './locales/ru.js';
import { vi } from './locales/vi.js';
import { zh } from './locales/zh.js';
import type {
  InterpolationParams,
  TranslationDict,
  TranslationKey,
  TranslatorFn,
  UiLocale,
  UiLocaleMeta,
} from './types.js';

export type {
  InterpolationParams,
  PolygonLanguageInfo,
  StatementSectionLabels,
  StatementStarterTemplate,
  TranslationDict,
  TranslationKey,
  TranslatorFn,
  UiLocale,
  UiLocaleMeta,
} from './types.js';

export {
  POLYGON_LANGUAGE_MAP,
  POLYGON_STATEMENT_LANGUAGES,
  getPolygonLanguage,
  getStatementPreviewLabels,
  getStatementStarterTemplate,
  resolvePolygonLang,
} from './polygon-languages.js';

export { en, ja, ru, vi, zh };

/**
 * Supported UI and CLI locale codes.
 */
export const SUPPORTED_UI_LOCALES: readonly UiLocale[] = [
  'vi',
  'en',
  'zh',
  'ja',
  'ru',
] as const;

/**
 * Metadata for each supported UI/CLI locale (useful for language switcher UIs).
 */
export const UI_LOCALE_META: Readonly<Record<UiLocale, UiLocaleMeta>> = Object.freeze({
  vi: {
    code: 'vi',
    nativeName: 'Tiếng Việt',
    englishName: 'Vietnamese',
    shortLabel: 'VI',
    polygonLang: 'vietnamese',
  },
  en: {
    code: 'en',
    nativeName: 'English',
    englishName: 'English',
    shortLabel: 'EN',
    polygonLang: 'english',
  },
  zh: {
    code: 'zh',
    nativeName: '简体中文',
    englishName: 'Chinese (Simplified)',
    shortLabel: '中文',
    polygonLang: 'chinese',
  },
  ja: {
    code: 'ja',
    nativeName: '日本語',
    englishName: 'Japanese',
    shortLabel: '日本語',
    polygonLang: 'japanese',
  },
  ru: {
    code: 'ru',
    nativeName: 'Русский',
    englishName: 'Russian',
    shortLabel: 'RU',
    polygonLang: 'russian',
  },
});

/**
 * Ordered list of UI locale metadata entries for rendering language menus.
 */
export const UI_LOCALE_LIST: readonly UiLocaleMeta[] = SUPPORTED_UI_LOCALES.map(
  (code) => UI_LOCALE_META[code],
);

/**
 * Complete translation dictionaries keyed by `UiLocale`.
 */
export const translations: Readonly<Record<UiLocale, TranslationDict>> = Object.freeze({
  vi,
  en,
  zh,
  ja,
  ru,
});

const LOCALE_ALIASES: Readonly<Record<string, UiLocale>> = {
  vi: 'vi',
  vn: 'vi',
  vie: 'vi',
  vietnamese: 'vi',
  en: 'en',
  eng: 'en',
  english: 'en',
  zh: 'zh',
  cn: 'zh',
  zho: 'zh',
  chi: 'zh',
  chinese: 'zh',
  ja: 'ja',
  jp: 'ja',
  jpn: 'ja',
  japanese: 'ja',
  ru: 'ru',
  rus: 'ru',
  russian: 'ru',
};

/**
 * Type guard checking whether a string is an exact supported `UiLocale` code.
 */
export function isUiLocale(value: unknown): value is UiLocale {
  return (
    typeof value === 'string' &&
    (SUPPORTED_UI_LOCALES as readonly string[]).includes(value)
  );
}

/**
 * Parse a locale identifier (ISO 639-1, BCP-47 like "vi-VN" / "zh_CN.UTF-8",
 * or Polygon language name like "vietnamese") into a supported `UiLocale`.
 * Returns `undefined` if it does not match any supported UI locale.
 */
export function parseUiLocale(input: string | null | undefined): UiLocale | undefined {
  if (!input || typeof input !== 'string') return undefined;
  const cleaned = input.trim().toLowerCase().split('.')[0]?.split('@')[0];
  if (!cleaned) return undefined;

  if (cleaned in LOCALE_ALIASES) {
    return LOCALE_ALIASES[cleaned];
  }

  const base = cleaned.split(/[-_]/)[0];
  if (base && base in LOCALE_ALIASES) {
    return LOCALE_ALIASES[base];
  }
  return undefined;
}

/**
 * Normalize any locale string to a supported `UiLocale`, falling back to `'en'` (or custom fallback).
 */
export function normalizeUiLocale(
  input: string | null | undefined,
  fallback: UiLocale = 'en',
): UiLocale {
  return parseUiLocale(input) ?? fallback;
}

/**
 * Interpolate `{placeholder}` tokens in a translation string.
 */
export function interpolate(
  template: string,
  params?: InterpolationParams,
): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(params, name)) {
      return match;
    }
    const value = params[name];
    if (value === undefined || value === null) {
      return match;
    }
    return String(value);
  });
}

/**
 * Translate a strongly-typed key in the given locale with optional `{param}` interpolation.
 * Falls back to English if the locale or key is missing, and finally to the raw key string.
 */
export function t(
  locale: UiLocale | string,
  key: TranslationKey,
  params?: InterpolationParams,
): string {
  const resolvedLocale = normalizeUiLocale(locale);
  const dict = translations[resolvedLocale];
  const template =
    (Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : undefined) ??
    (Object.prototype.hasOwnProperty.call(en, key) ? en[key] : undefined) ??
    key;
  return interpolate(template, params);
}

/**
 * Translate a dynamically-constructed key string (e.g. `` `solutions.tags.${tag}` ``).
 * Falls back to English and then to the raw key string if not found.
 */
export function translate(
  locale: UiLocale | string,
  key: string,
  params?: InterpolationParams,
): string {
  return t(locale, key as TranslationKey, params);
}

/**
 * Create a translator function bound to a specific locale.
 */
export function createTranslator(locale: UiLocale | string): TranslatorFn {
  const resolvedLocale = normalizeUiLocale(locale);
  const fn = ((key: TranslationKey, params?: InterpolationParams): string =>
    t(resolvedLocale, key, params)) as TranslatorFn;

  Object.defineProperty(fn, 'locale', {
    value: resolvedLocale,
    enumerable: true,
    writable: false,
  });
  fn.raw = (key: string, params?: InterpolationParams): string =>
    translate(resolvedLocale, key, params);

  return fn;
}

interface GlobalEnvLike {
  process?: {
    env?: Record<string, string | undefined>;
  };
  navigator?: {
    language?: string;
    languages?: readonly string[];
  };
}

/**
 * Detect the best UI/CLI locale across both Node.js and Browser/Electron environments.
 * Order of precedence:
 * 1. Explicit `preferred` locale argument (if provided & supported)
 * 2. Node environment variables: `PYP_LANG`, `LC_ALL`, `LC_MESSAGES`, `LANG`
 * 3. Browser/Electron `navigator.languages` and `navigator.language`
 * 4. `Intl.DateTimeFormat().resolvedOptions().locale`
 * 5. Fallback to `'en'`
 */
export function detectLocale(preferred?: string | null): UiLocale {
  const fromPreferred = parseUiLocale(preferred);
  if (fromPreferred) return fromPreferred;

  const g = globalThis as unknown as GlobalEnvLike;

  const env = g.process?.env;
  if (env) {
    const candidates = [env.PYP_LANG, env.LC_ALL, env.LC_MESSAGES, env.LANG];
    for (const candidate of candidates) {
      const parsed = parseUiLocale(candidate);
      if (parsed) return parsed;
    }
  }

  const nav = g.navigator;
  if (nav) {
    if (Array.isArray(nav.languages)) {
      for (const candidate of nav.languages) {
        const parsed = parseUiLocale(candidate);
        if (parsed) return parsed;
      }
    }
    const fromNavLang = parseUiLocale(nav.language);
    if (fromNavLang) return fromNavLang;
  }

  try {
    const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale;
    const parsed = parseUiLocale(intlLocale);
    if (parsed) return parsed;
  } catch {
    // Ignore environments without Intl support
  }

  return 'en';
}
