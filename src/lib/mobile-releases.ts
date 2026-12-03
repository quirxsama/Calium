import { prisma } from "@/lib/db";

const repository = "quirxsama/calium-mobile-v2";
const apkName = "androidApp-full-universal-release.apk";
const downloadPrefix = `https://github.com/${repository}/releases/download/`;
const tagPattern = /^v(\d+\.\d+\.\d+)-(\d+)$/;
const titlePattern = /^Calium (\d+\.\d+\.\d+) \((\d+)\) · build (\d+)$/;

interface GitHubRelease {
  tag_name: string;
  name: string | null;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  assets: Array<{
    name: string;
    state: string;
    size: number;
    browser_download_url: string;
    download_count: number;
  }>;
}

type GitHubMobileRelease = {
  id: string;
  version: string;
  versionCode: number;
  notes: string | null;
  fileName: string;
  fileSize: number;
  downloadCount: number;
  createdAt: Date;
  downloadUrl: string;
  build: number;
};

export async function getGitHubMobileReleases(): Promise<GitHubMobileRelease[]> {
  try {
    const response = await fetch(`https://api.github.com/repos/${repository}/releases?per_page=30`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "Calium-Website" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return [];
    const releases: GitHubRelease[] = await response.json();
    return releases.flatMap((release) => {
      if (release.draft || release.prerelease || !release.published_at) return [];
      const tag = tagPattern.exec(release.tag_name);
      const title = titlePattern.exec(release.name ?? "");
      if (!tag || !title || tag[1] !== title[1] || tag[2] !== title[3]) return [];
      const downloadUrl = `${downloadPrefix}${release.tag_name}/${apkName}`;
      const apk = release.assets.find((asset) =>
        asset.name === apkName && asset.state === "uploaded" && asset.size > 0 &&
        asset.browser_download_url === downloadUrl,
      );
      const versionCode = Number(title[2]);
      const build = Number(tag[2]);
      const createdAt = new Date(release.published_at);
      if (!apk || !Number.isSafeInteger(versionCode) || versionCode <= 0 ||
        !Number.isSafeInteger(build) || Number.isNaN(createdAt.valueOf())) return [];
      return [{
        id: `github-${release.tag_name}`,
        version: title[1],
        versionCode,
        notes: release.body,
        fileName: apkName,
        fileSize: apk.size,
        downloadCount: apk.download_count,
        createdAt,
        downloadUrl,
        build,
      }];
    }).sort((a, b) => b.versionCode - a.versionCode || b.build - a.build);
  } catch {
    return [];
  }
}

export async function getMobileReleaseCatalog() {
  const [github, manual] = await Promise.all([
    getGitHubMobileReleases(),
    prisma.appRelease.findFirst({
      orderBy: [{ versionCode: "desc" }, { createdAt: "desc" }],
    }).catch((error) => {
      console.error("[apk] Cannot load manual release", error);
      return null;
    }),
  ]);
  const latestGitHub = github[0];
  const latest = latestGitHub && (!manual || latestGitHub.versionCode >= manual.versionCode)
    ? latestGitHub
    : manual && { ...manual, downloadUrl: `/api/apk/download?id=${encodeURIComponent(manual.id)}` };
  return { latest, github };
}
