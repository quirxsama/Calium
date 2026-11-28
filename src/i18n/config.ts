export const LOCALES = ["tr", "en"] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "tr";

/** Dil tercihinin saklandığı çerez. Sunucu tarafında ileride okunabilmesi için cookie seçildi. */
export const LOCALE_COOKIE = "calium_locale";

/** Çerez ömrü: 1 yıl. */
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const LOCALE_META: Record<
  Locale,
  {
    /** Dil seçicide görünen kısa etiket */
    short: string;
    /** Dil seçicide görünen tam etiket */
    label: string;
    /** <html lang="..."> değeri */
    htmlLang: string;
    /** Open Graph locale değeri */
    ogLocale: string;
    flag: string;
  }
> = {
  tr: { short: "TR", label: "Türkçe", htmlLang: "tr", ogLocale: "tr_TR", flag: "🇹🇷" },
  en: { short: "EN", label: "English", htmlLang: "en", ogLocale: "en_US", flag: "🇬🇧" },
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/**
 * Tarayıcı diline göre varsayılan dil önerisi.
 * Sadece çerez yoksa kullanılır.
 */
export function detectBrowserLocale(): Locale {
  if (typeof navigator === "undefined") return DEFAULT_LOCALE;
  const candidates = [navigator.language, ...(navigator.languages ?? [])];
  for (const candidate of candidates) {
    const primary = candidate?.toLowerCase().split("-")[0];
    if (isLocale(primary)) return primary;
  }
  return DEFAULT_LOCALE;
}
