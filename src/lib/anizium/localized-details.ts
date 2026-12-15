import { z } from "zod";
import { en } from "@/i18n/messages/en";
import { CACHE_TTL, GENRES } from "./constants";
import type { AnimeDetails, Season } from "./schemas";

// The bounded set also keeps arbitrary query strings out of the TMDB cache.
const locales = [
  "ar-SA", "bn-BD", "bg-BG", "hr-HR", "cs-CZ", "nl-NL", "en-US", "fr-FR", "de-DE",
  "el-GR", "he-IL", "hu-HU", "id-ID", "it-IT", "pl-PL", "pt-PT", "ro-RO", "ru-RU",
  "sk-SK", "es-ES", "ta-IN", "tr-TR", "uk-UA", "ur-PK", "nb-NO", "ja-JP", "vi-VN", "zh-CN",
];
const languages = new Map<string, string>();
for (const locale of locales) {
  languages.set(locale.slice(0, 2), locale);
  languages.set(locale.toLowerCase(), locale);
}
languages.set("pt-br", "pt-BR");
languages.set("zh-hant", "zh-TW");
languages.set("zh-tw", "zh-TW");
languages.set("zh-hans", "zh-CN");

export function detailLocale(language: string | null): string | undefined {
  return languages.get(language?.trim().toLowerCase().replaceAll("_", "-") ?? "");
}

const text = z.string().trim().min(1).optional().catch(undefined);
const titleSchema = z.object({
  id: z.number().int(),
  name: text,
  title: text,
  overview: text,
  status: text,
  genres: z.array(z.object({ name: text })).catch([]),
});
const episodeSchema = z.object({
  season_number: z.number().int(),
  episode_number: z.number().int(),
  name: text,
  overview: text,
});
const seasonSchema = z.object({
  season_number: z.number().int(),
  name: text,
  episodes: z.array(z.unknown()).catch([]),
});

async function lookup<T>(path: string, locale: string, key: string, signal: AbortSignal, schema: z.ZodType<T>) {
  const url = new URL(`https://api.themoviedb.org/3/${path}`);
  url.searchParams.set("api_key", key);
  url.searchParams.set("language", locale);
  try {
    const response = await fetch(url, { next: { revalidate: CACHE_TTL.tmdb }, signal });
    if (response.ok) return schema.safeParse(await response.json()).data;
  } catch {
    // A timeout, malformed response or missing translation affects only this document.
  }
}

function numberOf(value: unknown) {
  if (typeof value === "string" && !/^\d+$/.test(value.trim())) return;
  if (typeof value !== "string" && typeof value !== "number") return;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}

// Some sources provide a numbered label instead of a separate number. Never infer
// identity from array order, which can be reversed or omit specials.
const genericSeason = /^(?:(?:season|sezon)\s+(\d+)|(\d+)\.\s*sezon)$/i;
const genericEpisode = /^(?:(?:episode|épisode|episodio|folge|bölüm)\s+(\d+)|(\d+)\.\s*bölüm|第\s*(\d+)\s*[話集])$/i;

function itemNumber(item: { number?: string | number | null; name: string }, pattern: RegExp) {
  if (item.number != null && String(item.number).trim()) return numberOf(item.number);
  return numberOf(item.name.trim().match(pattern)?.slice(1).find(Boolean));
}

function mergeSeason(season: Season, translation: z.infer<typeof seasonSchema>): Season {
  const byNumber = new Map<number, z.infer<typeof episodeSchema>>();
  for (const item of translation.episodes) {
    const episode = episodeSchema.safeParse(item).data;
    if (episode?.season_number === translation.season_number) {
      byNumber.set(episode.episode_number, episode);
    }
  }
  return {
    ...season,
    name: translation.name ?? season.name,
    episodes: season.episodes.map((episode) => {
      const number = itemNumber(episode, genericEpisode);
      const localized = number === undefined ? undefined : byNumber.get(number);
      if (!localized) return episode;
      // TMDB sometimes returns a numbered placeholder in place of a translated title.
      const keepName = episode.name.trim() && !genericEpisode.test(episode.name.trim())
        && genericEpisode.test(localized.name ?? "");
      return {
        ...episode,
        name: keepName ? episode.name : localized.name ?? episode.name,
        overview: localized.overview ?? episode.overview,
      };
    }),
  };
}

async function translateSeasons(seasons: Season[], path: string, locale: string, key: string, signal: AbortSignal) {
  const result = seasons.slice();
  const pending = new Map<number, number[]>();
  seasons.forEach((season, index) => {
    const n = itemNumber(season, genericSeason);
    if (n !== undefined) pending.set(n, [...(pending.get(n) ?? []), index]);
  });
  // One lookup per distinct season, never per episode. All workers share the deadline.
  const queue = pending.entries();
  async function worker() {
    for (const [n, indices] of queue) {
      if (signal.aborted) return;
      const data = await lookup(`${path}/season/${n}`, locale, key, signal, seasonSchema);
      if (data?.season_number !== n) continue;
      for (const i of indices) result[i] = mergeSeason(seasons[i], data);
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, pending.size) }, worker));
  return result;
}

const englishGenres = new Map(GENRES.map(({ id, slug }) => [id, en.genres[slug as keyof typeof en.genres]]));

type LocalizedDetails = AnimeDetails & { localized_genres?: string[]; status?: string };

export async function localizeAnime(
  details: AnimeDetails,
  mediaType: "tv" | "movie" | null,
  locale: string | undefined,
  summaryOnly: boolean,
): Promise<LocalizedDetails> {
  if (!locale || locale === "tr-TR") return details;
  const result: LocalizedDetails = { ...details };
  if (locale === "ja-JP") result.name = details.name_jp?.trim() || details.name;
  if (locale === "en-US" && details.genre.length) {
    result.localized_genres = details.genre.map((g) => englishGenres.get(g.ID) ?? g.name);
  }

  const id = numberOf(details.tmdb_id);
  const key = process.env.TMDB_API_KEY;
  if (!key || !id || !mediaType) return result;
  const signal = AbortSignal.timeout(summaryOnly ? 1800 : 3500);
  const path = `${mediaType}/${id}`;
  const [title, seasons] = await Promise.all([
    lookup(path, locale, key, signal, titleSchema),
    mediaType === "tv" && !summaryOnly
      ? translateSeasons(details.seasons, path, locale, key, signal)
      : details.seasons,
  ]);
  result.seasons = seasons;
  if (title?.id !== id) return result;
  const name = mediaType === "movie" ? title.title : title.name;
  result.name = name ?? result.name;
  result.overview = title.overview ?? details.overview;
  if (title.status) result.status = title.status;
  const genres = title.genres.flatMap((g) => g.name ? [g.name] : []);
  // TMDB and Calium have different taxonomies. Keep the original genre IDs for navigation.
  if (!result.localized_genres && genres.length) result.localized_genres = genres;

  if (!summaryOnly && mediaType === "movie" && seasons.length === 1 && seasons[0].episodes.length === 1) {
    const [episode] = seasons[0].episodes;
    result.seasons = [{
      ...seasons[0],
      episodes: [{ ...episode, name: name ?? episode.name, overview: title.overview ?? episode.overview }],
    }];
  }
  return result;
}
