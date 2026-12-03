"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useAuth } from "@/lib/auth/context";
import { useT } from "@/i18n";

export function HomeWelcome() {
  const t = useT();
  const { user, loading } = useAuth();
  if (loading || (user && user.email)) return null;

  const legacy = !!user;
  return (
    <section className="mb-8 flex flex-col gap-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div className="max-w-xl">
        <h2 className="text-lg font-semibold tracking-tight">{t(legacy ? "auth.finishTitle" : "auth.welcomeTitle")}</h2>
        <p className="mt-1 text-sm leading-relaxed text-[var(--muted-foreground)]">{t(legacy ? "auth.legacyDescription" : "auth.welcomeDescription")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={legacy ? "/ayarlar?tab=hesap" : "/kayit"}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] hover:opacity-90">
          {t(legacy ? "auth.finishAction" : "auth.registerAction")}<ArrowUpRight size={16} aria-hidden="true" />
        </Link>
        {!legacy && (
          <Link href="/giris" className="rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm font-semibold hover:border-[var(--primary)]">
            {t("auth.loginAction")}
          </Link>
        )}
      </div>
    </section>
  );
}
