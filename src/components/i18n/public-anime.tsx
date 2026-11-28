"use client";

import type { ComponentProps } from "react";
import { useFormatType, useLocale, useT } from "@/i18n";
import { RecommendedAnime } from "@/components/anime/recommended-anime";
import { SeasonTabs } from "@/components/anime/season-tabs";
import { CommentThread } from "@/components/comments/comment-thread";

export function PublicAnimeType({ type }: { type: string }) {
  const formatType = useFormatType();
  return <>{formatType(type)}</>;
}

type ReleaseDateProps = { date: string; dayDiff: number };

function useReleaseDate({ date, dayDiff }: ReleaseDateProps) {
  const { locale } = useLocale();
  const language = locale === "tr" ? "tr-TR" : "en-US";
  return {
    date: new Intl.DateTimeFormat(language, {
      timeZone: "Europe/Istanbul",
      day: "numeric",
      month: "long",
    }).format(new Date(date)),
    relative: new Intl.RelativeTimeFormat(language, { numeric: "auto" }).format(dayDiff, "day"),
  };
}

export function PublicAnimeBroadcast({
  date,
  dayDiff,
  season,
  episode,
}: ReleaseDateProps & { season?: string | number | null; episode?: string | number | null }) {
  const t = useT();
  const release = useReleaseDate({ date, dayDiff });
  const episodeLabel = [
    season ? t("publicAnime.season", { number: season }) : null,
    episode ? t("publicAnime.episode", { number: episode }) : null,
  ].filter(Boolean).join(" · ") || t("publicAnime.nextEpisode");

  return (
    <>
      {t("publicAnime.broadcastPrefix", { episode: episodeLabel })}{" "}
      <span className="font-bold">{release.date}</span>{" "}
      {t("publicAnime.broadcastSuffix", { relative: release.relative })}
    </>
  );
}

/** Adapt string-only component props without changing other agents' components. */
export function PublicAnimeRecommendations(props: Omit<ComponentProps<typeof RecommendedAnime>, "title">) {
  const t = useT();
  return <RecommendedAnime {...props} title={t("publicAnime.recommendations")} />;
}

export function PublicAnimeComments(props: Omit<ComponentProps<typeof CommentThread>, "heading">) {
  const t = useT();
  return <CommentThread {...props} heading={t("comments.seriesTitle")} />;
}

export function PublicAnimeSeasons({
  release,
  ...props
}: ComponentProps<typeof SeasonTabs> & { release: ReleaseDateProps | null }) {
  const t = useT();
  // Use a stable fallback only when there is no upcoming release to display.
  const formatted = useReleaseDate(release ?? { date: "1970-01-01T00:00:00.000Z", dayDiff: 0 });
  const upcomingEpisode = props.upcomingEpisode && release
    ? { ...props.upcomingEpisode, releaseText: t("publicAnime.releaseOn", formatted) }
    : props.upcomingEpisode;
  return <SeasonTabs {...props} upcomingEpisode={upcomingEpisode} />;
}
