export const SUBTITLE_SELECTION_STORAGE_KEY = "animes:subtitle-selection";

export type SavedSubtitleSelection =
  | { kind: "track"; label: string; language: string }
  | { kind: "off" };

type SubtitleSelectionStore = Record<string, SavedSubtitleSelection>;

export function normalizeSubtitleLabel(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, " ");
}

function normalizeSelection(value: unknown): SavedSubtitleSelection | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  if (data.kind === "off") return { kind: "off" };
  if (data.kind !== "track" || typeof data.label !== "string") return null;

  const label = data.label.trim();
  if (!label) return null;

  return {
    kind: "track",
    label,
    language: typeof data.language === "string" ? data.language.trim().toLowerCase() : "",
  };
}

function readStore(): SubtitleSelectionStore {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(SUBTITLE_SELECTION_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};

    const store: SubtitleSelectionStore = {};
    for (const [seriesKey, value] of Object.entries(parsed as Record<string, unknown>)) {
      const selection = normalizeSelection(value);
      if (seriesKey && selection) store[seriesKey] = selection;
    }
    return store;
  } catch {
    return {};
  }
}

export function readSubtitleSelection(seriesKey?: string | null): SavedSubtitleSelection | null {
  if (!seriesKey) return null;
  return readStore()[seriesKey] ?? null;
}

export function saveSubtitleSelection(
  seriesKey: string | null | undefined,
  selection: SavedSubtitleSelection
): void {
  if (!seriesKey || typeof window === "undefined") return;
  try {
    const store = readStore();
    store[seriesKey] = selection;
    localStorage.setItem(SUBTITLE_SELECTION_STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* Subtitle playback should still work when storage is unavailable. */
  }
}
