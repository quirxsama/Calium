"use client";

import { useTheme } from "next-themes";
import { Sun, Moon, Monitor, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";

const THEMES = [
  { key: "light", labelKey: "settings.appearance.light", icon: Sun },
  { key: "dark", labelKey: "settings.appearance.dark", icon: Moon },
  { key: "oled", labelKey: "settings.appearance.oled", icon: Smartphone },
  { key: "system", labelKey: "settings.appearance.system", icon: Monitor },
] as const;

export function AppearanceTab() {
  const t = useT();
  const { theme, setTheme } = useTheme();

  return (
    <div>
      <h2 className="mb-1 text-lg font-semibold text-[var(--foreground)]">
        {t("settings.appearance.title")}
      </h2>
      <p className="mb-6 text-sm text-[var(--muted-foreground)]">
        {t("settings.appearance.themeSubtitle")}
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-lg">
        {THEMES.map((item) => {
          const Icon = item.icon;
          const active = theme === item.key;
          return (
            <button
              key={item.key}
              onClick={() => setTheme(item.key)}
              aria-pressed={active}
              className={cn(
                "flex flex-col items-center gap-2 rounded-xl border p-4 transition",
                active
                  ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]"
                  : "border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
              )}
            >
              <Icon className="h-6 w-6" />
              <span className="text-sm font-medium">{t(item.labelKey)}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-8 border-t border-[var(--border)] pt-6">
        <h2 className="mb-1 text-lg font-semibold text-[var(--foreground)]">
          {t("language.label")}
        </h2>
        <p className="mb-4 text-sm text-[var(--muted-foreground)]">
          {t("language.description")}
        </p>
        <LanguageSwitcher variant="full" />
      </div>
    </div>
  );
}
