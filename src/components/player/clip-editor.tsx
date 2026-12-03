"use client";

import { useState, type RefObject } from "react";
import { Scissors, X } from "lucide-react";
import type { MediaPlayerInstance } from "@vidstack/react";
import { useLocale } from "@/i18n";
import { clipTime, MAX_CLIP_MS } from "@/lib/clip-types";

type Draft = { start: number; end: number; duration: number };

export function ClipEditor({ player, animeId, episodeId, controlsVisible }: {
  player: RefObject<MediaPlayerInstance | null>;
  animeId: string;
  episodeId: string;
  controlsVisible: boolean;
}) {
  const { locale } = useLocale();
  const tr = locale === "tr";
  const [draft, setDraft] = useState<Draft | null>(null);
  const [title, setTitle] = useState("");
  const [isPublic, setPublic] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const label = tr ? "Klip al" : "Create clip";

  function open() {
    const duration = Math.floor((player.current?.duration ?? 0) * 1000);
    if (!Number.isFinite(duration) || duration < 100) return;
    const current = Math.floor((player.current?.currentTime ?? 0) * 1000);
    const end = Math.min(duration, Math.max(15000, current));
    setDraft({ start: Math.max(0, end - 15000), end, duration });
    setSavedId(null);
    setTitle("");
    setPublic(false);
    setError("");
  }

  function change(edge: "start" | "end", value: number) {
    setDraft((previous) => {
      if (!previous) return previous;
      if (edge === "start") {
        const start = Math.max(0, Math.min(value, previous.duration - 100));
        return { ...previous, start, end: Math.min(start + MAX_CLIP_MS, Math.max(previous.end, start + 100)) };
      }
      const end = Math.min(previous.duration, Math.max(100, value));
      return { ...previous, end, start: Math.max(end - MAX_CLIP_MS, Math.min(previous.start, end - 100)) };
    });
  }

  async function save() {
    if (!draft || saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/clips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          animeId, episodeId, title, isPublic,
          startMs: draft.start, endMs: draft.end, durationMs: draft.duration,
        }),
      });
      if (!response.ok) throw new Error();
      const { clip } = await response.json();
      setSavedId(clip.id);
      setDraft(null);
    } catch {
      setError(tr ? "Klip kaydedilemedi. Tekrar dene." : "Could not save clip. Try again.");
    } finally {
      setSaving(false);
    }
  }

  if (!controlsVisible && !draft && !savedId) return null;
  return (
    <div data-clip-editor className="absolute right-3 top-3 z-[65] flex max-h-[calc(100%-1.5rem)] flex-col text-white"
      onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}>
      {!draft && !savedId && (
        <button type="button" onClick={open} aria-label={label} title={label}
          className="rounded-full bg-black/70 p-2.5 hover:bg-black focus-visible:ring-2">
          <Scissors className="size-5" aria-hidden />
        </button>
      )}
      {savedId && (
        <div className="flex items-center gap-3 rounded-xl bg-black/90 px-3 py-2 text-sm">
          <a href={`/klip/${savedId}`} className="underline">{tr ? "Klip kaydedildi · Aç" : "Clip saved · Open"}</a>
          <button type="button" onClick={() => setSavedId(null)} aria-label={tr ? "Kapat" : "Close"}><X className="size-4" /></button>
        </div>
      )}
      {draft && (
        <form aria-label={label} onSubmit={(event) => { event.preventDefault(); void save(); }}
          className="grid min-h-0 w-[min(19rem,78vw)] gap-2 overflow-y-auto rounded-xl border border-white/20 bg-black/95 p-3 text-sm shadow-xl">
          <div className="flex items-center justify-between gap-3">
            <strong>{label}</strong>
            <span>{clipTime(draft.end - draft.start)} / 1:30</span>
            <button type="button" disabled={saving} onClick={() => setDraft(null)} aria-label={tr ? "Kapat" : "Close"}>
              <X className="size-4" />
            </button>
          </div>
          {(["start", "end"] as const).map((edge) => {
            const edgeLabel = edge === "start" ? (tr ? "Başlangıç" : "Start") : (tr ? "Bitiş" : "End");
            return (
              <div className="grid gap-0.5" key={edge}>
                <div className="flex items-center justify-between">
                  <span>{edgeLabel} · {clipTime(draft[edge])}</span>
                  <div className="flex gap-3">
                    {[-500, 500].map((delta) => (
                      <button type="button" key={delta} disabled={saving}
                        aria-label={`${edgeLabel} ${delta < 0 ? "−" : "+"}0.5s`}
                        onClick={() => change(edge, draft[edge] + delta)}>{delta < 0 ? "−" : "+"}0.5s</button>
                    ))}
                  </div>
                </div>
                <input type="range" min={0} max={draft.duration} step={100} value={draft[edge]}
                  disabled={saving} aria-label={edgeLabel} onChange={(event) => change(edge, Number(event.target.value))}
                  className="w-full accent-[var(--primary)]" />
              </div>
            );
          })}
          <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100} disabled={saving}
            aria-label={tr ? "Klip adı" : "Clip title"} placeholder={tr ? "Klip adı (isteğe bağlı)" : "Clip title (optional)"}
            className="min-w-0 rounded-md border border-white/20 bg-white/10 px-2 py-1.5" />
          <div className="flex items-center justify-between gap-2">
            <select aria-label={tr ? "Görünürlük" : "Visibility"} value={String(isPublic)} disabled={saving}
              onChange={(event) => setPublic(event.target.value === "true")} className="rounded-md bg-zinc-900 p-1.5">
              <option value="false">{tr ? "Özel" : "Private"}</option>
              <option value="true">{tr ? "Herkese açık" : "Public"}</option>
            </select>
            <button disabled={saving} className="rounded-md bg-white px-3 py-1.5 font-semibold text-black disabled:opacity-50">
              {saving ? (tr ? "Kaydediliyor…" : "Saving…") : (tr ? "Kaydet" : "Save")}
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </div>
  );
}
