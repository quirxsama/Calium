"use client";

import { useLocale } from "@/i18n";

/** A serialized timestamp keeps server fetching and default-TR metadata intact. */
export function PublicDate({ value }: { value: string }) {
  const { locale } = useLocale();
  return (
    <time dateTime={value}>
      {new Intl.DateTimeFormat(locale === "tr" ? "tr-TR" : "en-US", {
        timeZone: "Europe/Istanbul",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date(value))}
    </time>
  );
}
