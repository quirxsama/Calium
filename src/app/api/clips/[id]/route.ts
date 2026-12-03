import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { getVisibleClip } from "@/lib/clips";
import { prisma } from "@/lib/db";

type Context = { params: Promise<{ id: string }> };
const visibility = z.object({ isPublic: z.boolean() });

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const clip = await getVisibleClip(id);
  if (!clip) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { id: clipId, animeId, season, episode, title, animeName, episodeName, startMs, endMs, isPublic } = clip;
  return NextResponse.json({
    clip: { id: clipId, animeId, season, episode, title, animeName, episodeName, startMs, endMs, isPublic },
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(request: Request, { params }: Context) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const parsed = visibility.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_clip" }, { status: 400 });

  const { id } = await params;
  const result = await prisma.clip.updateMany({ where: { id, userId: session.sub }, data: parsed.data });
  return result.count ? new NextResponse(null, { status: 204 }) : NextResponse.json({ error: "not_found" }, { status: 404 });
}

export async function DELETE(_request: Request, { params }: Context) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  const { id } = await params;
  const result = await prisma.clip.deleteMany({ where: { id, userId: session.sub } });
  return result.count ? new NextResponse(null, { status: 204 }) : NextResponse.json({ error: "not_found" }, { status: 404 });
}
