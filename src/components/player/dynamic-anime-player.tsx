"use client";

import dynamic from "next/dynamic";

export const DynamicAnimePlayer = dynamic(() => import("./anime-player").then((module) => module.AnimePlayer), {
  ssr: false,
  loading: () => <div className="aspect-video w-full rounded-xl bg-[var(--muted)] skeleton" />,
});
