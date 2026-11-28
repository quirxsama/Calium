import { DEFAULT_LOCALE, isLocale, type Locale } from "./config";
import { messages as allMessages } from "./messages";
import type { Messages } from "./messages";

export type TVars = Record<string, string | number>;

export type TFunction = (key: string, vars?: TVars) => string;

/** "a.b.c" biçimindeki anahtarı iç içe nesnede arar. */
function lookup(source: unknown, key: string): string | undefined {
  let cursor: unknown = source;
  for (const part of key.split(".")) {
    if (cursor == null || typeof cursor !== "object") return undefined;
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return typeof cursor === "string" ? cursor : undefined;
}

/** {name} biçimindeki yer tutucuları doldurur. */
export function interpolate(template: string, vars?: TVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, token: string) =>
    vars[token] !== undefined ? String(vars[token]) : match
  );
}

const warnedKeys = new Set<string>();

/**
 * Verilen dil için çeviri fonksiyonu üretir.
 * Anahtar bulunamazsa: aktif dil → Türkçe → anahtarın kendisi sırasıyla denenir.
 */
export function createTranslator(locale: Locale, source?: Messages): TFunction {
  const primary = source ?? allMessages[locale];
  if (process.env.NODE_ENV !== "production") {
    // Geliştirme sırasında eksik anahtarları sessizce yutmamak için.
    return (key, vars) => {
      const value = lookup(primary, key) ?? lookup(allMessages[DEFAULT_LOCALE], key);
      if (value === undefined) {
        if (!warnedKeys.has(key)) {
          warnedKeys.add(key);
          console.warn(`[i18n] Eksik çeviri anahtarı: "${key}"`);
        }
        return key;
      }
      return interpolate(value, vars);
    };
  }

  return (key, vars) => {
    const value = lookup(primary, key) ?? lookup(allMessages[DEFAULT_LOCALE], key);
    return value === undefined ? key : interpolate(value, vars);
  };
}

/** Sunucu bileşenlerinde/istemci dışı yerlerde kullanılabilen kısayol. */
export function getTranslator(locale: string | undefined): TFunction {
  return createTranslator(isLocale(locale) ? locale : DEFAULT_LOCALE);
}

export type AnimeTypeFormatter = (type: string | null | undefined) => string;

/**
 * Anime tür etiketlerini ("series", "movie", …) aktif dile çevirir.
 * Bilinmeyen tipler olduğu gibi döner.
 */
export function createTypeFormatter(t: TFunction): AnimeTypeFormatter {
  const map: Record<string, string> = {
    series: "types.series",
    serie: "types.series",
    tv: "types.series",
    movie: "types.movie",
    film: "types.movie",
    ova: "types.ova",
    ona: "types.ona",
    special: "types.special",
    anime: "types.anime",
  };

  return (type) => {
    if (!type) return "";
    const key = String(type).toLowerCase().trim();
    const messageKey = map[key];
    return messageKey ? t(messageKey) : type;
  };
}
