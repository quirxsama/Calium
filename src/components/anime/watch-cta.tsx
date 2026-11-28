"use client";

import Link from "next/link";
import { Play } from "lucide-react";
import { useHistory } from "@/hooks/use-history";
import { isEpisodeFinished } from "@/lib/storage/history";
import { useT } from "@/i18n";

type Props = {
  animeId: string;
  firstEpisodeId?: string | null;
  isMovie?: boolean;
  latestEpisodeId?: string | null;
};

export function WatchCta({ animeId, firstEpisodeId, isMovie = false, latestEpisodeId }: Props) {
  const t = useT();
  const historyEntry = useHistory().find((entry) => entry.animeId === animeId);
  const canWatch = Boolean(firstEpisodeId || isMovie);

  if (!canWatch) return null;

  const hasUnfinishedProgress = historyEntry
    ? !isEpisodeFinished(historyEntry.progress, historyEntry.duration)
    : false;

  const hasNewEpisode =
    historyEntry?.pendingNext === true &&
    latestEpisodeId &&
    latestEpisodeId !== historyEntry.episodeId;

  const targetEpisodeId = hasUnfinishedProgress
    ? historyEntry?.episodeId
    : hasNewEpisode
    ? latestEpisodeId
    : firstEpisodeId ?? "film";

  const label = hasUnfinishedProgress
    ? t("watch.cta.resume")
    : hasNewEpisode
    ? t("watch.cta.newEpisode")
    : isMovie && !firstEpisodeId
      ? t("watch.cta.movie")
      : t("watch.cta.firstEpisode");

  return (
    <Link
      href={`/izle/${encodeURIComponent(animeId)}/${encodeURIComponent(targetEpisodeId ?? "film")}`}
      className="inline-flex items-center gap-2 rounded-full bg-[var(--primary)] px-6 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] shadow-lg transition hover:brightness-110"
    >
      <Play className="h-4 w-4 fill-current" />
      {label}
    </Link>
  );
}
