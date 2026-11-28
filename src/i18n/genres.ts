import type { TFunction } from "./translate";

/** Tür listesindeki bir tür için sözlük anahtarı ("genres.aksiyon"). */
export function genreKey(slug: string): string {
  return `genres.${slug}`;
}

/** Tür adını aktif dile çevirir; sözlükte yoksa kaynaktaki adı korur. */
export function translateGenre(t: TFunction, genre: { slug: string; name: string }): string {
  const key = genreKey(genre.slug);
  const value = t(key);
  return value === key ? genre.name : value;
}
