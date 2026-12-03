export const MAX_CLIP_MS = 90_000;

export type ClipCard = {
  id: string;
  animeName: string;
  episodeName: string;
  title: string;
  startMs: number;
  endMs: number;
  isPublic: boolean;
};

export function clipTime(ms: number) {
  const tenths = Math.floor(ms / 100);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, "0")}.${tenths % 10}`;
}
