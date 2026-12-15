import { NextRequest, NextResponse } from "next/server";
import { getAnimeDetails, getTMDBImdbId } from "@/lib/anizium/endpoints";
import { detailLocale, localizeAnime } from "@/lib/anizium/localized-details";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  try {
    const data = await getAnimeDetails(id);
    const params = req.nextUrl.searchParams;
    const externalIds = params.get("externalIds") === "1";
    const locale = detailLocale(params.get("language"));
    const summaryOnly = params.get("summary") === "1";
    if (!data.success || (!externalIds && !locale && !summaryOnly)) {
      return NextResponse.json(data);
    }
    const details = data.data;
    const suppliedId = details.imdb_id?.trim();
    const type = details.type?.trim().toLowerCase();
    const mediaType = type === "movie" || type === "film" ? "movie"
      : details.seasons.length > 0 || ["tv", "series", "show", "tvshow", "anime"].includes(type ?? "") ? "tv"
      : null;
    const [localized, imdbId] = await Promise.all([
      localizeAnime(details, mediaType, locale, summaryOnly),
      !externalIds || (suppliedId && /^tt[0-9]{5,12}$/.test(suppliedId))
        ? suppliedId
        : mediaType ? getTMDBImdbId(Number(details.tmdb_id), mediaType).catch(() => null) : null,
    ]);
    const payload = {
      ...localized,
      ...(localized.name !== details.name && { localized_title: true }),
      ...(summaryOnly && { seasons: [] }),
    };
    return NextResponse.json({
      ...data,
      data: externalIds ? { ...payload, imdb_id: imdbId } : payload,
    });
  } catch (e) {
    console.error("[api/anizium/anime] detail fetch failed", {
      id,
      message: e instanceof Error ? e.message : String(e),
      hasWorkerUrl: Boolean(process.env.ANIZIUM_WORKER_URL),
      hasCfControl: Boolean(process.env.ANIZIUM_CF_CONTROL),
      hasUserSession: Boolean(process.env.ANIZIUM_USER_SESSION),
    });
    return NextResponse.json(
      { success: false, error: (e as Error).message },
      { status: 502 }
    );
  }
}
