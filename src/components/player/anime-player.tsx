"use client";
import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/video.css";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { ClipEditor } from "./clip-editor";
import { useAuth } from "@/lib/auth/context";
import {
  isTrackCaptionKind,
  MediaPlayer,
  MediaProvider,
  Poster,
  Track,
  type MediaErrorDetail,
  type MediaPlayerInstance,
  type MediaTimeUpdateEventDetail,
  type TextTrack,
  type TextTrackListModeChangeEvent,
} from "@vidstack/react";
import { DefaultVideoLayout, defaultLayoutIcons } from "@vidstack/react/player/layouts/default";
import { SkipForward } from "lucide-react";
import type { SourceGroup, SubtitleData } from "@/lib/anizium/schemas";
import { useLocale } from "@/i18n";
import { TURKISH_TRANSLATIONS } from "./translations";
import { AudioTrackMenuItem, CaptionStyleSubmenu, QualityMenuItem } from "./player-menus";
import { useCaptionSettings } from "@/hooks/use-caption-settings";
import { buildCaptionCssVars } from "@/lib/storage/caption-settings";
import { toAniziumAssetProxyUrl } from "@/lib/anizium/asset-proxy";
import { cn } from "@/lib/utils";
import { MobileSeekOverlay } from "./mobile-seek-overlay";
import { GestureHint } from "./gesture-hint";
import { IntroSongBadge, type IntroSongData } from "./intro-song-badge";
import {
  PLAYER_PREFS_STORAGE_KEY,
  PLAYER_PREFS_CHANGE_EVENT,
  readPlayerPreferences,
  savePlayerPreferences,
  normalizePlayerPreferences,
  getPreferredQualityIndex,
  parseQualityHeight,
  type PreferredDubLanguage,
  type PreferredQuality,
} from "@/lib/storage/player-preferences";
import {
  normalizeSubtitleLabel,
  readSubtitleSelection,
  saveSubtitleSelection,
  type SavedSubtitleSelection,
} from "@/lib/storage/subtitle-preferences";
import { bindSpaceSpeedBoost } from "./space-speed-boost";

const AUDIO_STORAGE_KEY = "anizium-audio-track";
const VOLUME_STORAGE_KEY = "anizium-player-volume";
const MAX_STREAM_RETRIES = 4;
const STREAM_STALL_TIMEOUT_MS = 30_000;
const STREAM_STALL_CHECK_MS = 4_000;
const STREAM_RETRY_DELAYS_MS = [1_000, 3_000, 6_000, 10_000] as const;
const HEALTHY_PLAYBACK_RESET_MS = 30_000;

type Props = {
  groups: SourceGroup[];
  subtitles: SubtitleData[];
  poster?: string | null;
  title: string;
  startAt?: number;
  clipRange?: { start: number; end: number };
  clipTarget?: { animeId: string; episodeId: string };
  /**
   * Identity of the media currently loaded. When it changes the player keeps
   * its element (and any fullscreen session) but drops the previous episode's
   * resume point, retry counters and skip overlays.
   */
  mediaKey?: string;
  /** Stable series identity used to remember the viewer's subtitle choice. */
  seriesKey?: string;
  /** Rendered inside the player so it stays visible in fullscreen. */
  statusOverlay?: ReactNode;
  /** Pauses the outgoing media while the next episode's sources load. */
  suspended?: boolean;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onEnded?: () => void;
  onPlay?: () => void;
  onPause?: () => void;
  onSeeked?: (time: number) => void;
  onPlayerReady?: (player: MediaPlayerInstance) => void;
  storageKey?: string;
  introStart?: number | null;
  introEnd?: number | null;
  recapStart?: number | null;
  recapEnd?: number | null;
  introSong?: IntroSongData | null;
  outroStart?: number | null;
  nextEpisodeHref?: string | null;
  onNextEpisode?: () => void;
  overlayTopRight?: ReactNode;
  overlayPersistentTopRight?: ReactNode;
  overlayRightRail?: ReactNode;
  onFullscreenChange?: (fullscreen: boolean) => void;
  onControlsVisibilityChange?: (visible: boolean) => void;
};

type QualityVariant = {
  url: string;
  quality?: number;
  type?: string;
};

type AudioTrack = {
  id: string;
  label: string;
  variants: QualityVariant[];
};

function groupLabel(g: SourceGroup, index: number): string {
  const raw = (g.name ?? g.group ?? g.platform ?? "").trim();
  if (raw) return raw;
  return `Ses ${index + 1}`;
}

function normalizeLanguageName(name: string): string {
  return name.toLocaleLowerCase("tr");
}

function isTurkish(name: string): boolean {
  const lower = normalizeLanguageName(name);
  return lower.includes("tur") || lower.includes("türk") || /\btr\b/.test(lower);
}

function isEnglish(name: string): boolean {
  const lower = normalizeLanguageName(name);
  return lower.includes("eng") || lower.includes("ingiliz");
}

function isJapanese(name: string): boolean {
  const lower = normalizeLanguageName(name);
  return lower.includes("jap") || lower.includes("jpn") || lower.includes("japon");
}

function getSubtitleLanguage(name: string): string {
  if (isTurkish(name)) return "tr";
  if (isEnglish(name)) return "en";
  if (isJapanese(name)) return "ja";
  return "";
}

function getDubLanguageScore(label: string, preferred: PreferredDubLanguage): number {
  if (preferred === "tr" && isTurkish(label)) return 3;
  if (preferred === "en" && isEnglish(label)) return 3;
  if (preferred === "ja" && isJapanese(label)) return 3;
  if (isJapanese(label)) return 2;
  return 0;
}

function getInitialAudioTrackIndex(audioTracks: AudioTrack[], preferred: PreferredDubLanguage): number {
  if (audioTracks.length === 0) return 0;

  let bestIndex = 0;
  let bestScore = -1;

  for (const [index, track] of audioTracks.entries()) {
    const score = getDubLanguageScore(track.label, preferred);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }

  return bestScore > 0 ? bestIndex : 0;
}

function srtToVtt(srt: string): string {
  const body = srt
    .replace(/\r+/g, "")
    .replace(/^\uFEFF/, "")
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
  return `WEBVTT\n\n${body.trim()}\n`;
}

function isSrtLink(link: string): boolean {
  return /\.srt(\?|$)/i.test(link);
}

function pickSubtitleTrack(
  tracks: TextTrack[],
  saved: SavedSubtitleSelection | null
): TextTrack | null {
  if (saved?.kind === "track") {
    const savedLabel = normalizeSubtitleLabel(saved.label);
    const exact = tracks.find((track) => normalizeSubtitleLabel(track.label ?? "") === savedLabel);
    if (exact) return exact;

    if (saved.language) {
      const languageMatch = tracks.find((track) => {
        const language = (track.language ?? "").toLowerCase();
        return language === saved.language || language.startsWith(`${saved.language}-`);
      });
      if (languageMatch) return languageMatch;
    }
  }

  return tracks.find((track) => isTurkish(track.label ?? "")) ?? tracks[0] ?? null;
}

function applySubtitleSelection(player: MediaPlayerInstance, seriesKey?: string) {
  const tracks = player.textTracks.getByKind(["subtitles", "captions"]);
  if (tracks.length === 0) return;

  const saved = seriesKey ? readSubtitleSelection(seriesKey) : null;
  if (saved?.kind === "off") {
    for (const track of tracks) {
      if (track.mode === "showing") track.mode = "disabled";
    }
    return;
  }

  const target = pickSubtitleTrack(tracks, saved);
  if (!target) return;

  if (target.mode === "showing") {
    for (const track of tracks) {
      if (track !== target && track.mode === "showing") track.mode = "disabled";
    }
    return;
  }

  for (const track of tracks) {
    if (track !== target && track.mode === "showing") track.mode = "disabled";
  }
  target.mode = "showing";
}

function rememberSubtitleSelection(player: MediaPlayerInstance, seriesKey?: string) {
  if (!seriesKey) return;

  const selected = player.textTracks.selected;
  if (selected) {
    saveSubtitleSelection(seriesKey, {
      kind: "track",
      label: selected.label ?? "",
      language: selected.language ?? "",
    });
    return;
  }

  saveSubtitleSelection(seriesKey, { kind: "off" });
}

type MediaType =
  | "application/x-mpegurl"
  | "video/mp4"
  | "video/webm";

function detectType(link: string, type?: string | null): MediaType {
  if (type) {
    if (type.includes("mpegurl") || type.includes("m3u8") || type === "hls") return "application/x-mpegurl";
    if (type.includes("webm")) return "video/webm";
    if (type.includes("mp4")) return "video/mp4";
  }
  if (link.includes(".m3u8")) return "application/x-mpegurl";
  if (link.includes(".webm")) return "video/webm";
  return "video/mp4";
}

function withRetryParam(url: string, nonce: number): string {
  if (nonce <= 0) return url;
  const hashIdx = url.indexOf("#");
  const base = hashIdx >= 0 ? url.slice(0, hashIdx) : url;
  const hash = hashIdx >= 0 ? url.slice(hashIdx) : "";
  const separator = base.includes("?") ? "&" : "?";
  return `${base}${separator}_r=${nonce}${hash}`;
}

function attemptPlayerPlay(player: MediaPlayerInstance) {
  const playerLike = player as unknown as { play?: () => Promise<void> | void; muted?: boolean };

  try {
    const maybePromise = playerLike.play?.();
    if (maybePromise && typeof (maybePromise as Promise<void>).catch === "function") {
      (maybePromise as Promise<void>).catch(() => {
        try {
          playerLike.muted = true;
          void playerLike.play?.();
        } catch {}
      });
    }
  } catch {
    try {
      playerLike.muted = true;
      void playerLike.play?.();
    } catch {}
  }
}

export function AnimePlayer({
  groups,
  subtitles,
  poster,
  title,
  startAt,
  clipRange,
  clipTarget,
  mediaKey,
  seriesKey,
  statusOverlay,
  suspended,
  onTimeUpdate,
  onEnded,
  onPlay,
  onPause,
  onSeeked,
  onPlayerReady,
  introStart,
  introEnd,
  recapStart,
  recapEnd,
  introSong,
  outroStart,
  nextEpisodeHref,
  onNextEpisode,
  overlayTopRight,
  overlayPersistentTopRight,
  overlayRightRail,
  onFullscreenChange,
  onControlsVisibilityChange,
}: Props) {
  const { t, locale } = useLocale();
  const router = useRouter();
  const playerRef = useRef<MediaPlayerInstance | null>(null);
  const seededRef = useRef(false);
  const readyFiredRef = useRef(false);
  const autoplayAttemptedRef = useRef(false);
  const overlayControlsTimerRef = useRef<number | null>(null);
  const orientationLockedRef = useRef(false);
  const outroTimerRef = useRef<number | null>(null);
  const outroStartRef = useRef<number | null>(null);
  const introTimerRef = useRef<number | null>(null);
  const introStartRef = useRef<number | null>(null);
  const introSongFadeTimerRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const stallTimerRef = useRef<number | null>(null);
  const stallSampleRef = useRef<{ time: number; buffered: number; at: number } | null>(null);
  const healthyTimerRef = useRef<number | null>(null);
  const retryCountRef = useRef(0);
  const startCutRef = useRef<{ from: number; to: number } | null>(null);
  // One startup-seek resolver owns every currentTime write made for a resume
  // point or the Anizium bumper gap. The generation counter makes the "skip
  // once per source load" rule explicit, so retries never seek in a loop.
  const startupSeekGenRef = useRef(0);
  const startupSeekTargetRef = useRef<number | null>(null);
  const startupSettledRef = useRef(false);
  const startupCutAppliedGenRef = useRef(-1);
  const lastSeekTargetRef = useRef<number | null>(null);
  const [retryState, setRetryState] = useState<{ url: string | null; count: number }>({
    url: null,
    count: 0,
  });
  const [streamErrorUrl, setStreamErrorUrl] = useState<string | null>(null);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const clearStallTimer = useCallback(() => {
    if (stallTimerRef.current !== null) {
      window.clearInterval(stallTimerRef.current);
      stallTimerRef.current = null;
    }
    stallSampleRef.current = null;
  }, []);

  const clearHealthyTimer = useCallback(() => {
    if (healthyTimerRef.current !== null) {
      window.clearTimeout(healthyTimerRef.current);
      healthyTimerRef.current = null;
    }
  }, []);

  const [showIntroSkip, setShowIntroSkip] = useState(false);
  const [showRecapSkip, setShowRecapSkip] = useState(false);
  const [showIntroSong, setShowIntroSong] = useState(false);
  const [isIntroSongFadingOut, setIsIntroSongFadingOut] = useState(false);
  const [showOutroSkip, setShowOutroSkip] = useState(false);
  const [introProgress, setIntroProgress] = useState(0);
  const [outroProgress, setOutroProgress] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isTouchDevice] = useState(
    () => typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0)
  );

  const audioTracks = useMemo<AudioTrack[]>(() => {
    const labelCounts = new Map<string, number>();
    return groups
      .map((g, i) => {
        const variants: QualityVariant[] = (g.items ?? [])
          .filter((s) => !!s.link)
          .map((s) => ({
            url: s.link,
            quality: parseQualityHeight(s.quality),
            type: s.type ?? g.type ?? undefined,
          }))
          .sort((a, b) => (b.quality ?? 0) - (a.quality ?? 0));
        let label = groupLabel(g, i);
        const seen = labelCounts.get(label) ?? 0;
        labelCounts.set(label, seen + 1);
        if (seen > 0) label = `${label} ${seen + 1}`;
        return { id: `${i}`, label, variants };
      })
      .filter((t) => t.variants.length > 0);
  }, [groups]);

  const { user } = useAuth();
  const [playerPrefs, setPlayerPrefs] = useState(readPlayerPreferences);
  const [spaceSpeedBoost, setSpaceSpeedBoost] = useState(false);
  const [selectedAudio, setSelectedAudio] = useState<number | null>(null);
  const [selectedQuality, setSelectedQuality] = useState<{ url: string; preference: PreferredQuality } | null>(null);
  const [volume, setVolume] = useState(() => {
    if (typeof window === "undefined") return 1;
    const saved = localStorage.getItem(VOLUME_STORAGE_KEY);
    return saved ? Number(saved) : 1;
  });
  const activeAudio = useMemo(() => {
    if (selectedAudio != null && selectedAudio >= 0 && selectedAudio < audioTracks.length) return selectedAudio;

    return getInitialAudioTrackIndex(audioTracks, playerPrefs.defaultDubLanguage);
  }, [audioTracks, playerPrefs.defaultDubLanguage, selectedAudio]);

  const currentTrack = audioTracks[activeAudio];
  const activeIdx = useMemo(() => {
    const variants = currentTrack?.variants ?? [];
    if (variants.length === 0) return 0;
    const manualIndex = selectedQuality?.preference === playerPrefs.defaultQuality
      ? variants.findIndex((variant) => variant.url === selectedQuality.url)
      : -1;
    if (manualIndex >= 0) return manualIndex;
    return getPreferredQualityIndex(variants, playerPrefs.defaultQuality);
  }, [currentTrack, playerPrefs.defaultQuality, selectedQuality]);
  const active = currentTrack?.variants[activeIdx];
  const retryNonce = retryState.url === active?.url ? retryState.count : 0;
  const streamError = !!active?.url && streamErrorUrl === active.url;
  const resumeFromRef = useRef<number | null>(null);
  const mediaKeyRef = useRef(mediaKey);
  const { settings, update: updateCaption, reset: resetCaption } = useCaptionSettings();
  const [resolvedSubtitles, setResolvedSubtitles] = useState<SubtitleData[]>(subtitles);

  // SRT formundaki altyazıları client-side VTT'ye çevir ve Blob URL'ine map'le.
  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];
    (async () => {
      const resolved = await Promise.all(
        subtitles.map(async (sub) => {
          const link = toAniziumAssetProxyUrl(sub.link);
          if (!isSrtLink(link)) return { ...sub, link };
          try {
            const res = await fetch(link);
            if (!res.ok) return sub;
            const text = await res.text();
            const vtt = srtToVtt(text);
            const blob = new Blob([vtt], { type: "text/vtt" });
            const url = URL.createObjectURL(blob);
            createdUrls.push(url);
            return { ...sub, link: url };
          } catch {
            return sub;
          }
        })
      );
      if (!cancelled) setResolvedSubtitles(resolved);
    })();
    return () => {
      cancelled = true;
      for (const u of createdUrls) URL.revokeObjectURL(u);
    };
  }, [subtitles]);

  useEffect(() => {
    const syncPrefs = () => {
      const p = playerRef.current;
      if (p && p.currentTime > 0) resumeFromRef.current = p.currentTime;
      setPlayerPrefs(readPlayerPreferences());
    };
    syncPrefs();
    window.addEventListener("storage", syncPrefs);
    window.addEventListener(PLAYER_PREFS_CHANGE_EVENT, syncPrefs);
    return () => {
      window.removeEventListener("storage", syncPrefs);
      window.removeEventListener(PLAYER_PREFS_CHANGE_EVENT, syncPrefs);
    };
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    // Playback is local-first; settings saves already update this cache and the account.
    try {
      if (localStorage.getItem(PLAYER_PREFS_STORAGE_KEY)) return;
    } catch { return; }
    let cancelled = false;
    let locallyChanged = false;
    const markChanged = () => { locallyChanged = true; };
    window.addEventListener(PLAYER_PREFS_CHANGE_EVENT, markChanged);
    window.addEventListener("storage", markChanged);
    void fetch("/api/preferences", { cache: "no-store" })
      .then((res) => res.ok ? res.json() : null)
      .then((data) => {
        if (!cancelled && !locallyChanged && data?.preferences) {
          savePlayerPreferences(normalizePlayerPreferences(data.preferences));
        }
      }).catch(() => {});
    return () => {
      cancelled = true;
      window.removeEventListener(PLAYER_PREFS_CHANGE_EVENT, markChanged);
      window.removeEventListener("storage", markChanged);
    };
  }, [user?.id]);

  useEffect(() => {
    const p = playerRef.current;
    if (!p?.el) return;
    return bindSpaceSpeedBoost(p.el, p, playerPrefs.holdSpaceToSpeedUp, setSpaceSpeedBoost);
  }, [active?.url, playerPrefs.holdSpaceToSpeedUp]);

  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    let applied = false;
    const applyQuality = () => {
      const qualities = p.qualities.toArray();
      if (applied || !p.state.canPlay || qualities.length === 0 || p.qualities.readonly) return;
      applied = true;
      if (playerPrefs.defaultQuality === "auto") {
        p.qualities.autoSelect();
      } else {
        const index = getPreferredQualityIndex(qualities.map((quality) => ({ quality: quality.height })), playerPrefs.defaultQuality);
        qualities[index].selected = true;
      }
    };
    const resetQuality = () => { applied = false; };
    p.addEventListener("source-change", resetQuality);
    p.addEventListener("can-play", applyQuality);
    // Already-loaded sources also need to react to a changed preference.
    const timer = window.setTimeout(applyQuality, 0);
    return () => {
      window.clearTimeout(timer);
      p.removeEventListener("source-change", resetQuality);
      p.removeEventListener("can-play", applyQuality);
    };
  }, [active?.url, playerPrefs.defaultQuality]);

  useEffect(() => {
    seededRef.current = false;
    autoplayAttemptedRef.current = false;
    retryCountRef.current = 0;
    clearRetryTimer();
    clearStallTimer();
    clearHealthyTimer();
  }, [active?.url, clearRetryTimer, clearStallTimer, clearHealthyTimer]);

  // A different episode must start from its own history point, never inherit
  // the previous episode's playback position (quality/audio switches keep the
  // same mediaKey and still resume through resumeFromRef).
  useEffect(() => {
    if (mediaKeyRef.current === mediaKey) return;
    mediaKeyRef.current = mediaKey;
    resumeFromRef.current = null;
    seededRef.current = false;
    autoplayAttemptedRef.current = false;
    retryCountRef.current = 0;
    lastSeekTargetRef.current = null;
    clearRetryTimer();
    clearStallTimer();
    clearHealthyTimer();
    setStreamErrorUrl(null);
    setRetryState({ url: null, count: 0 });
    setShowIntroSkip(false);
    setShowRecapSkip(false);
    setShowOutroSkip(false);
    setShowIntroSong(false);
    setIsIntroSongFadingOut(false);
    setIntroProgress(0);
    setOutroProgress(0);
    setSelectedAudio(null);
    setSelectedQuality(null);
  }, [mediaKey, clearRetryTimer, clearStallTimer, clearHealthyTimer]);

  useEffect(() => {
    const p = playerRef.current;
    if (!p || !suspended) return;
    if (!p.paused) p.pause();
  }, [suspended]);

  useEffect(() => {
    startupSeekGenRef.current += 1;
    startupCutAppliedGenRef.current = -1;
    startupSettledRef.current = false;
    startupSeekTargetRef.current = null;
    lastSeekTargetRef.current = null;
    startCutRef.current = null;
    const url = active?.url;
    if (clipRange || !url || !/\.(mp4|m4v|webm)(?:[?#]|$)/i.test(url)) return;
    let cancelled = false;
    fetch(`/api/anizium/start-cut?url=${encodeURIComponent(url)}&v=3`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const cut = data?.cut;
        if (cut && Number.isFinite(cut.from) && Number.isFinite(cut.to) && cut.to > cut.from) {
          startCutRef.current = { from: cut.from, to: cut.to };
          // The cut can arrive while the player is paused (or already past the
          // gap): resolve immediately instead of waiting for a time update.
          resolveStartupSeek();
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // `resolveStartupSeek` only reads refs, so it must not re-run this fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.url, clipRange]);

  useEffect(() => {
    return () => {
      clearRetryTimer();
      clearStallTimer();
      clearHealthyTimer();
    };
  }, [clearRetryTimer, clearStallTimer, clearHealthyTimer]);

  useEffect(() => {
    if (!showOutroSkip || (!nextEpisodeHref && !onNextEpisode)) {
      if (outroTimerRef.current) {
        window.clearInterval(outroTimerRef.current);
        outroTimerRef.current = null;
      }
      outroStartRef.current = null;
      queueMicrotask(() => {
        setOutroProgress(0);
      });
      return;
    }

    if (outroTimerRef.current) return;

    const totalMs = 6000;
    const startedAt = Date.now();
    outroStartRef.current = startedAt;
    queueMicrotask(() => {
      setOutroProgress(0);
    });

    outroTimerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const progress = Math.min(1, elapsed / totalMs);
      setOutroProgress(progress);
      if (elapsed >= totalMs) {
        if (outroTimerRef.current) {
          window.clearInterval(outroTimerRef.current);
          outroTimerRef.current = null;
        }
        outroStartRef.current = null;
        setOutroProgress(1);
        window.setTimeout(() => {
          if (onNextEpisode) {
            onNextEpisode();
          } else if (nextEpisodeHref) {
            router.push(nextEpisodeHref);
          }
        }, 120);
      }
    }, 100);

    return () => {
      if (outroTimerRef.current) {
        window.clearInterval(outroTimerRef.current);
        outroTimerRef.current = null;
      }
      outroStartRef.current = null;
    };
  }, [showOutroSkip, nextEpisodeHref, onNextEpisode, router]);

  const cancelOutroAutoAdvance = useCallback(() => {
    if (outroTimerRef.current) {
      window.clearInterval(outroTimerRef.current);
      outroTimerRef.current = null;
    }
    outroStartRef.current = null;
    setOutroProgress(0);
  }, []);

  const focusPlayer = useCallback(() => {
    const el = playerRef.current?.el;
    if (!el) return;

    requestAnimationFrame(() => {
      try {
        el.focus({ preventScroll: true });
      } catch {
        el.focus();
      }
    });
  }, []);

  const skipIntro = useCallback(() => {
    const p = playerRef.current;
    if (p && introEnd != null) {
      cancelOutroAutoAdvance();
      if (introTimerRef.current) {
        window.clearInterval(introTimerRef.current);
        introTimerRef.current = null;
      }
      introStartRef.current = null;
      p.currentTime = introEnd;
      setIntroProgress(0);
      setShowIntroSkip(false);
      focusPlayer();
    }
  }, [cancelOutroAutoAdvance, focusPlayer, introEnd]);

  const skipRecap = useCallback(() => {
    const p = playerRef.current;
    if (p && recapEnd != null) {
      cancelOutroAutoAdvance();
      p.currentTime = recapEnd;
      setShowRecapSkip(false);
      focusPlayer();
    }
  }, [cancelOutroAutoAdvance, focusPlayer, recapEnd]);

  useEffect(() => {
    if (!showIntroSkip || !playerPrefs.autoSkipIntro || introEnd == null) {
      if (introTimerRef.current) {
        window.clearInterval(introTimerRef.current);
        introTimerRef.current = null;
      }
      introStartRef.current = null;
      queueMicrotask(() => {
        setIntroProgress(0);
      });
      return;
    }

    if (introTimerRef.current) return;

    const totalMs = 3000;
    const startedAt = Date.now();
    introStartRef.current = startedAt;
    queueMicrotask(() => {
      setIntroProgress(0);
    });

    introTimerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const progress = Math.min(1, elapsed / totalMs);
      setIntroProgress(progress);
      if (elapsed >= totalMs) {
        if (introTimerRef.current) {
          window.clearInterval(introTimerRef.current);
          introTimerRef.current = null;
        }
        introStartRef.current = null;
        setIntroProgress(1);
        window.setTimeout(() => {
          skipIntro();
        }, 200);
      }
    }, 100);

    return () => {
      if (introTimerRef.current) {
        window.clearInterval(introTimerRef.current);
        introTimerRef.current = null;
      }
      introStartRef.current = null;
    };
  }, [introEnd, playerPrefs.autoSkipIntro, showIntroSkip, skipIntro]);

  useEffect(() => {
    return () => {
      if (outroTimerRef.current) {
        window.clearInterval(outroTimerRef.current);
        outroTimerRef.current = null;
      }
      if (introTimerRef.current) {
        window.clearInterval(introTimerRef.current);
        introTimerRef.current = null;
      }
      if (overlayControlsTimerRef.current) {
        window.clearTimeout(overlayControlsTimerRef.current);
        overlayControlsTimerRef.current = null;
      }
      if (introSongFadeTimerRef.current) {
        window.clearTimeout(introSongFadeTimerRef.current);
        introSongFadeTimerRef.current = null;
      }
    };
  }, []);

  function changeQuality(idx: number) {
    if (idx === activeIdx) return;
    cancelOutroAutoAdvance();
    const p = playerRef.current;
    if (p) resumeFromRef.current = p.currentTime;
    const chosenVariant = currentTrack?.variants[idx];
    if (!chosenVariant) return;
    const preferred = normalizePlayerPreferences({ defaultQuality: chosenVariant.quality }).defaultQuality;
    setSelectedQuality({ url: chosenVariant.url, preference: preferred });
    setPlayerPrefs(savePlayerPreferences({ defaultQuality: preferred }));
    void fetch("/api/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ defaultQuality: preferred }),
    }).catch(() => {});
  }

  function changeAudio(idx: number) {
    if (idx === activeAudio) return;
    cancelOutroAutoAdvance();
    const p = playerRef.current;
    if (p) resumeFromRef.current = p.currentTime;
    const nextTrack = audioTracks[idx];
    localStorage.setItem(AUDIO_STORAGE_KEY, String(idx));
    setSelectedAudio(idx);
    setSelectedQuality(null);
    if (nextTrack) {
      const lang = isTurkish(nextTrack.label) ? "tr" : isEnglish(nextTrack.label) ? "en" : "ja";
      try {
        setPlayerPrefs(savePlayerPreferences({ defaultDubLanguage: lang }));
        fetch("/api/preferences", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ defaultDubLanguage: lang }),
        }).catch(() => {});
      } catch {}
    }
  }

  /** A target too close to the tail cannot be seeked safely; null means "skip it". */
  function safeSeekTarget(target: number | null): number | null {
    if (target == null || !Number.isFinite(target) || target <= 0) return null;
    const duration = playerRef.current?.state.duration ?? NaN;
    if (Number.isFinite(duration) && duration > 0) {
      const limit = duration - 5;
      if (limit <= 0 || target >= limit) return null;
    }
    return target;
  }

  function startCutSeekTarget(cut: { from: number; to: number }): number | null {
    return safeSeekTarget(cut.to + 0.05);
  }

  function performStartupSeek(target: number) {
    const p = playerRef.current;
    if (!p) return;
    lastSeekTargetRef.current = target;
    p.currentTime = target;
  }

  /**
   * The single startup-seek resolver, used by can-play, by the start-cut
   * response and by every time update. It only ever moves forward out of the
   * bumper gap and settles at most once per source load.
   */
  function resolveStartupSeek(current?: number | null) {
    const p = playerRef.current;
    const cut = startCutRef.current;
    if (!p || !cut) return;
    const gen = startupSeekGenRef.current;
    if (startupCutAppliedGenRef.current === gen) return;

    const now = current ?? (startupSettledRef.current ? p.currentTime : null);
    const pending = startupSeekTargetRef.current;
    const insideGap = (value: number | null) =>
      value != null && value >= cut.from && value < cut.to;

    // Already beyond the bumper: record it as handled and never rewind.
    if (now != null && now >= cut.to) {
      startupCutAppliedGenRef.current = gen;
      startupSeekTargetRef.current = null;
      return;
    }

    if (!insideGap(now) && !insideGap(pending)) return;

    startupCutAppliedGenRef.current = gen;
    startupSeekTargetRef.current = null;
    const target = startCutSeekTarget(cut);
    if (target != null) performStartupSeek(target);
  }

  function reloadSource() {
    const p = playerRef.current;
    if (p) {
      const time = p.currentTime;
      if (Number.isFinite(time) && time > 1) resumeFromRef.current = time;
    }
    // A retry is a new source load. Re-arm the cut only when playback resumes
    // at or before the end of the gap; a resume beyond it must not rewind.
    startupSeekGenRef.current += 1;
    startupSettledRef.current = false;
    startupSeekTargetRef.current = null;
    lastSeekTargetRef.current = null;
    if (!startCutRef.current || resumeFromRef.current == null || resumeFromRef.current <= startCutRef.current.to) {
      startupCutAppliedGenRef.current = -1;
    }
    clearRetryTimer();
    clearStallTimer();
    clearHealthyTimer();
    seededRef.current = false;
    autoplayAttemptedRef.current = false;
    setStreamErrorUrl(null);
    setRetryState((prev) => {
      const url = active?.url ?? null;
      const count = prev.url === url ? prev.count : 0;
      return { url, count: count + 1 };
    });
  }

  function handleStreamFailure() {
    if (retryTimerRef.current !== null) return;
    clearHealthyTimer();

    if (retryCountRef.current >= MAX_STREAM_RETRIES) {
      setStreamErrorUrl(active?.url ?? null);
      return;
    }

    const attempt = retryCountRef.current;
    retryCountRef.current = attempt + 1;
    setStreamErrorUrl(null);
    const delay = STREAM_RETRY_DELAYS_MS[Math.min(attempt, STREAM_RETRY_DELAYS_MS.length - 1)];
    retryTimerRef.current = window.setTimeout(() => {
      retryTimerRef.current = null;
      reloadSource();
    }, delay);
  }

  function bufferedEndOf(p: NonNullable<typeof playerRef.current>) {
    try {
      const ranges = p.state.buffered;
      if (ranges && ranges.length > 0) return ranges.end(ranges.length - 1);
    } catch {}
    return 0;
  }

  function armStallTimer() {
    if (retryTimerRef.current !== null || streamError) return;
    const p = playerRef.current;
    if (!p || p.paused) return;
    if (stallTimerRef.current !== null) return;
    clearHealthyTimer();

    stallSampleRef.current = {
      time: p.currentTime,
      buffered: bufferedEndOf(p),
      at: Date.now(),
    };

    // Progress-aware stall detection: a slow stream that keeps buffering is not
    // a stall. Only fail when currentTime and buffered end both stop moving for
    // the whole timeout window.
    stallTimerRef.current = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) {
        clearStallTimer();
        return;
      }
      if (player.paused) {
        stallSampleRef.current = null;
        return;
      }

      const now = Date.now();
      const time = player.currentTime;
      const buffered = bufferedEndOf(player);
      const sample = stallSampleRef.current;

      if (!sample) {
        stallSampleRef.current = { time, buffered, at: now };
        return;
      }

      if (time > sample.time + 0.05 || buffered > sample.buffered + 0.05) {
        stallSampleRef.current = { time, buffered, at: now };
        return;
      }

      if (now - sample.at >= STREAM_STALL_TIMEOUT_MS) {
        clearStallTimer();
        handleStreamFailure();
      }
    }, STREAM_STALL_CHECK_MS);
  }

  function onPlaying() {
    clearStallTimer();
    clearHealthyTimer();
    healthyTimerRef.current = window.setTimeout(() => {
      healthyTimerRef.current = null;
      retryCountRef.current = 0;
      setStreamErrorUrl(null);
    }, HEALTHY_PLAYBACK_RESET_MS);
  }

  function onError(detail: MediaErrorDetail) {
    console.warn("[anime-player] media playback error", detail?.message ?? detail);
    // Upstream errors (429/404/403) will not recover by retrying immediately and
    // only amplify rate limits. Show the retry UI; stall recovery stays automatic.
    clearRetryTimer();
    clearHealthyTimer();
    retryCountRef.current = MAX_STREAM_RETRIES;
    setStreamErrorUrl(active?.url ?? null);
  }

  function onCanPlay() {
    clearStallTimer();
    const p = playerRef.current;
    if (!p) return;
    if (onPlayerReady && !readyFiredRef.current) {
      readyFiredRef.current = true;
      onPlayerReady(p);
    }
    if (seededRef.current) return;
    const desired = resumeFromRef.current ?? (startAt && startAt > 5 ? startAt : null);
    const cut = startCutRef.current;
    startupSettledRef.current = true;
    seededRef.current = true;
    resumeFromRef.current = null;

    if (desired != null && desired > 1) {
      const insideGap = cut != null && desired >= cut.from && desired < cut.to;
      if (insideGap && cut) {
        // A resume point inside the bumper gap skips it instead of showing it.
        startupSeekTargetRef.current = null;
        startupCutAppliedGenRef.current = startupSeekGenRef.current;
        const target = startCutSeekTarget(cut);
        if (target != null) performStartupSeek(target);
      } else {
        const target = safeSeekTarget(desired);
        if (target != null) performStartupSeek(target);
        // While the cut is still unknown keep the desired point, so the
        // resolver can move it out of the gap once detection answers.
        startupSeekTargetRef.current = cut ? null : desired;
      }
    } else {
      startupSeekTargetRef.current = null;
    }

    // A cached cut may already be known before the player became ready.
    resolveStartupSeek(p.currentTime);

    if (!clipRange && playerPrefs.autoPlay && !autoplayAttemptedRef.current) {
      autoplayAttemptedRef.current = true;
      queueMicrotask(() => {
        attemptPlayerPlay(p);
        focusPlayer();
      });
    }
  }

  function onTU(detail: MediaTimeUpdateEventDetail) {
    clearStallTimer();
    const t = detail.currentTime;
    // Run the cut resolver before the intro/outro bookkeeping: skipping the
    // bumper must never suppress those updates.
    resolveStartupSeek(t);
    // Intro skip visibility
    if (introStart != null && introEnd != null && introEnd > introStart) {
      setShowIntroSkip(t >= introStart && t < introEnd);

      // Intro song badge visibility & 3s fade-out
      if (introSong) {
        if (t >= introStart && t < introEnd) {
          if (introSongFadeTimerRef.current) {
            window.clearTimeout(introSongFadeTimerRef.current);
            introSongFadeTimerRef.current = null;
          }
          setShowIntroSong(true);
          setIsIntroSongFadingOut(false);
        } else if (t >= introEnd && t < introEnd + 3.5) {
          if (showIntroSong && !isIntroSongFadingOut) {
            setIsIntroSongFadingOut(true);
            if (!introSongFadeTimerRef.current) {
              introSongFadeTimerRef.current = window.setTimeout(() => {
                setShowIntroSong(false);
                setIsIntroSongFadingOut(false);
                introSongFadeTimerRef.current = null;
              }, 3000);
            }
          }
        } else {
          if (introSongFadeTimerRef.current) {
            window.clearTimeout(introSongFadeTimerRef.current);
            introSongFadeTimerRef.current = null;
          }
          setShowIntroSong(false);
          setIsIntroSongFadingOut(false);
        }
      }
    } else if (showIntroSong) {
      if (introSongFadeTimerRef.current) {
        window.clearTimeout(introSongFadeTimerRef.current);
        introSongFadeTimerRef.current = null;
      }
      setShowIntroSong(false);
      setIsIntroSongFadingOut(false);
    }
    // Recap skip visibility (özet başladığında en fazla 10 saniye görünsün)
    if (recapStart != null && recapEnd != null && recapEnd > recapStart) {
      const recapDisplayEnd = Math.min(recapEnd, recapStart + 10);
      setShowRecapSkip(t >= recapStart && t < recapDisplayEnd);
    } else {
      setShowRecapSkip(false);
    }
    // Outro skip visibility
    if (outroStart != null && outroStart > 0) {
      setShowOutroSkip(t >= outroStart);
    } else {
      setShowOutroSkip(false);
    }
    if (!onTimeUpdate) return;
    const d = playerRef.current?.state.duration ?? 0;
    onTimeUpdate(t, d);
  }

  function goNextEpisode() {
    cancelOutroAutoAdvance();
    if (onNextEpisode) {
      onNextEpisode();
      return;
    }
    if (nextEpisodeHref) {
      router.push(nextEpisodeHref);
    }
  }

  const introBarStyle = useMemo(() => ({ transform: `scaleX(${introProgress})` }), [introProgress]);
  const outroBarStyle = useMemo(() => ({ transform: `scaleX(${outroProgress})` }), [outroProgress]);

  const hideOverlayControls = useCallback(() => {
    const player = playerRef.current;
    player?.controls.hide(0);
    if (overlayControlsTimerRef.current) {
      window.clearTimeout(overlayControlsTimerRef.current);
      overlayControlsTimerRef.current = null;
    }

    setControlsVisible(false);
    onControlsVisibilityChange?.(false);
  }, [onControlsVisibilityChange]);

  const showOverlayControls = useCallback(() => {
    const player = playerRef.current;
    player?.controls.show(0);
    setControlsVisible(true);
    onControlsVisibilityChange?.(true);

    if (overlayControlsTimerRef.current) {
      window.clearTimeout(overlayControlsTimerRef.current);
    }

    overlayControlsTimerRef.current = window.setTimeout(() => {
      const isPaused = playerRef.current?.paused ?? false;

      if (!isPaused) {
        hideOverlayControls();
        return;
      }

      overlayControlsTimerRef.current = null;
    }, 2200);
  }, [hideOverlayControls, onControlsVisibilityChange]);

  const isInteractiveTouchTarget = useCallback((target: EventTarget | null) => {
    const element = target as HTMLElement | null;
    return Boolean(
      element?.closest('button, [role="button"], [role="slider"], [role="menuitem"], [role="menu"], input, a')
    );
  }, []);

  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;

    const syncControlsVisibility = (event: Event) => {
      const visible = Boolean((event as CustomEvent<boolean>).detail);
      setControlsVisible(visible);
      onControlsVisibilityChange?.(visible);
    };

    p.el?.addEventListener("controls-change", syncControlsVisibility);

    return () => {
      p.el?.removeEventListener("controls-change", syncControlsVisibility);
    };
  }, [active?.url, onControlsVisibilityChange]);



  // Klavye kontrollerini kilitle ve odak yönetimini sağla
  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;

    const el = p.el;
    if (!el) return;
    const isTouch = typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0);

    // Player'ın kendisi focuslanabilir olsun
    el.setAttribute("tabindex", "0");

    // Kontrol öğesi focus'tayken tehlikeli tuşları engelle
    const handleKeydown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (!target || target.closest("[data-clip-editor]")) return;

      const tag = target.tagName.toLowerCase();
      const role = target.getAttribute("role") ?? "";

      const isControl =
        ["button", "input", "a"].includes(tag) ||
        ["button", "slider", "menuitem", "option"].includes(role);

      if (isControl) {
        const blocked = [" ", "Enter", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
        if (blocked.includes(e.key)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    };

    el.addEventListener("keydown", handleKeydown, true);

    const disableTab = () => {
      const focusables = el.querySelectorAll(
        'button, [role="button"], [role="slider"], [role="menuitem"], input, a, [tabindex]'
      );
      for (let i = 0; i < focusables.length; i++) {
        const item = focusables[i];
        if (item !== el && !item.closest("[data-clip-editor]") && item.getAttribute("tabindex") !== "-1") {
          item.setAttribute("tabindex", "-1");
        }
      }
    };

    disableTab();

    let rafId: number | null = null;
    const debouncedDisableTab = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        disableTab();
        rafId = null;
      });
    };

    const observer = new MutationObserver(debouncedDisableTab);
    observer.observe(el, { childList: true, subtree: true });

    const blockMobileDoubleClick = (e: MouseEvent) => {
      if (!isTouch) return;

      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'button, [role="button"], [role="slider"], [role="menuitem"], [role="menu"], input, a, .vds-controls, .vds-menu'
        )
      ) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
    };

    const lockLandscapeOrientation = async () => {
      if (!isTouch || orientationLockedRef.current) return;

      const orientationApi = screen.orientation as (ScreenOrientation & {
        lock?: (orientation: string) => Promise<void>;
        unlock?: () => void;
      }) | undefined;

      if (!orientationApi?.lock) return;

      try {
        await orientationApi.lock("landscape");
        orientationLockedRef.current = true;
      } catch {}
    };

    const unlockOrientation = () => {
      const orientationApi = screen.orientation as (ScreenOrientation & {
        unlock?: () => void;
      }) | undefined;

      if (!orientationLockedRef.current || !orientationApi?.unlock) return;

      try {
        orientationApi.unlock();
      } catch {}

      orientationLockedRef.current = false;
    };

    // Fullscreen'e girince otomatik focusla
    const handleVidstackFullscreenChange = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      if (detail && !isTouch) el.focus();
      if (detail) {
        void lockLandscapeOrientation();
      } else {
        unlockOrientation();
      }
      onFullscreenChange?.(Boolean(detail));
    };

    const onNativeFullscreenChange = () => {
      const fullscreen = Boolean(document.fullscreenElement);
      if (fullscreen && !isTouch) el.focus();
      if (fullscreen) {
        void lockLandscapeOrientation();
      } else {
        unlockOrientation();
      }
      onFullscreenChange?.(fullscreen);
    };

    el.addEventListener("fullscreen-change", handleVidstackFullscreenChange);
    el.addEventListener("dblclick", blockMobileDoubleClick, true);
    document.addEventListener("fullscreenchange", onNativeFullscreenChange);

    return () => {
      el.removeEventListener("keydown", handleKeydown, true);
      el.removeEventListener("fullscreen-change", handleVidstackFullscreenChange);
      el.removeEventListener("dblclick", blockMobileDoubleClick, true);
      document.removeEventListener("fullscreenchange", onNativeFullscreenChange);
      unlockOrientation();
      observer.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [onFullscreenChange]);

  const qualityOptions = useMemo(
    () =>
      (currentTrack?.variants ?? []).map((s, i) => ({
        label: s.quality ? `${s.quality}p` : t("watch.source", { index: i + 1 }),
        value: String(i),
      })),
    [currentTrack, t]
  );

  const audioOptions = useMemo(
    () =>
      audioTracks.map((track) => ({
        label: (groups[Number(track.id)]?.name ?? groups[Number(track.id)]?.group ?? groups[Number(track.id)]?.platform ?? "").trim() ? track.label : t("watch.audioTrack", { index: Number(track.id) + 1 }),
        value: track.id,
      })),
    [audioTracks, groups, t]
  );

  const cueStyle = useMemo(
    () => buildCaptionCssVars(settings) as unknown as React.CSSProperties,
    [settings]
  );

  // Seri bazında son altyazı seçimini uygula; seçim yoksa Türkçe track'i aç.
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !active) return;

    const apply = () => applySubtitleSelection(p, seriesKey);
    let cancelled = false;
    let correctionScheduled = false;
    const scheduleApply = () => {
      if (cancelled || correctionScheduled) return;
      correctionScheduled = true;
      queueMicrotask(() => {
        correctionScheduled = false;
        if (!cancelled) apply();
      });
    };
    const onModeChange = (event: TextTrackListModeChangeEvent) => {
      if (!isTrackCaptionKind(event.detail)) return;
      // Only changes requested by the player controls carry this request
      // event. Vidstack drops the original trigger when the caption button
      // or the "Off" menu item disables the track, so trust alone cannot be
      // used to recognise a viewer action here.
      if (event.triggers.hasType("media-text-track-change-request")) {
        rememberSubtitleSelection(p, seriesKey);
        return;
      }
      // Untriggered show events are Vidstack's delayed auto-selection.
      // Reconcile them with the stored choice, but never with an explicit
      // "Off" action, which is saved through its request event above.
      if (event.detail.mode === "showing") scheduleApply();
    };

    apply();
    p.textTracks.addEventListener("add", apply);
    p.textTracks.addEventListener("mode-change", onModeChange);
    p.addEventListener("can-play", apply);

    return () => {
      cancelled = true;
      p.textTracks.removeEventListener("add", apply);
      p.textTracks.removeEventListener("mode-change", onModeChange);
      p.removeEventListener("can-play", apply);
    };
  }, [active, seriesKey]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      showOverlayControls();
    }, 0);

    return () => {
      window.clearTimeout(timer);
      if (overlayControlsTimerRef.current) {
        window.clearTimeout(overlayControlsTimerRef.current);
        overlayControlsTimerRef.current = null;
      }
    };
  }, [active?.url, showOverlayControls]);

  if (!active) {
    return (
      <div className="aspect-video w-full rounded-xl border border-[var(--border)] bg-[var(--card)] flex items-center justify-center text-[var(--muted-foreground)]">
        {t("watch.noPlayableSource")}
      </div>
    );
  }

  return (
    <div
      className="w-full relative"
      style={cueStyle}
      onMouseMove={showOverlayControls}
      onMouseEnter={showOverlayControls}
      onMouseLeave={hideOverlayControls}
    >
      <MediaPlayer
        ref={playerRef}
        title={title}
        src={{ src: withRetryParam(active.url, retryNonce), type: detectType(active.url, active.type) }}
        crossOrigin
        playsInline
        aspectRatio="16/9"
        volume={volume}
        autoPlay={!clipRange && playerPrefs.autoPlay}
        load={clipRange ? "eager" : "visible"}
        clipStartTime={clipRange?.start ?? 0}
        clipEndTime={clipRange?.end ?? 0}
        onVolumeChange={(detail) => {
          cancelOutroAutoAdvance();
          localStorage.setItem(VOLUME_STORAGE_KEY, String(detail.volume));
          setVolume(detail.volume);
        }}
        onCanPlay={onCanPlay}
        onPlaying={onPlaying}
        onWaiting={armStallTimer}
        onStalled={armStallTimer}
        onError={onError}
        onTimeUpdate={onTU}
        onEnded={() => {
          clearStallTimer();
          clearHealthyTimer();
          cancelOutroAutoAdvance();
          onEnded?.();
        }}
        onPlay={() => {
          cancelOutroAutoAdvance();
          onPlay?.();
        }}
        onPause={() => {
          clearStallTimer();
          clearHealthyTimer();
          cancelOutroAutoAdvance();
          onPause?.();
        }}
        onSeeked={() => {
          const p = playerRef.current;
          const target = lastSeekTargetRef.current;
          if (target != null) {
            lastSeekTargetRef.current = null;
            // A seek clamped near the tail never lands where we asked; drop the
            // target and settle instead of fighting the element in a loop.
            if (!p || Math.abs(p.currentTime - target) > 0.35) {
              startupCutAppliedGenRef.current = startupSeekGenRef.current;
            }
          }
          cancelOutroAutoAdvance();
          if (!onSeeked) return;
          const t = p?.currentTime ?? 0;
          onSeeked(t);
        }}
        className="anizium-player w-full overflow-hidden rounded-xl border border-[var(--border)] bg-black"
      >
        <MediaProvider>
          {poster && <Poster className="vds-poster" src={poster} alt={title} />}
          {resolvedSubtitles.map((sub, i) => (
            <Track
              key={`${sub.name}-${i}`}
              src={toAniziumAssetProxyUrl(sub.link)}
              kind="subtitles"
              label={sub.name}
              language={getSubtitleLanguage(sub.name) || undefined}
            />
          ))}
        </MediaProvider>
        <DefaultVideoLayout
          icons={defaultLayoutIcons}
          translations={locale === "tr" ? TURKISH_TRANSLATIONS : undefined}
          noGestures={isTouchDevice}
          slots={{
            settingsMenuItemsStart: (
              <>
                <AudioTrackMenuItem
                  options={audioOptions}
                  value={String(activeAudio)}
                  onChange={(v) => changeAudio(Number(v))}
                />
                <QualityMenuItem
                  options={qualityOptions}
                  value={String(activeIdx)}
                  onChange={(v) => changeQuality(Number(v))}
                />
              </>
            ),
            accessibilityMenuItemsEnd: (
              <CaptionStyleSubmenu
                settings={settings}
                onUpdate={updateCaption}
                onReset={resetCaption}
              />
            ),
          }}
        />
        {user && clipTarget && !suspended && (
          <ClipEditor key={mediaKey} player={playerRef} {...clipTarget} controlsVisible={controlsVisible} />
        )}
        {overlayTopRight && controlsVisible && (
          <div className={cn("absolute left-3 top-3 z-[60] max-w-[min(88vw,320px)] transition-opacity duration-200 opacity-100")}>
            {overlayTopRight}
          </div>
        )}
        {overlayPersistentTopRight && (
          <div className={cn("absolute left-3 top-3 z-[61] max-w-[min(88vw,320px)] transition-opacity duration-200 opacity-100")}>
            {overlayPersistentTopRight}
          </div>
        )}
        {overlayRightRail && (
          <div className="absolute bottom-20 right-3 z-[55] hidden max-h-[65%] w-[min(35vw,360px)] overflow-hidden md:block">
            {overlayRightRail}
          </div>
        )}
        {statusOverlay && (
          <div className="absolute inset-0 z-[68] flex flex-col items-center justify-center gap-4 bg-black/70 px-6 text-center text-white">
            {statusOverlay}
          </div>
        )}
        {streamError && (
          <div
            role="alert"
            className="absolute inset-0 z-[70] flex flex-col items-center justify-center gap-4 bg-black/80 px-6 text-center text-white"
          >
            <p className="max-w-md text-sm font-medium sm:text-base">{t("watch.streamError")}</p>
            <button
              type="button"
              onClick={() => {
                clearRetryTimer();
                retryCountRef.current = 0;
                reloadSource();
              }}
              className="rounded-lg bg-[var(--primary)] px-5 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] transition-opacity hover:opacity-90"
            >
              {t("watch.retry")}
            </button>
          </div>
        )}
        {/* Intro Song Badge Overlay (Bottom-Left) */}
        {showIntroSong && (
          <IntroSongBadge
            song={introSong ?? null}
            visible={showIntroSong}
            isFadingOut={isIntroSongFadingOut}
          />
        )}
        {/* Intro Skip Overlay */}
        {showIntroSkip && (
          <button
            onClick={skipIntro}
            className="absolute bottom-18 right-4 z-50 flex overflow-hidden rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--primary-foreground)] shadow-lg transition-opacity hover:opacity-90"
            aria-label={t("watch.skipIntroAria")}
          >
            {playerPrefs.autoSkipIntro && (
              <span
                className="absolute inset-x-0 bottom-0 h-1 origin-left bg-white/35 transition-transform duration-100 ease-linear"
                style={introBarStyle}
              />
            )}
            <span className="relative z-10 flex items-center gap-1.5">
              <SkipForward className="h-4 w-4" /> {t("watch.skipIntro")}
            </span>
          </button>
        )}
        {/* Recap Skip Overlay */}
        {showRecapSkip && (
          <button
            onClick={skipRecap}
            className={cn(
              "absolute right-4 z-50 flex overflow-hidden rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--primary-foreground)] shadow-lg transition-opacity hover:opacity-90 animate-in fade-in",
              showIntroSkip ? "bottom-30" : "bottom-18"
            )}
            aria-label={t("watch.skipRecapAria")}
          >
            <span className="relative z-10 flex items-center gap-1.5">
              <SkipForward className="h-4 w-4" /> {t("watch.skipRecap")}
            </span>
          </button>
        )}
        {/* Outro / Next Episode Overlay */}
        {showOutroSkip && (nextEpisodeHref || onNextEpisode) && (
          <button
            type="button"
            onClick={goNextEpisode}
            className="group absolute bottom-20 right-4 z-50 overflow-hidden rounded-xl bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--primary-foreground)] shadow-lg transition-all duration-300 hover:scale-[1.02] hover:opacity-95 animate-in fade-in slide-in-from-bottom-2 sm:bottom-16"
            aria-label={t("watch.nextEpisodeAria")}
          >
            <span
              className="absolute inset-x-0 bottom-0 h-1 origin-left bg-white/35 transition-transform duration-1000 ease-linear"
              style={outroBarStyle}
            />
            <span className="relative z-10 flex items-center gap-2">
              <span className="flex items-center gap-1.5">
                {t("watch.nextEpisode")}
                <SkipForward className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </span>
          </button>
        )}
        {spaceSpeedBoost && (
          <div role="status" className="pointer-events-none absolute inset-x-0 top-5 z-50 flex justify-center">
            <span className="rounded-full bg-black/65 px-4 py-2 text-sm font-semibold text-white">{t("watch.speedLabel")}</span>
          </div>
        )}
        <MobileSeekOverlay
          playerRef={playerRef}
          controlsVisible={controlsVisible}
          onSingleTap={() => {
            if (controlsVisible) {
              hideOverlayControls();
              return;
            }

            showOverlayControls();
          }}
          isInteractiveTarget={isInteractiveTouchTarget}
        />
        <GestureHint />
      </MediaPlayer>
    </div>
  );
}

export default AnimePlayer;
