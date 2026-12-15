import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  UI_LOCALE_LIST,
  createTranslator,
  detectLocale,
  normalizeUiLocale,
  parseUiLocale,
  POLYGON_STATEMENT_LANGUAGES,
  getPolygonLanguage,
  getStatementPreviewLabels,
  type InterpolationParams,
  type PolygonLanguageInfo,
  type StatementSectionLabels,
  type TranslationKey,
  type TranslatorFn,
  type UiLocale,
  type UiLocaleMeta,
} from '@pyp/i18n';
import { api } from './api';

const STORAGE_KEY = 'pyp.ui.locale';

function getInitialLocale(): UiLocale {
  try {
    const saved = parseUiLocale(localStorage.getItem(STORAGE_KEY));
    if (saved) return saved;
  } catch {
    // ignore storage errors
  }
  return detectLocale();
}

interface I18nContextValue {
  locale: UiLocale;
  setLocale: (locale: UiLocale, persistToConfig?: boolean) => void;
  t: TranslatorFn;
  locales: readonly UiLocaleMeta[];
  polygonLanguages: readonly PolygonLanguageInfo[];
  getPolygonLangInfo: (lang: string) => PolygonLanguageInfo | undefined;
  getPreviewLabels: (lang: string) => StatementSectionLabels;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<UiLocale>(getInitialLocale);

  const setLocale = useCallback((next: UiLocale, persistToConfig = true) => {
    const valid = normalizeUiLocale(next, 'en');
    setLocaleState(valid);
    try {
      localStorage.setItem(STORAGE_KEY, valid);
    } catch {
      // ignore
    }
    if (persistToConfig) {
      api.updateConfig({ defaultLang: valid }).catch(() => {
        // ignore background config sync errors
      });
    }
  }, []);

  useEffect(() => {
    let hasLocal = false;
    try {
      hasLocal = Boolean(localStorage.getItem(STORAGE_KEY));
    } catch {
      hasLocal = false;
    }
    if (!hasLocal) {
      api
        .getProfiles()
        .then((res) => {
          const fromCfg = parseUiLocale(res.defaultLang);
          if (fromCfg) {
            setLocaleState(fromCfg);
          }
        })
        .catch(() => {
          // ignore
        });
    }
  }, []);

  const t = useMemo(() => createTranslator(locale), [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t,
      locales: UI_LOCALE_LIST,
      polygonLanguages: POLYGON_STATEMENT_LANGUAGES,
      getPolygonLangInfo: getPolygonLanguage,
      getPreviewLabels: getStatementPreviewLabels,
    }),
    [locale, setLocale, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}

export type {
  TranslationKey,
  InterpolationParams,
  UiLocale,
  PolygonLanguageInfo,
  StatementSectionLabels,
};
