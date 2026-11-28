export {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  LOCALE_META,
  LOCALES,
  detectBrowserLocale,
  isLocale,
  type Locale,
} from "./config";
export {
  LocaleProvider,
  readLocaleCookie,
  useFormatType,
  useLocale,
  useT,
  writeLocaleCookie,
} from "./context";
export {
  createTranslator,
  createTypeFormatter,
  getTranslator,
  interpolate,
  type AnimeTypeFormatter,
  type TFunction,
  type TVars,
} from "./translate";
export { genreKey, translateGenre } from "./genres";
export { messages, tr, en, type Messages } from "./messages";
