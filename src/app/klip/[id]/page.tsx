import Link from "next/link";
import { notFound } from "next/navigation";
import { DynamicAnimePlayer } from "@/components/player/dynamic-anime-player";
import { getVisibleClip } from "@/lib/clips";
import { clipTime } from "@/lib/clip-types";
import { getEpisodeSources } from "@/lib/anizium/endpoints";
import { toEpisodeVideoUrl } from "@/lib/anizium/asset-proxy";

export const metadata = { title: "Klip · Calium", robots: { index: false } };

export default async function ClipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const clip = await getVisibleClip(id);
  if (!clip) notFound();

  const sources = await getEpisodeSources(clip.animeId, clip.season, clip.episode).catch(() => null);
  const groups = sources?.groups.map((group) => ({
    ...group,
    items: group.items.map((item) => ({
      ...item,
      link: toEpisodeVideoUrl(item.link, process.env.ANIZIUM_VIDEO_ORIGIN),
    })),
  })) ?? [];

  return (
    <section className="mx-auto max-w-5xl space-y-4 px-4 py-8">
      <header>
        <p className="text-sm text-[var(--muted-foreground)]">{clip.animeName} · {clip.episodeName}</p>
        <h1 className="my-1 text-2xl font-bold">{clip.title}</h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          <Link className="underline" href={`/profil/${encodeURIComponent(clip.user.username)}`}>@{clip.user.username}</Link>
          {" · "}{clipTime(clip.startMs)} – {clipTime(clip.endMs)}
        </p>
      </header>
      {groups.some((group) => group.items.length) ? (
        <DynamicAnimePlayer mediaKey={clip.id} title={clip.title} groups={groups}
          subtitles={sources?.subtitles ?? []} clipRange={{ start: clip.startMs / 1000, end: clip.endMs / 1000 }} />
      ) : <p role="status">Klibin video kaynağı şu anda kullanılamıyor.</p>}
      <Link className="text-sm underline" href={`/izle/${encodeURIComponent(clip.animeId)}/${encodeURIComponent(clip.episodeId)}`}>
        Tam bölümü izle
      </Link>
    </section>
  );
}
