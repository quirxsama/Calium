/**
 * Firefox misreads the `segment_duration` of an empty edit in an MP4 edit
 * list (`elst`): it divides the value by the track media timescale instead of
 * the movie timescale. Anizium's Lavf63 encodes carry an 83 ms empty video
 * edit (366030 / 4410000 s), which Firefox turns into a 4.067 s black delay
 * (366030 / 90000 s) while the audio starts at 0.
 *
 * Rewriting the empty edit to the same duration expressed in the track
 * timescale (83 ms * 90000 = 7470) makes Firefox start the video immediately.
 * Chromium already presents the first frame at t=0, so the rewritten value
 * does not change its playback. The patch is byte-for-byte the same size, so
 * range requests and content lengths stay valid.
 */

const MAX_U64_SAFE = 2 ** 53;

type Box = {
  type: string;
  start: number;
  header: number;
  end: number;
  clipped: boolean;
};

export type Mp4EditListAnalysis =
  | { status: "patch"; offset: number; value: number }
  | { status: "noop" }
  | { status: "incomplete" };

function readU32(buf: Uint8Array, offset: number) {
  return (
    ((buf[offset] << 24) |
      (buf[offset + 1] << 16) |
      (buf[offset + 2] << 8) |
      buf[offset + 3]) >>>
    0
  );
}

function readU64(buf: Uint8Array, offset: number) {
  return readU32(buf, offset) * 0x100000000 + readU32(buf, offset + 4);
}

function readType(buf: Uint8Array, offset: number) {
  return String.fromCharCode(
    buf[offset],
    buf[offset + 1],
    buf[offset + 2],
    buf[offset + 3]
  );
}

function readChildren(buf: Uint8Array, start: number, end: number): Box[] {
  const limit = Math.min(end, buf.length);
  const boxes: Box[] = [];
  let offset = start;

  while (offset + 8 <= limit) {
    let size = readU32(buf, offset);
    let header = 8;

    if (size === 1) {
      if (offset + 16 > limit) break;
      size = readU64(buf, offset + 8);
      header = 16;
    } else if (size === 0) {
      size = end - offset;
    }

    if (size < header) break;

    const clipped = offset + size > limit;
    boxes.push({
      type: readType(buf, offset + 4),
      start: offset,
      header,
      end: clipped ? limit : offset + size,
      clipped,
    });
    if (clipped) break;
    offset += size;
  }

  return boxes;
}

function findBox(boxes: Box[], type: string) {
  return boxes.find((box) => box.type === type);
}

export function analyzeMp4EditList(buf: Uint8Array): Mp4EditListAnalysis {
  if (buf.length < 8) return { status: "incomplete" };

  const firstType = readType(buf, 4);
  if (firstType !== "ftyp" && firstType !== "styp" && firstType !== "moov") {
    return { status: "noop" };
  }

  let offset = 0;
  let moov: Box | null = null;

  while (offset + 8 <= buf.length) {
    let size = readU32(buf, offset);
    let header = 8;

    if (size === 1) {
      if (offset + 16 > buf.length) return { status: "incomplete" };
      size = readU64(buf, offset + 8);
      header = 16;
    } else if (size === 0) {
      size = buf.length - offset;
    }

    if (size < header) return { status: "noop" };

    const type = readType(buf, offset + 4);
    // Video served from a prefix must have its moov first; anything else is
    // out of reach without downloading the whole file.
    if (type === "mdat") return { status: "noop" };
    if (type === "moov") {
      moov = {
        type,
        start: offset,
        header,
        end: offset + size,
        clipped: offset + size > buf.length,
      };
      break;
    }
    if (offset + size > buf.length) return { status: "incomplete" };
    offset += size;
  }

  if (!moov) return { status: "incomplete" };

  const top = readChildren(buf, moov.start + moov.header, moov.end);
  const mvhd = findBox(top, "mvhd");
  if (!mvhd) return { status: "incomplete" };
  if (mvhd.clipped) return { status: "incomplete" };

  const mvhdVersion = buf[mvhd.start + 8];
  if (mvhd.start + (mvhdVersion === 1 ? 32 : 24) > buf.length) {
    return { status: "incomplete" };
  }

  const movieTimescale =
    mvhdVersion === 1 ? readU32(buf, mvhd.start + 28) : readU32(buf, mvhd.start + 20);
  if (!movieTimescale) return { status: "noop" };

  for (const box of top) {
    if (box.type !== "trak") continue;

    const track = readChildren(buf, box.start + box.header, box.end);
    const tkhd = findBox(track, "tkhd");
    if (!tkhd) {
      return box.clipped ? { status: "incomplete" } : { status: "noop" };
    }
    if (tkhd.clipped) return { status: "incomplete" };

    // tkhd stores the presentation size as 16.16 fixed point at its tail.
    const width = readU32(buf, tkhd.end - 8);
    const height = readU32(buf, tkhd.end - 4);
    if (!width || !height) continue;

    const mdia = findBox(track, "mdia");
    if (!mdia) {
      return box.clipped ? { status: "incomplete" } : { status: "noop" };
    }

    const mdhd = findBox(readChildren(buf, mdia.start + mdia.header, mdia.end), "mdhd");
    if (!mdhd) {
      return mdia.clipped || box.clipped ? { status: "incomplete" } : { status: "noop" };
    }
    if (mdhd.clipped) return { status: "incomplete" };

    const mdhdVersion = buf[mdhd.start + 8];
    if (mdhd.start + (mdhdVersion === 1 ? 32 : 24) > buf.length) {
      return { status: "incomplete" };
    }

    const trackTimescale =
      mdhdVersion === 1 ? readU32(buf, mdhd.start + 28) : readU32(buf, mdhd.start + 20);
    if (!trackTimescale) return { status: "noop" };

    const edts = findBox(track, "edts");
    if (!edts) return { status: "noop" };

    const elst = findBox(readChildren(buf, edts.start + edts.header, edts.end), "elst");
    if (!elst) {
      return edts.clipped ? { status: "incomplete" } : { status: "noop" };
    }
    if (elst.clipped) return { status: "incomplete" };

    const version = buf[elst.start + 8];
    const entryCount = readU32(buf, elst.start + 12);
    if (!entryCount) return { status: "noop" };

    const entry = elst.start + 16;
    const entrySize = version === 1 ? 16 : 8;
    if (entry + entrySize > buf.length) return { status: "incomplete" };
    let segmentDuration: number;
    let mediaTime: number;

    if (version === 1) {
      const high = readU32(buf, entry);
      if (high > 0x100000) return { status: "noop" };
      segmentDuration = readU64(buf, entry);
      mediaTime =
        readU32(buf, entry + 8) === 0xffffffff && readU32(buf, entry + 12) === 0xffffffff
          ? -1
          : readU64(buf, entry + 8);
    } else {
      segmentDuration = readU32(buf, entry);
      mediaTime = readU32(buf, entry + 4) | 0;
    }

    if (mediaTime !== -1 || !segmentDuration || segmentDuration > MAX_U64_SAFE) {
      return { status: "noop" };
    }

    const intended = segmentDuration / movieTimescale;
    const misread = segmentDuration / trackTimescale;
    // Only rewrite edits that Firefox would stretch into a visible stall.
    if (intended >= 1 || misread - intended <= 1) return { status: "noop" };

    const value = Math.round(intended * trackTimescale);
    if (!Number.isInteger(value) || value <= 0 || value >= 0xffffffff) {
      return { status: "noop" };
    }

    return { status: "patch", offset: entry, value };
  }

  return moov.clipped ? { status: "incomplete" } : { status: "noop" };
}

export function patchMp4EditListStream(
  body: ReadableStream<Uint8Array>,
  maxScanBytes = 512 * 1024
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let buffered = 0;
  let scanning = true;
  let finished = false;

  const collect = () => {
    const merged = new Uint8Array(buffered);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    chunks.length = 0;
    buffered = 0;
    return merged;
  };

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (scanning) {
        let patch: { offset: number; value: number } | null = null;

        while (!finished) {
          const { done, value } = await reader.read();
          if (done) {
            finished = true;
            break;
          }
          chunks.push(value);
          buffered += value.byteLength;

          const merged = collect();
          chunks.push(merged);
          buffered = merged.byteLength;

          const analysis = analyzeMp4EditList(merged);
          if (analysis.status === "patch") {
            patch = analysis;
            break;
          }
          if (analysis.status === "noop" || buffered >= maxScanBytes) break;
        }

        const merged = collect();
        if (patch && patch.offset + 8 <= merged.byteLength) {
          const view = new DataView(merged.buffer, merged.byteOffset, merged.byteLength);
          view.setUint32(patch.offset, 0, false);
          view.setUint32(patch.offset + 4, patch.value, false);
        }
        scanning = false;
        if (merged.byteLength) controller.enqueue(merged);
        if (finished) controller.close();
        return;
      }

      if (finished) {
        controller.close();
        return;
      }
      const { done, value } = await reader.read();
      if (done) {
        finished = true;
        controller.close();
        return;
      }
      controller.enqueue(value);
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}
