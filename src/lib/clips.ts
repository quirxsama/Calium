import { getAnimeDetails } from "@/lib/anizium/endpoints";
import { getSession } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { isEitherBlocked, isFollowing } from "@/lib/social/friends";

export const clipCardSelect = {
  id: true,
  title: true,
  animeName: true,
  episodeName: true,
  startMs: true,
  endMs: true,
  isPublic: true,
} as const;

export async function resolveClipEpisode(
  animeId: string,
  location: { episodeId?: string; season?: number; episode?: number },
) {
  const response = await getAnimeDetails(animeId);
  const details = response.data;
  if (!response.success || !details || details.ID !== animeId) return null;
  const base = { animeId, animeName: details.name };

  if (!details.seasons.length) {
    if (location.episodeId === "film" || (!location.episodeId && location.season === 1 && location.episode === 1)) {
      return { ...base, episodeId: "film", season: 1, episode: 1, episodeName: details.name };
    }
    return null;
  }

  for (const [seasonIndex, seasonData] of details.seasons.entries()) {
    const season = Number(seasonData.number ?? seasonIndex + 1);
    if (!location.episodeId && season !== location.season) continue;
    for (const [episodeIndex, episodeData] of seasonData.episodes.entries()) {
      const episode = Number(episodeData.number ?? episodeIndex + 1);
      const matches = location.episodeId ? episodeData.ID === location.episodeId : episode === location.episode;
      if (matches && Number.isInteger(season) && Number.isInteger(episode)) {
        return { ...base, episodeId: episodeData.ID, season, episode, episodeName: episodeData.name };
      }
    }
  }
  return null;
}

export async function getVisibleClip(id: string) {
  const [clip, session] = await Promise.all([
    prisma.clip.findUnique({
      where: { id },
      include: { user: { select: { username: true, profilePublic: true, isPrivate: true } } },
    }),
    getSession(),
  ]);
  if (!clip) return null;
  const viewer = session?.sub;
  if (viewer === clip.userId) return clip;
  if (!clip.isPublic || !clip.user.profilePublic) return null;
  if (viewer && await isEitherBlocked(viewer, clip.userId)) return null;
  if (clip.user.isPrivate && (!viewer || !await isFollowing(viewer, clip.userId))) return null;
  return clip;
}
