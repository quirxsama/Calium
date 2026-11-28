"use client";

import type { PresenceStatus } from "@/lib/realtime/presence";
import { cn } from "@/lib/utils";
import { useT, type TFunction } from "@/i18n";

const COLOR: Record<PresenceStatus, string> = {
  online: "bg-emerald-500",
  away: "bg-amber-500",
  dnd: "bg-rose-500",
  invisible: "bg-transparent",
  offline: "bg-[var(--muted-foreground)]/40",
};

const LABEL: Record<PresenceStatus, string> = {
  online: "social.online",
  away: "social.away",
  dnd: "social.dnd",
  invisible: "social.invisible",
  offline: "social.offline",
};

export function PresenceDot({
  status,
  className,
  withRing = true,
}: {
  status: PresenceStatus;
  className?: string;
  withRing?: boolean;
}) {
  const t = useT();
  return (
    <span
      aria-label={t(LABEL[status])}
      title={t(LABEL[status])}
      className={cn(
        "inline-block h-3 w-3 rounded-full",
        COLOR[status],
        withRing && "ring-2 ring-[var(--card)]",
        className
      )}
    />
  );
}

export function activityText(a: {
  kind: string;
  animeTitle?: string | null;
  episode?: number | null;
  roomId?: string | null;
} | null, t: TFunction): string | null {
  if (!a) return null;
  if (a.kind === "in_room" && a.animeTitle) {
    return a.episode ? t("social.roomEpisode", { anime: a.animeTitle, episode: a.episode }) : t("social.roomAnime", { anime: a.animeTitle });
  }
  if (a.kind === "watching" && a.animeTitle) {
    return a.episode ? t("social.watchingEpisode", { anime: a.animeTitle, episode: a.episode }) : a.animeTitle;
  }
  if (a.kind === "in_room") return t("social.watchingInRoom");
  return null;
}
