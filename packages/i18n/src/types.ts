import type { en } from './locales/en.js';

/**
 * Supported UI and CLI locales for PYP (Push Your Problem).
 */
export type UiLocale = 'vi' | 'en' | 'zh' | 'ja' | 'ru';

/**
 * Metadata for a supported UI/CLI locale (used for language switchers).
 */
export interface UiLocaleMeta {
  /** ISO 639-1 locale code */
  code: UiLocale;
  /** Native display name (e.g. "Tiếng Việt", "简体中文") */
  nativeName: string;
  /** English display name */
  englishName: string;
  /** Short badge code (e.g. "VI", "EN", "ZH", "JA", "RU") */
  shortLabel: string;
  /** Matching Codeforces Polygon statement language identifier */
  polygonLang: string;
}

/**
 * Exact union of all translation keys across all UI/CLI locales.
 */
export type TranslationKey = keyof typeof en;

/**
 * Strongly-typed translation dictionary guaranteeing 100% key parity across locales.
 */
export type TranslationDict = Readonly<Record<TranslationKey, string>>;

/**
 * Placeholder values passed to `t()` for `{name}` interpolation.
 */
export type InterpolationParams = Record<string, string | number | boolean | null | undefined>;

/**
 * Callable translator bound to a specific UI locale.
 */
export type TranslatorFn = ((
  key: TranslationKey,
  params?: InterpolationParams,
) => string) & {
  readonly locale: UiLocale;
  /** Translate a dynamically-constructed key string with fallback to English and then raw key. */
  raw: (key: string, params?: InterpolationParams) => string;
};

/**
 * Localized headings rendered in the Codeforces/Polygon live LaTeX statement preview.
 */
export interface StatementSectionLabels {
  timeLimit: string;
  memoryLimit: string;
  inputFile: string;
  outputFile: string;
  standardInput: string;
  standardOutput: string;
  seconds: string;
  megabytes: string;
  input: string;
  output: string;
  interaction: string;
  scoring: string;
  examples: string;
  exampleInput: string;
  exampleOutput: string;
  note: string;
  tutorial: string;
}

/**
 * Starter multi-language statement fields for initializing new local problems.
 */
export interface StatementStarterTemplate {
  name: string;
  legend: string;
  input: string;
  output: string;
  interaction?: string;
  scoring?: string;
  notes: string;
  tutorial?: string;
}

/**
 * Registry entry for a statement language supported by Codeforces Polygon.
 */
export interface PolygonLanguageInfo {
  /** Exact Polygon API `lang` value (e.g. "english", "vietnamese", "chinese", "russian") */
  polygonLang: string;
  /** ISO 639-1 two-letter language code (e.g. "en", "vi", "zh", "ru") */
  isoCode: string;
  /** Native language name (e.g. "Tiếng Việt", "中文", "Русский", "日本語") */
  nativeName: string;
  /** English language name (e.g. "Vietnamese", "Chinese", "Russian", "Japanese") */
  englishName: string;
  /** Character encoding used by Polygon statements */
  encoding: string;
  /** True for right-to-left scripts (Arabic, Persian, Hebrew) */
  rtl: boolean;
  /** Localized statement preview section headings */
  sectionLabels: StatementSectionLabels;
  /** Starter statement template for new problems */
  starterTemplate: StatementStarterTemplate;
}
