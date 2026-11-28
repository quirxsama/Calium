"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/context";
import { User, KeyRound, Palette, Subtitles, Play, Loader2, Link2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";
import { ProfileTab } from "@/components/settings/profile-tab";
import { AccountTab } from "@/components/settings/account-tab";
import { AppearanceTab } from "@/components/settings/appearance-tab";
import { CaptionTab } from "@/components/settings/caption-tab";
import { PlayerTab } from "@/components/settings/player-tab";
import { IntegrationsTab } from "@/components/settings/integrations-tab";

const TABS = [
  { key: "profil", labelKey: "settings.tabs.profile", icon: User },
  { key: "hesap", labelKey: "settings.tabs.account", icon: KeyRound },
  { key: "entegrasyonlar", labelKey: "settings.tabs.integrations", icon: Link2 },
  { key: "gorunum", labelKey: "settings.tabs.appearance", icon: Palette },
  { key: "altyazi", labelKey: "settings.tabs.captions", icon: Subtitles },
  { key: "oynatici", labelKey: "settings.tabs.player", icon: Play },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export default function SettingsPage() {
  const t = useT();
  const { user, loading } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>(() => {
    if (typeof window === "undefined") return "profil";

    const target = new URLSearchParams(window.location.search).get("tab");
    return target === "hesap" || target === "profil" || target === "gorunum" || target === "altyazi" || target === "oynatici" ? target : "profil";
  });

  useEffect(() => {
    if (!loading && !user) {
      router.push("/giris");
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--muted-foreground)]" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="mb-6 text-2xl font-bold text-[var(--foreground)]">{t("settings.title")}</h1>

      <div className="flex flex-col gap-6 lg:flex-row">
        {/* Sidebar (desktop) / Scrollable tabs (mobile) */}
        <nav className="flex lg:w-56 lg:flex-col lg:shrink-0 gap-1 overflow-x-auto lg:overflow-visible pb-2 lg:pb-0 border-b lg:border-b-0 lg:border-r border-[var(--border)] lg:pr-6">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                onClick={() => setTab(item.key)}
                className={cn(
                  "flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm transition",
                  active
                    ? "bg-[var(--primary)]/10 text-[var(--primary)] font-medium"
                    : "text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {t(item.labelKey)}
              </button>
            );
          })}
        </nav>

        {/* Content */}
        <div className="min-w-0 flex-1">
          {tab === "profil" && <ProfileTab />}
          {tab === "hesap" && <AccountTab />}
          {tab === "entegrasyonlar" && <IntegrationsTab />}
          {tab === "gorunum" && <AppearanceTab />}
          {tab === "altyazi" && <CaptionTab />}
          {tab === "oynatici" && <PlayerTab />}
        </div>
      </div>
    </div>
  );
}
