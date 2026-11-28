"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import {
  DEFAULT_LOCALE,
  LOCALE_META,
  isLocale,
  type Locale,
} from "./config";
import { messages as allMessages, type Messages } from "./messages";
import { readLocaleCookie, writeLocaleCookie, subscribeLocale } from "./locale-store";
import {
  createTranslator,
  createTypeFormatter,
  type AnimeTypeFormatter,
  type TFunction,
} from "./translate";

type LocaleContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  /** Aktif dilin sözlüğü */
  messages: Messages;
  t: TFunction;
  /** Anime tür etiketlerini aktif dile göre biçimlendirir */
  formatType: AnimeTypeFormatter;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

export { readLocaleCookie, writeLocaleCookie } from "./locale-store";

function applyDocumentLocale(locale: Locale) {
  if (typeof document === "undefined") return;
  const meta = LOCALE_META[locale];
  document.documentElement.lang = meta.htmlLang;
  document.documentElement.setAttribute("data-locale", locale);
}

export function LocaleProvider({
  children,
  initialLocale = DEFAULT_LOCALE,
}: {
  children: React.ReactNode;
  initialLocale?: Locale;
}) {
  // Hydration uses the server default; cookie changes don't opt static pages into dynamic rendering.
  const locale = useSyncExternalStore(
    subscribeLocale,
    () => readLocaleCookie() ?? initialLocale,
    () => initialLocale,
  );

  useEffect(() => {
    applyDocumentLocale(locale);
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    if (!isLocale(next)) return;
    writeLocaleCookie(next);
    applyDocumentLocale(next);
  }, []);

  const value = useMemo<LocaleContextValue>(() => {
    const dictionary = allMessages[locale];
    const t = createTranslator(locale, dictionary);
    return {
      locale,
      setLocale,
      messages: dictionary,
      t,
      formatType: createTypeFormatter(t),
    };
  }, [locale, setLocale]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error("useLocale, LocaleProvider içinde kullanılmalıdır.");
  }
  return ctx;
}

/** Kısa yol: sadece çeviri fonksiyonu gerekiyorsa. */
export function useT(): TFunction {
  return useLocale().t;
}

/** Sadece tür etiketi biçimlendiricisi gerekiyorsa. */
export function useFormatType(): AnimeTypeFormatter {
  return useLocale().formatType;
}
