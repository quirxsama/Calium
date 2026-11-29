import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/require-user";

/**
 * GET /api/lists/liked
 *
 * Lists the signed-in viewer liked, newest like first. Only public lists owned by someone
 * else are returned: a list that became private after it was liked is not readable through
 * `GET /api/lists/{id}` and must not appear here either.
 *
 * The response intentionally selects only what the Library row needs. The client treats the
 * route as optional and maps a 404/405 to an "unavailable on this server" state.
 */
export async function GET() {
  const { user, error } = await requireUser();
  if (error) return error;

  try {
    const likes = await prisma.listLike.findMany({
      where: {
        userId: user!.id,
        list: { isPublic: true, userId: { not: user!.id } },
      },
      orderBy: { createdAt: "desc" },
      select: {
        list: {
          select: {
            id: true,
            name: true,
            description: true,
            user: { select: { username: true, displayName: true, avatarUrl: true } },
            _count: { select: { items: true, likes: true } },
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      lists: likes.map(({ list }) => list),
    });
  } catch {
    return NextResponse.json(
      { success: false, error: "Beğenilen listeler yüklenemedi." },
      { status: 500 },
    );
  }
}
