"use client";

import { Languages } from "lucide-react";
import { LOCALES, LOCALE_META } from "@/i18n/config";
import { useLocale } from "@/i18n/context";
import { cn } from "@/lib/utils";

/**
 * Dil değiştirici.
 * - `compact`: navbar/footer için küçük TR | EN düğmesi
 * - `full`: ayarlar sayfası için açıklamalı, büyük seçim kartları
 */
export function LanguageSwitcher({
  variant = "compact",
  className,
}: {
  variant?: "compact" | "full";
  className?: string;
}) {
  const { locale, setLocale, t } = useLocale();

  if (variant === "full") {
    return (
      <div className={className}>
        <div className="grid max-w-lg grid-cols-2 gap-3">
          {LOCALES.map((code) => {
            const meta = LOCALE_META[code];
            const active = locale === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => setLocale(code)}
                aria-pressed={active}
                lang={meta.htmlLang}
                className={cn(
                  "flex flex-col items-start gap-1 rounded-xl border p-4 text-left transition",
                  active
                    ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]"
                    : "border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
                )}
              >
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <span aria-hidden="true">{meta.flag}</span>
                  {meta.label}
                </span>
                <span className="text-xs uppercase tracking-wider opacity-70">
                  {meta.short} · {meta.htmlLang}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-[var(--muted-foreground)]">{t("language.savedHint")}</p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--card)] p-0.5",
        className
      )}
      role="group"
      aria-label={t("language.switchAria")}
    >
      <Languages
        aria-hidden="true"
        className="ml-1.5 h-3.5 w-3.5 text-[var(--muted-foreground)]"
      />
      {LOCALES.map((code) => {
        const active = locale === code;
        return (
          <button
            key={code}
            type="button"
            onClick={() => setLocale(code)}
            aria-pressed={active}
            aria-label={LOCALE_META[code].label}
            lang={LOCALE_META[code].htmlLang}
            className={cn(
              "inline-flex h-7 min-w-8 items-center justify-center rounded-full px-2 text-[11px] font-semibold uppercase tracking-wide transition",
              active
                ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            )}
          >
            {LOCALE_META[code].short}
          </button>
        );
      })}
    </div>
  );
}
