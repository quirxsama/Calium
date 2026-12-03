import { NextResponse } from "next/server";
import { getMobileReleaseCatalog } from "@/lib/mobile-releases";

export const dynamic = "force-dynamic";

export async function GET() {
  const { latest } = await getMobileReleaseCatalog();
  if (!latest) return NextResponse.json({ success: false, release: null });

  const { id, version, versionCode, notes, fileName, fileSize, downloadCount, createdAt, downloadUrl } = latest;
  return NextResponse.json({
    success: true,
    release: { id, version, versionCode, notes, fileName, fileSize, downloadCount, createdAt, downloadUrl },
  });
}
