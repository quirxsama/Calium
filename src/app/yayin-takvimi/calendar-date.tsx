"use client";

import { useLocale } from "@/i18n";

export function CalendarDate({ timestamp, relative = false }: { timestamp: number; relative?: boolean }) {
  const { t, locale } = useLocale();
  const date = new Date(timestamp);
  if (!relative) {
    return new Intl.DateTimeFormat(locale, {
      timeZone: "Europe/Istanbul",
      day: "numeric",
      month: "long",
      weekday: "long",
    }).format(date);
  }
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const target = new Date(date);
  target.setUTCHours(0, 0, 0, 0);
  const diff = Math.round((target.getTime() - new Date(`${today}T00:00:00+03:00`).getTime()) / 86_400_000);
  if (diff === 0) return t("calendar.today");
  if (diff === 1) return t("calendar.tomorrow");
  if (diff > 1) return t("calendar.daysLater", { count: diff });
  if (diff === -1) return t("calendar.yesterday");
  return t("calendar.daysAgo", { count: Math.abs(diff) });
}
