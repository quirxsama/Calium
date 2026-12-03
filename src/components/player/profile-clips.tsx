"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import { Scissors } from "lucide-react";
import { useLocale } from "@/i18n";
import { clipTime, type ClipCard } from "@/lib/clip-types";

export function ProfileClips({ clips, onChange, isOwner }: {
  clips: ClipCard[];
  onChange: Dispatch<SetStateAction<ClipCard[]>>;
  isOwner: boolean;
}) {
  const { locale } = useLocale();
  const tr = locale === "tr";
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");

  async function update(clip: ClipCard, remove: boolean) {
    if (busy || (remove && !window.confirm(tr ? "Bu klip silinsin mi?" : "Delete this clip?"))) return;
    setBusy(clip.id);
    setFeedback("");
    try {
      const response = await fetch(`/api/clips/${clip.id}`, remove ? { method: "DELETE" } : {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: !clip.isPublic }),
      });
      if (!response.ok) throw new Error();
      onChange((items) => remove ? items.filter(({ id }) => id !== clip.id) : items.map((item) =>
        item.id === clip.id ? { ...item, isPublic: !item.isPublic } : item,
      ));
    } catch {
      setFeedback(tr ? "Klip güncellenemedi." : "Could not update clip.");
    } finally {
      setBusy(null);
    }
  }

  if (!isOwner && clips.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Scissors className="size-4 text-[var(--primary)]" />{tr ? "Klipler" : "Clips"}
      </h2>
      {clips.length === 0 && <p className="text-sm text-[var(--muted-foreground)]">{tr ? "Henüz klip yok." : "No clips yet."}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {clips.map((clip) => (
          <article key={clip.id} className="min-w-0 space-y-1 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
            <Link className="block truncate font-semibold hover:underline" href={`/klip/${clip.id}`}>{clip.title}</Link>
            <p className="truncate text-sm text-[var(--muted-foreground)]">{clip.animeName} · {clipTime(clip.endMs - clip.startMs)}</p>
            {isOwner && (
              <div className="flex flex-wrap gap-3 pt-1 text-xs">
                <button type="button" className="underline" disabled={busy !== null} onClick={() => void update(clip, false)}>
                  {clip.isPublic ? (tr ? "Herkese açık" : "Public") : (tr ? "Özel" : "Private")}
                </button>
                <button type="button" className="underline" disabled={busy !== null} onClick={() => void update(clip, true)}>
                  {tr ? "Sil" : "Delete"}
                </button>
              </div>
            )}
            {clip.isPublic && (
              <button type="button" className="text-xs underline" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(new URL(`/klip/${clip.id}`, location.origin).href);
                  setFeedback(tr ? "Bağlantı kopyalandı." : "Link copied.");
                } catch {
                  setFeedback(tr ? "Bağlantı kopyalanamadı." : "Could not copy link.");
                }
              }}>{tr ? "Bağlantıyı kopyala" : "Copy link"}</button>
            )}
          </article>
        ))}
      </div>
      {feedback && <p role="status" className="text-sm">{feedback}</p>}
    </section>
  );
}
