import type { Metadata } from "next";
import { getMobileReleaseCatalog } from "@/lib/mobile-releases";
import { T } from "@/components/i18n/t";
import { PublicDate } from "@/components/i18n/public-date";
import {
  Download,
  Smartphone,
  ShieldCheck,
  Zap,
  Bell,
  Sparkles,
  HelpCircle,
  FileText,
} from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mobil Uygulama (APK) İndir | Calium",
  description:
    "Calium Android mobil uygulamasını indirin. Kesintisiz, yüksek kaliteli ve senkronize anime deneyimini cebinizde yaşayın.",
};

function formatBytes(bytes: number) {
  if (!bytes || bytes <= 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

export default async function DownloadPage() {
  const { latest: latestRelease, github } = await getMobileReleaseCatalog();

  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden">
      {/* Arka plan ışık efektleri */}
      <div className="pointer-events-none absolute inset-0 flex justify-center -z-10">
        <div className="h-[450px] w-[700px] bg-gradient-to-tr from-[var(--primary)]/20 via-sky-500/15 to-transparent blur-[120px] rounded-full opacity-60" />
      </div>

      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-20">
        {/* Hero Section */}
        <div className="text-center space-y-6 max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--primary)]/30 bg-[var(--primary)]/10 px-3.5 py-1.5 text-xs font-medium text-[var(--primary)] shadow-sm">
            <Smartphone className="h-3.5 w-3.5" />
            <T k="downloadPage.badge" />
          </div>

          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-[var(--foreground)]">
            <T k="downloadPage.title" />{" "}
            <span className="bg-gradient-to-r from-[var(--primary)] to-sky-400 bg-clip-text text-transparent">
              <T k="downloadPage.titleHighlight" />
            </span>
          </h1>

          <p className="text-base sm:text-lg text-[var(--muted-foreground)] leading-relaxed">
            <T k="downloadPage.description" />
          </p>

          {/* İndirme Butonu / Durum Kutusu */}
          <div className="pt-4 flex flex-col items-center gap-3">
            {latestRelease ? (
              <>
                <a
                  href={latestRelease.downloadUrl}
                  className="group relative inline-flex items-center gap-3 rounded-2xl bg-[var(--primary)] px-8 py-4 text-base font-semibold text-[var(--primary-foreground)] shadow-xl shadow-[var(--primary)]/25 transition-all hover:scale-[1.02] hover:opacity-95 active:scale-[0.98]"
                >
                  <Download className="h-5 w-5 transition-transform group-hover:-translate-y-0.5" />
                  <span><T k="downloadPage.download" /></span>
                  <span className="rounded-md bg-black/20 px-2 py-0.5 text-xs font-normal">
                    {latestRelease.version}
                  </span>
                </a>

                <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-[var(--muted-foreground)]">
                  {latestRelease.fileSize > 0 && (
                    <>
                      <span><T k="downloadPage.size" /> <strong className="text-[var(--foreground)]">{formatBytes(latestRelease.fileSize)}</strong></span>
                      <span>•</span>
                    </>
                  )}
                  <span><T k="downloadPage.updated" /> <strong className="text-[var(--foreground)]"><PublicDate value={latestRelease.createdAt.toISOString()} /></strong></span>
                  <span>•</span>
                  <span><T k="downloadPage.downloads" /> <strong className="text-[var(--foreground)]"><T k="downloadPage.downloadCount" vars={{ count: latestRelease.downloadCount }} /></strong></span>
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--card)]/70 p-6 text-center max-w-md">
                <Smartphone className="h-8 w-8 text-[var(--primary)] mx-auto mb-2 opacity-80" />
                <h3 className="font-semibold text-[var(--foreground)]"><T k="downloadPage.comingSoonTitle" /></h3>
                <p className="text-xs text-[var(--muted-foreground)] mt-1">
                  <T k="downloadPage.comingSoonBody" />
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Sürüm Notları (Eğer varsa) */}
        {latestRelease?.notes && (
          <div className="mt-12 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm max-w-3xl mx-auto">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)] mb-2">
              <FileText className="h-4 w-4 text-[var(--primary)]" />
              <T k="downloadPage.releaseNotes" vars={{ version: latestRelease.version }} />
            </div>
            <p className="text-sm text-[var(--muted-foreground)] whitespace-pre-line leading-relaxed">
              {latestRelease.notes}
            </p>
          </div>
        )}

        {github.some((release) => release.id !== latestRelease?.id) && (
          <section className="mt-12 mx-auto max-w-3xl rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6">
            <h2 className="font-semibold"><T k="downloadPage.previousReleases" /></h2>
            <ul className="mt-3 divide-y divide-[var(--border)]">
              {github.filter((release) => release.id !== latestRelease?.id).map((release) => (
                <li key={release.id}>
                  <a href={release.downloadUrl} className="flex items-center justify-between gap-3 py-3 text-sm hover:underline">
                    <span>{release.version} ({release.versionCode}) · #{release.build}</span>
                    <span className="flex items-center gap-2 text-[var(--muted-foreground)]">
                      <PublicDate value={release.createdAt.toISOString()} />
                      <Download className="size-4" aria-hidden="true" />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Özellikler Grid */}
        <div className="mt-20">
          <div className="text-center mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              <T k="downloadPage.featuresTitle" />
            </h2>
            <p className="text-sm text-[var(--muted-foreground)] mt-2">
              <T k="downloadPage.featuresSubtitle" />
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)]/60 p-6 backdrop-blur-sm transition hover:border-[var(--primary)]/40 hover:bg-[var(--card)]">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500 mb-4">
                <Zap className="h-5 w-5" />
              </div>
              <h3 className="font-semibold text-base mb-1"><T k="downloadPage.fastTitle" /></h3>
              <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                <T k="downloadPage.fastBody" />
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)]/60 p-6 backdrop-blur-sm transition hover:border-[var(--primary)]/40 hover:bg-[var(--card)]">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)] mb-4">
                <Sparkles className="h-5 w-5" />
              </div>
              <h3 className="font-semibold text-base mb-1"><T k="downloadPage.syncTitle" /></h3>
              <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                <T k="downloadPage.syncBody" />
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)]/60 p-6 backdrop-blur-sm transition hover:border-[var(--primary)]/40 hover:bg-[var(--card)]">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/10 text-sky-500 mb-4">
                <Bell className="h-5 w-5" />
              </div>
              <h3 className="font-semibold text-base mb-1"><T k="downloadPage.notificationsTitle" /></h3>
              <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                <T k="downloadPage.notificationsBody" />
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)]/60 p-6 backdrop-blur-sm transition hover:border-[var(--primary)]/40 hover:bg-[var(--card)]">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500 mb-4">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h3 className="font-semibold text-base mb-1"><T k="downloadPage.secureTitle" /></h3>
              <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                <T k="downloadPage.secureBody" />
              </p>
            </div>
          </div>
        </div>

        {/* Nasıl Kurulur? */}
        <div className="mt-20 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-8 sm:p-10">
          <div className="max-w-2xl mb-8">
            <div className="inline-flex items-center gap-1.5 rounded-md bg-[var(--muted)] px-2.5 py-1 text-xs font-medium text-[var(--muted-foreground)] mb-3">
              <HelpCircle className="h-3.5 w-3.5" />
              <T k="downloadPage.guide" />
            </div>
            <h2 className="text-2xl font-bold tracking-tight">
              <T k="downloadPage.installTitle" />
            </h2>
            <p className="text-sm text-[var(--muted-foreground)] mt-1">
              <T k="downloadPage.installSubtitle" />
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="relative rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--primary)]/10 text-[var(--primary)] font-bold text-sm mb-3">
                1
              </div>
              <h4 className="font-semibold text-sm mb-1"><T k="downloadPage.stepDownloadTitle" /></h4>
              <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                <T k="downloadPage.stepDownloadBody" />
              </p>
            </div>

            <div className="relative rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--primary)]/10 text-[var(--primary)] font-bold text-sm mb-3">
                2
              </div>
              <h4 className="font-semibold text-sm mb-1"><T k="downloadPage.stepAllowTitle" /></h4>
              <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                <T k="downloadPage.stepAllowBody" />
              </p>
            </div>

            <div className="relative rounded-2xl border border-[var(--border)] bg-[var(--background)] p-5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--primary)]/10 text-[var(--primary)] font-bold text-sm mb-3">
                3
              </div>
              <h4 className="font-semibold text-sm mb-1"><T k="downloadPage.stepFinishTitle" /></h4>
              <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                <T k="downloadPage.stepFinishBody" />
              </p>
            </div>
          </div>
        </div>

        {/* Sıkça Sorulan Sorular */}
        <div className="mt-20 max-w-3xl mx-auto space-y-4">
          <h2 className="text-xl font-bold text-center mb-6"><T k="downloadPage.faqTitle" /></h2>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5">
            <h4 className="font-semibold text-sm text-[var(--foreground)]">
              <T k="downloadPage.faqSecurityTitle" />
            </h4>
            <p className="text-xs text-[var(--muted-foreground)] mt-2 leading-relaxed">
              <T k="downloadPage.faqSecurityBody" />
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5">
            <h4 className="font-semibold text-sm text-[var(--foreground)]">
              <T k="downloadPage.faqUpdateTitle" />
            </h4>
            <p className="text-xs text-[var(--muted-foreground)] mt-2 leading-relaxed">
              <T k="downloadPage.faqUpdateBody" />
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5">
            <h4 className="font-semibold text-sm text-[var(--foreground)]">
              <T k="downloadPage.faqIosTitle" />
            </h4>
            <p className="text-xs text-[var(--muted-foreground)] mt-2 leading-relaxed">
              <T k="downloadPage.faqIosBody" />
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
