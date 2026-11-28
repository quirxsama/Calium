"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import type {
  AnimeDetails,
  EpisodeData,
  SourceContent,
  SourceGroup,
  SubtitleData,
} from "@/lib/anizium/schemas";
import type { UpcomingEpisodePlaceholder } from "@/lib/anizium/calendar";
import { upsertHistory, getHistoryEntry, isEpisodeFinished, episodeProgress } from "@/lib/storage/history";
import { usePublishActivity } from "@/lib/realtime/presence";
import { ArrowLeft, Loader2, SkipForward, SkipBack } from "lucide-react";
import { formatDuration, parseTimeCode } from "@/lib/utils";
import { useT } from "@/i18n";
import { EpisodeList } from "@/components/anime/episode-list";
import { WatchTogetherButton } from "@/components/rooms/watch-together-button";
import { DownloadButton } from "@/components/player/download-button";
import { FillerBadge } from "@/components/anime/filler-badge";
import { CommentThread } from "@/components/comments/comment-thread";
import type { IntroSongData } from "./intro-song-badge";
import { getRecapForEpisode, type RecapInterval } from "@/lib/anime-skip/client";

const AnimePlayer = dynamic(() => import("./anime-player").then((m) => m.AnimePlayer), {
  ssr: false,
  loading: () => (
    <div className="aspect-video w-full rounded-xl bg-[var(--muted)] skeleton" />
  ),
});

type Props = {
  details: AnimeDetails;
  episodeId: string;
  upcomingEpisode?: UpcomingEpisodePlaceholder | null;
};

type ReadySources = {
  episodeId: string;
  groups: SourceGroup[];
  subtitles: SubtitleData[];
  content: SourceContent | null;
};

type SourcesState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | ({ status: "ready" } & ReadySources);

type ProgressSnapshot = {
  episodeId: string;
  current: number;
  duration: number;
};

function getNextEpisode(
  details: AnimeDetails,
  episodeId: string,
  isMovie: boolean
): {
  currentSeason: AnimeDetails["seasons"][number] | null;
  currentEp: EpisodeData | null;
  nextEp: { seasonId: string; ep: EpisodeData } | null;
  prevEp: { seasonId: string; ep: EpisodeData } | null;
} {
  let curSeason = null as AnimeDetails["seasons"][number] | null;
  let curEp = null as EpisodeData | null;
  let nxt = null as { seasonId: string; ep: EpisodeData } | null;
  let prv = null as { seasonId: string; ep: EpisodeData } | null;
  const seasons = details.seasons ?? [];

  // Film: sezon verisi yoksa sanal sezon/bölüm oluştur
  if (isMovie && seasons.length === 0) {
    return {
      currentSeason: { ID: "film", name: details.name, number: 1, episodes: [] as EpisodeData[] },
      currentEp: { ID: "film", name: details.name, number: 1, overview: details.overview ?? null, banner_link: null } as EpisodeData,
      nextEp: null,
      prevEp: null,
    };
  }

  for (let i = 0; i < seasons.length; i++) {
    const s = seasons[i];
    const idx = s.episodes.findIndex((e) => e.ID === episodeId);
    if (idx >= 0) {
      curSeason = s;
      curEp = s.episodes[idx];
      if (idx + 1 < s.episodes.length) {
        nxt = { seasonId: s.ID, ep: s.episodes[idx + 1] };
      } else if (i + 1 < seasons.length && seasons[i + 1].episodes.length) {
        nxt = { seasonId: seasons[i + 1].ID, ep: seasons[i + 1].episodes[0] };
      }
      if (idx - 1 >= 0) {
        prv = { seasonId: s.ID, ep: s.episodes[idx - 1] };
      } else if (i - 1 >= 0 && seasons[i - 1].episodes.length) {
        prv = { seasonId: seasons[i - 1].ID, ep: seasons[i - 1].episodes[seasons[i - 1].episodes.length - 1] };
      }
      break;
    }
  }
  return { currentSeason: curSeason, currentEp: curEp, nextEp: nxt, prevEp: prv };
}

function watchPath(animeId: string, episodeId: string): string {
  return `/izle/${encodeURIComponent(animeId)}/${encodeURIComponent(episodeId)}`;
}

export function WatchPageClient({ details, episodeId, upcomingEpisode = null }: Props) {
  const t = useT();
  const [state, setState] = useState<SourcesState>({ status: "loading" });
  // The last successfully loaded sources stay mounted while the next episode
  // loads. That keeps the <MediaPlayer> (and its fullscreen session) alive.
  const [playerSources, setPlayerSources] = useState<ReadySources | null>(null);

  const [activeEpisodeId, setActiveEpisodeId] = useState(episodeId);
  const activeEpisodeIdRef = useRef(episodeId);

  const [introSong, setIntroSong] = useState<{ episodeId: string; data: IntroSongData } | null>(null);
  const [recap, setRecap] = useState<{ episodeId: string; data: RecapInterval } | null>(null);
  const [startAt, setStartAt] = useState<number>(0);
  const [reloadNonce, setReloadNonce] = useState(0);

  const lastSaveRef = useRef(0);
  const savedEpisodeRef = useRef("");
  const markedFinishedRef = useRef(false);
  const lastProgressRef = useRef<ProgressSnapshot | null>(null);
  const propEpisodeRef = useRef(episodeId);

  const animeId = details.ID;
  const isMovie = activeEpisodeId === "film";

  const { currentSeason, currentEp, nextEp, prevEp } = useMemo(() => {
    return getNextEpisode(details, activeEpisodeId, isMovie);
  }, [details, activeEpisodeId, isMovie]);

  // Metadata for whatever is actually loaded in the player. During a switch
  // this is still the previous episode, so player-scoped props stay coherent
  // until the source swaps.
  const playerContext = useMemo(() => {
    if (!playerSources) return null;
    return getNextEpisode(details, playerSources.episodeId, playerSources.episodeId === "film");
  }, [details, playerSources]);

  const rawSeason = currentSeason?.number;
  const rawEp = currentEp?.number;
  const seasonNum = rawSeason != null ? Number(rawSeason) : NaN;
  const epNum = rawEp != null ? Number(rawEp) : NaN;
  const upcomingSeason = upcomingEpisode?.season;
  const shouldShowUpcoming =
    upcomingEpisode &&
    (upcomingSeason == null || String(upcomingSeason) === String(currentSeason?.number));

  const persistProgress = useCallback(
    (
      targetEpisodeId: string,
      current: number,
      duration: number,
      options?: { forceFinished?: boolean; bypassThrottle?: boolean }
    ) => {
      const forceFinished = options?.forceFinished ?? false;
      const bypassThrottle = options?.bypassThrottle ?? false;
      const ctx = getNextEpisode(details, targetEpisodeId, targetEpisodeId === "film");
      const episode = ctx.currentEp;
      if (!episode || duration <= 0) return;
      const now = Date.now();
      if (savedEpisodeRef.current !== targetEpisodeId) {
        savedEpisodeRef.current = targetEpisodeId;
        lastSaveRef.current = 0;
        markedFinishedRef.current = false;
      }
      const isFinished = forceFinished || isEpisodeFinished(current, duration);
      if (!bypassThrottle && now - lastSaveRef.current < 4000 && (!isFinished || markedFinishedRef.current)) return;
      lastSaveRef.current = now;
      const counts = episodeProgress(details.seasons ?? [], targetEpisodeId, isFinished);
      if (!counts) return;
      const nextWatchEpisode = isFinished ? ctx.nextEp : null;
      const historyEpisode = nextWatchEpisode?.ep ?? episode;
      const historySeason = nextWatchEpisode
        ? details.seasons.find((season) => season.ID === nextWatchEpisode.seasonId) ?? ctx.currentSeason
        : ctx.currentSeason;

      const noMoreEpisodes = isFinished && !ctx.nextEp;

      upsertHistory({
        animeId: details.ID,
        animeName: details.name,
        poster: details.poster ?? details.details_banner ?? null,
        episodeId: historyEpisode.ID,
        episodeName: historyEpisode.name,
        episodeNumber:
          typeof historyEpisode.number === "number"
            ? historyEpisode.number
            : historyEpisode.number
            ? Number(historyEpisode.number)
            : null,
        seasonNumber:
          typeof historySeason?.number === "number"
            ? historySeason.number
            : historySeason?.number
            ? Number(historySeason.number)
            : null,
        progress: nextWatchEpisode ? 0 : noMoreEpisodes ? duration : current,
        duration: nextWatchEpisode ? 0 : noMoreEpisodes ? duration : duration,
        updatedAt: now,
        pendingNext: noMoreEpisodes,
        ...counts,
      });

      if (isFinished && !markedFinishedRef.current) {
        const isCompletedSeries = Boolean(noMoreEpisodes || (counts.totalEpisodes && counts.completedEpisodes >= counts.totalEpisodes));
        fetch("/api/tracking/entries", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceId: details.ID,
            title: details.name,
            totalEpisodes: counts.totalEpisodes,
            confirmMapping: true,
            value: {
              progress: counts.completedEpisodes,
              status: isCompletedSeries ? "completed" : "watching",
              poster: details.poster ?? details.details_banner ?? null,
            },
          }),
        })
          .then((res) => {
            if (res.ok) window.dispatchEvent(new CustomEvent("calium:library-changed"));
          })
          .catch(() => {});
      }

      markedFinishedRef.current = isFinished;
    },
    [details]
  );

  // Persist the last known position before replacing the media source, so the
  // history entry never loses the final seconds of the outgoing episode.
  const flushProgress = useCallback(() => {
    const last = lastProgressRef.current;
    if (!last || last.episodeId !== activeEpisodeIdRef.current) return;
    persistProgress(last.episodeId, last.current, last.duration, { bypassThrottle: true });
  }, [persistProgress]);

  /**
   * Switches episodes in place: no Next.js navigation, no player remount, and
   * fullscreen is left untouched. "none" is used when the URL already changed
   * (popstate / server navigation).
   */
  const switchEpisode = useCallback(
    (targetEpisodeId: string, historyMode: "push" | "none" = "push") => {
      if (!targetEpisodeId || targetEpisodeId === activeEpisodeIdRef.current) return;
      const target = getNextEpisode(details, targetEpisodeId, targetEpisodeId === "film");
      if (!target.currentEp) return;

      flushProgress();
      activeEpisodeIdRef.current = targetEpisodeId;
      setActiveEpisodeId(targetEpisodeId);

      const h = getHistoryEntry(details.ID);
      setStartAt(h && h.episodeId === targetEpisodeId && h.progress > 0 ? h.progress : 0);

      if (historyMode === "push") {
        window.history.pushState(null, "", watchPath(details.ID, targetEpisodeId));
      }
    },
    [details, flushProgress]
  );

  const onTU = useCallback(
    (current: number, duration: number) => {
      if (!playerSources) return;
      lastProgressRef.current = { episodeId: playerSources.episodeId, current, duration };
      // Ignore the outgoing episode's tail while its source is being replaced.
      if (playerSources.episodeId !== activeEpisodeIdRef.current) return;
      persistProgress(playerSources.episodeId, current, duration);
    },
    [playerSources, persistProgress]
  );

  const onEnded = useCallback(() => {
    if (!playerSources || playerSources.episodeId !== activeEpisodeIdRef.current) return;
    persistProgress(playerSources.episodeId, 1000, 1000, { forceFinished: true, bypassThrottle: true });
    lastProgressRef.current = null;
    const ctx = getNextEpisode(details, playerSources.episodeId, playerSources.episodeId === "film");
    if (ctx.nextEp) switchEpisode(ctx.nextEp.ep.ID);
  }, [details, playerSources, persistProgress, switchEpisode]);

  // A server navigation (direct link, back/forward handled by the router) can
  // still hand us a new episode id. Mirror it locally without pushing again.
  useEffect(() => {
    if (propEpisodeRef.current === episodeId) return;
    propEpisodeRef.current = episodeId;
    switchEpisode(episodeId, "none");
  }, [episodeId, switchEpisode]);

  // Resume point for the visible/active episode.
  useEffect(() => {
    const h = getHistoryEntry(details.ID);
    queueMicrotask(() => {
      setStartAt(h && h.episodeId === activeEpisodeId && h.progress > 0 ? h.progress : 0);
    });
  }, [details.ID, activeEpisodeId]);

  // The address bar is authoritative on mount. History entries created with
  // pushState reuse the RSC payload of the page they replaced, so a remount can
  // otherwise restore an older episodeId prop than the URL says.
  useEffect(() => {
    const segments = window.location.pathname.split("/").filter(Boolean);
    if (segments[0] !== "izle" || segments.length < 3) return;
    let pathAnimeId: string;
    let pathEpisodeId: string;
    try {
      pathAnimeId = decodeURIComponent(segments[1]);
      pathEpisodeId = decodeURIComponent(segments[2]);
    } catch {
      return;
    }
    if (pathAnimeId !== details.ID) return;
    queueMicrotask(() => switchEpisode(pathEpisodeId, "none"));
  }, [details.ID, switchEpisode]);

  // Browser back/forward: mirror the URL into local state even when the App
  // Router has not re-rendered the page for this history entry.
  useEffect(() => {
    const handlePopState = () => {
      const segments = window.location.pathname.split("/").filter(Boolean);
      if (segments[0] !== "izle" || segments.length < 3) return;
      let pathAnimeId: string;
      let pathEpisodeId: string;
      try {
        pathAnimeId = decodeURIComponent(segments[1]);
        pathEpisodeId = decodeURIComponent(segments[2]);
      } catch {
        return;
      }
      if (pathAnimeId !== details.ID) return;
      switchEpisode(pathEpisodeId, "none");
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [details.ID, switchEpisode]);

  useEffect(() => {
    const requestedEpisodeId = activeEpisodeId;
    queueMicrotask(() => {
      if (activeEpisodeIdRef.current === requestedEpisodeId) {
        setState({ status: "loading" });
      }
    });
    const ctrl = new AbortController();
    (async () => {
      if (!Number.isFinite(epNum) || !Number.isFinite(seasonNum)) {
        setState({
          status: "error",
          message: t("watch.episodeNumberMissing"),
        });
        return;
      }
      try {
        const res = await fetch(
          `/api/anizium/episode?animeId=${encodeURIComponent(animeId)}&season=${seasonNum}&episode=${epNum}`,
          { signal: ctrl.signal, cache: "no-store" }
        );
        const json = await res.json();
        if (ctrl.signal.aborted || activeEpisodeIdRef.current !== requestedEpisodeId) return;
        if (!res.ok || json.success === false) {
          setState({
            status: "error",
            message: json.error ?? t("watch.sourceNotFound"),
          });
          return;
        }
        const groups: SourceGroup[] = (json.groups ?? []).filter(
          (g: SourceGroup) => g.items && g.items.length > 0
        );
        const ready: ReadySources = {
          episodeId: requestedEpisodeId,
          groups,
          subtitles: json.subtitles ?? [],
          content: json.content ?? null,
        };
        setPlayerSources(ready);
        setState({ status: "ready", ...ready });
      } catch (e: unknown) {
        if ((e as { name?: string })?.name === "AbortError") return;
        if (activeEpisodeIdRef.current !== requestedEpisodeId) return;
        setState({
          status: "error",
          message: (e as Error).message ?? t("watch.unexpectedError"),
        });
      }
    })();
    return () => ctrl.abort();
  }, [animeId, activeEpisodeId, seasonNum, epNum, t, reloadNonce]);

  // Bölüm açıldığında intro şarkısını sunucudan sorgula/tara (bekletmeden arka planda)
  useEffect(() => {
    if (!animeId || !activeEpisodeId) return;
    const requestedEpisodeId = activeEpisodeId;
    const ctrl = new AbortController();
    (async () => {
      try {
        const sp = new URLSearchParams({
          animeId,
          episodeId: requestedEpisodeId,
        });
        if (details.name) sp.set("animeName", details.name);
        if (Number.isFinite(seasonNum)) sp.set("season", String(seasonNum));
        if (Number.isFinite(epNum)) sp.set("episode", String(epNum));

        const res = await fetch(`/api/anime/intro-song?${sp.toString()}`, {
          signal: ctrl.signal,
        });
        const data = await res.json();
        if (ctrl.signal.aborted || activeEpisodeIdRef.current !== requestedEpisodeId) return;
        if (data.success && data.found && data.song) {
          setIntroSong({ episodeId: requestedEpisodeId, data: data.song });
        } else {
          setIntroSong((prev) => (prev?.episodeId === requestedEpisodeId ? null : prev));
        }
      } catch (e: unknown) {
        if ((e as { name?: string })?.name === "AbortError") return;
        console.warn("[IntroSong] Fetch error:", e);
      }
    })();

    return () => ctrl.abort();
  }, [animeId, activeEpisodeId, seasonNum, epNum, details.name]);

  // Bölüm açıldığında özet (recap) zamanlarını anime-skip'ten çek
  useEffect(() => {
    if (!details.name || !Number.isFinite(epNum)) return;
    const requestedEpisodeId = activeEpisodeId;
    const ctrl = new AbortController();
    (async () => {
      try {
        const res = await getRecapForEpisode(details.name, epNum, ctrl.signal);
        if (ctrl.signal.aborted || activeEpisodeIdRef.current !== requestedEpisodeId) return;
        setRecap((prev) => (res ? { episodeId: requestedEpisodeId, data: res } : prev?.episodeId === requestedEpisodeId ? null : prev));
      } catch (e: unknown) {
        if ((e as { name?: string })?.name === "AbortError") return;
        console.warn("[Recap] Fetch error:", e);
      }
    })();

    return () => ctrl.abort();
  }, [details.name, epNum, activeEpisodeId]);

  // Real-time: şu an izlediğini takipçilerine yay
  usePublishActivity({
    kind: "watching",
    animeId: details.ID,
    animeTitle: details.name,
    episode:
      typeof currentEp?.number === "number"
        ? currentEp.number
        : currentEp?.number
        ? Number(currentEp.number)
        : null,
    episodeId: currentEp?.ID ?? null,
    roomId: null,
  });

  const playerEpisode = playerContext?.currentEp ?? null;
  const playerNextEp = playerContext?.nextEp ?? null;
  const playerIntroSong =
    introSong && introSong.episodeId === playerSources?.episodeId ? introSong.data : null;
  const playerRecap =
    recap && recap.episodeId === playerSources?.episodeId ? recap.data : null;
  const hasCurrentSources = state.status === "ready" && state.episodeId === activeEpisodeId;
  const isSwitching =
    !!playerSources && state.status === "loading" && playerSources.episodeId !== activeEpisodeId;
  const switchError =
    !!playerSources && state.status === "error" && playerSources.episodeId !== activeEpisodeId;
  const switchErrorMessage = state.status === "error" ? state.message : "";
  const statusOverlay = isSwitching ? (
    <div role="status" className="flex flex-col items-center gap-3">
      <Loader2 className="h-8 w-8 animate-spin" />
      <p className="text-sm font-medium">{t("watch.loadingEpisode")}</p>
    </div>
  ) : switchError ? (
    <div role="alert" className="flex flex-col items-center gap-3">
      <p className="text-sm font-medium">{t("watch.sourceLoadFailed")}</p>
      <p className="max-w-md text-xs text-white/80">{switchErrorMessage}</p>
      <button
        type="button"
        onClick={() => setReloadNonce((n) => n + 1)}
        className="rounded-lg bg-[var(--primary)] px-5 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] transition-opacity hover:opacity-90"
      >
        {t("watch.retry")}
      </button>
    </div>
  ) : null;

  return (
    <div className="watch-page-shell mx-auto max-w-7xl px-4 sm:px-6 py-6 overscroll-contain">
      <div className="mb-4 flex items-center justify-between">
        <Link
          href={`/anime/${encodeURIComponent(details.ID)}`}
          className="inline-flex items-center gap-1.5 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] min-h-[44px]"
        >
          <ArrowLeft className="h-4 w-4" /> {details.name}
        </Link>
        <div className="hidden sm:flex items-center gap-2">
          {prevEp && (
            <button
              type="button"
              onClick={() => switchEpisode(prevEp.ep.ID)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs hover:bg-[var(--muted)] min-h-[44px]"
            >
              <SkipBack className="h-3.5 w-3.5" /> {t("watch.previousEpisode")}
            </button>
          )}
          {nextEp && (
            <button
              type="button"
              onClick={() => switchEpisode(nextEp.ep.ID)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs hover:bg-[var(--muted)] min-h-[44px]"
            >
              {t("watch.nextEpisode")} <SkipForward className="h-3.5 w-3.5" />
            </button>
          )}
          {currentEp && (
            <WatchTogetherButton
              animeId={details.ID}
              animeName={details.name}
              episodeId={currentEp.ID}
              episodeName={currentEp.name}
              poster={details.poster ?? details.details_banner ?? null}
            />
          )}
          {currentEp && hasCurrentSources && state.status === "ready" && (
            <DownloadButton
              animeId={details.ID}
              animeName={details.name}
              poster={details.poster ?? details.details_banner ?? null}
              episodeId={currentEp.ID}
              episodeName={currentEp.name}
              episodeNumber={
                typeof currentEp.number === "number"
                  ? currentEp.number
                  : currentEp.number
                  ? Number(currentEp.number)
                  : null
              }
              seasonNumber={
                typeof currentSeason?.number === "number"
                  ? currentSeason.number
                  : currentSeason?.number
                  ? Number(currentSeason.number)
                  : null
              }
              groups={state.groups}
              subtitles={state.subtitles}
            />
          )}
        </div>

      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6">
        <div>
          <div className="watch-player-frame">
            {!playerSources && state.status === "loading" && (
              <div className="aspect-video w-full rounded-xl bg-[var(--muted)] skeleton" />
            )}
            {!playerSources && state.status === "error" && (
              <div className="aspect-video w-full rounded-xl border border-[var(--border)] bg-[var(--card)] flex items-center justify-center text-center p-6">
                <div>
                  <p className="text-[var(--foreground)] font-semibold">
                    {t("watch.sourceLoadFailed")}
                  </p>
                  <p className="mt-1 text-sm text-[var(--muted-foreground)] max-w-md">
                    {state.message}
                  </p>
                  <button
                    type="button"
                    onClick={() => setReloadNonce((n) => n + 1)}
                    className="mt-3 rounded-lg bg-[var(--primary)] px-5 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] transition-opacity hover:opacity-90"
                  >
                    {t("watch.retry")}
                  </button>
                </div>
              </div>
            )}
            {playerSources && (
              <AnimePlayer
                mediaKey={`${details.ID}:${playerSources.episodeId}`}
                groups={playerSources.groups}
                subtitles={playerSources.subtitles}
                poster={playerEpisode?.banner_link ?? details.details_banner ?? null}
                title={`${details.name} — ${playerEpisode?.name ?? ""}`}
                startAt={startAt}
                onTimeUpdate={onTU}
                onEnded={onEnded}
                introStart={parseTimeCode(playerSources.content?.opening?.start)}
                introEnd={parseTimeCode(playerSources.content?.opening?.end)}
                recapStart={playerRecap?.recapStart}
                recapEnd={playerRecap?.recapEnd}
                introSong={playerIntroSong}
                outroStart={parseTimeCode(playerSources.content?.next_episode)}
                nextEpisodeHref={
                  playerNextEp ? watchPath(details.ID, playerNextEp.ep.ID) : null
                }
                onNextEpisode={
                  playerNextEp ? () => switchEpisode(playerNextEp.ep.ID) : undefined
                }
                statusOverlay={statusOverlay}
                suspended={isSwitching || switchError}
              />
            )}
          </div>

          <div className="mt-4">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">
                {currentEp?.name ?? t("watch.episodeShort")}
              </h1>
              {currentEp?.filler && <FillerBadge className="text-[11px]" />}
            </div>
            <p className="text-sm text-[var(--muted-foreground)]">
              {currentSeason?.name}
              {currentEp?.number
                ? ` · ${t("watch.episodeLabel", { number: currentEp.number })}`
                : ""}
              {startAt > 5 && (
                <span className="ml-2 inline-block rounded-full bg-[var(--primary)]/10 px-2 py-0.5 text-[11px] text-[var(--primary)]">
                  {t("watch.resumeFrom", { time: formatDuration(startAt) })}
                </span>
              )}
            </p>
            {currentEp?.overview && (
              <p className="mt-3 text-sm text-[var(--muted-foreground)] max-w-3xl leading-relaxed">
                {currentEp.overview}
              </p>
            )}

            {/* Mobile episode actions */}
            {(prevEp || nextEp || currentEp) && (
              <div className="mt-4 flex flex-col gap-3 sm:hidden">
                {currentEp && (
                  <WatchTogetherButton
                    animeId={details.ID}
                    animeName={details.name}
                    episodeId={currentEp.ID}
                    episodeName={currentEp.name}
                    poster={details.poster ?? details.details_banner ?? null}
                    className="w-full justify-center"
                  />
                )}
                {currentEp && hasCurrentSources && state.status === "ready" && (
                  <DownloadButton
                    animeId={details.ID}
                    animeName={details.name}
                    poster={details.poster ?? details.details_banner ?? null}
                    episodeId={currentEp.ID}
                    episodeName={currentEp.name}
                    episodeNumber={
                      typeof currentEp.number === "number"
                        ? currentEp.number
                        : currentEp.number
                        ? Number(currentEp.number)
                        : null
                    }
                    seasonNumber={
                      typeof currentSeason?.number === "number"
                        ? currentSeason.number
                        : currentSeason?.number
                        ? Number(currentSeason.number)
                        : null
                    }
                    groups={state.groups}
                    subtitles={state.subtitles}
                    className="w-full justify-center"
                  />
                )}
                {(prevEp || nextEp) && (
                  <div className="flex items-center gap-2">
                    {prevEp && (
                      <button
                        type="button"
                        onClick={() => switchEpisode(prevEp.ep.ID)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] py-2.5 text-xs font-medium min-h-[44px]"
                      >
                        <SkipBack className="h-3.5 w-3.5" /> {t("watch.previousEpisode")}
                      </button>
                    )}
                    {nextEp && (
                      <button
                        type="button"
                        onClick={() => switchEpisode(nextEp.ep.ID)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] py-2.5 text-xs font-medium min-h-[44px]"
                      >
                        {t("watch.nextEpisode")} <SkipForward className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mt-8 border-t border-[var(--border)] pt-6">
            <CommentThread
              animeId={details.ID}
              episodeId={isMovie ? null : activeEpisodeId}
              heading={t(isMovie ? "comments.title" : "watch.episodeComments")}
            />
          </div>
        </div>

        {/* Episode list sidebar — desktop */}
        <aside className="hidden lg:block lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto no-scrollbar">
          <h3 className="mb-3 text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide">
            {currentSeason?.name ?? t("watch.episodes")}
          </h3>
          <EpisodeList
            animeId={details.ID}
            episodes={currentSeason?.episodes ?? []}
            activeEpisodeId={activeEpisodeId}
            upcomingEpisode={shouldShowUpcoming ? upcomingEpisode : null}
            variant="sidebar"
            onSelect={switchEpisode}
          />
        </aside>
      </div>
    </div>
  );
}
