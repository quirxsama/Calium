import { NextRequest, NextResponse } from "next/server";
import { getTMDBCredits } from "@/lib/anizium/endpoints";
import { detailLocale } from "@/lib/anizium/localized-details";

export async function GET(req: NextRequest) {
  const tmdbId = req.nextUrl.searchParams.get("tmdb_id");
  if (!tmdbId || !Number.isSafeInteger(Number(tmdbId)) || Number(tmdbId) <= 0) {
    return NextResponse.json(
      { success: false, error: "tmdb_id gerekli", cast: [] },
      { status: 400 }
    );
  }
  try {
    const params = req.nextUrl.searchParams;
    const data = await getTMDBCredits(
      Number(tmdbId),
      params.get("type") === "movie" ? "movie" : "tv",
      detailLocale(params.get("language")),
    );
    return NextResponse.json({ success: true, cast: data.cast });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: (e as Error).message, cast: [] },
      { status: 502 }
    );
  }
}
