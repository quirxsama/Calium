"use client";

import { createElement } from "react";
import { useT, type TVars } from "@/i18n";

/**
 * Sunucu bileşenlerinde (metadata üreten, ISR kullanan sayfalar) tek bir metni
 * çevirmek için kullanılan istemci yaprağı. Sunucu tarafında varsayılan dil
 * render edilir, hidrasyondan sonra seçili dile geçer.
 */
export function T({
  k,
  vars,
  varKeys,
  as = "span",
  className,
}: {
  k: string;
  vars?: TVars;
  /** Değeri anahtar olan değişkenler; istemcide aktif dile çevrilir. */
  varKeys?: string[];
  as?: "span" | "p" | "h1" | "h2" | "h3" | "div";
  className?: string;
}) {
  const t = useT();
  const resolved =
    vars && varKeys?.length
      ? Object.fromEntries(
          Object.entries(vars).map(([name, value]) => [
            name,
            varKeys.includes(name) && typeof value === "string" ? t(value) : value,
          ])
        )
      : vars;
  return createElement(as, { className }, t(k, resolved));
}
