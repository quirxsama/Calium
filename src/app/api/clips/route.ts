import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { MAX_CLIP_MS } from "@/lib/clip-types";
import { clipCardSelect, resolveClipEpisode } from "@/lib/clips";
import { prisma } from "@/lib/db";

const position = z.number().int().min(0).max(2_147_483_647);
const input = z.object({
  animeId: z.string().trim().min(1).max(100),
  episodeId: z.string().trim().min(1).max(100).optional(),
  season: z.number().int().min(0).max(10_000).optional(),
  episode: z.number().int().min(0).max(10_000).optional(),
  durationMs: position,
  startMs: position,
  endMs: position,
  title: z.string().trim().max(100).optional(),
  isPublic: z.boolean().default(false),
}).refine(({ startMs, endMs, durationMs }) =>
  endMs > startMs && endMs <= durationMs && endMs - startMs <= MAX_CLIP_MS,
);

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_clip" }, { status: 400 });

  const { animeId, episodeId, season, episode, title, startMs, endMs, isPublic } = parsed.data;
  const target = await resolveClipEpisode(animeId, { episodeId, season, episode }).catch(() => undefined);
  if (target === undefined) return NextResponse.json({ error: "source_unavailable" }, { status: 502 });
  if (!target) return NextResponse.json({ error: "episode_not_found" }, { status: 404 });

  const clip = await prisma.clip.create({
    data: { ...target, userId: user.id, title: title || target.episodeName || target.animeName, startMs, endMs, isPublic },
    select: clipCardSelect,
  });
  return NextResponse.json({ clip }, { status: 201 });
}
