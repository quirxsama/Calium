import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { credentialsConflict, credentialsSchema, isUniqueConstraint, legacySocialUsername } from "@/lib/auth/registration";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { getClientIp, rateLimit } from "@/lib/auth/rate-limit";
import { z } from "zod";

const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers });

function canComplete(account: { email: string | null; passwordHash: string | null; username: string; role: string }) {
  return account.role === "user" && !account.email && !account.passwordHash && legacySocialUsername.test(account.username);
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return fail("unauthorized", 401);
  const account = await prisma.user.findUnique({
    where: { id: user.id },
    select: { email: true, passwordHash: true, username: true, role: true, loginIdentities: {
      where: { enabled: true }, select: { provider: true },
    } },
  });
  if (!account) return fail("unauthorized", 401);
  return NextResponse.json({
    canComplete: canComplete(account),
    loginProviders: account.loginIdentities.map((identity) => identity.provider),
  }, { headers });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail("unauthorized", 401);
  if (!rateLimit(getClientIp(req), { bucket: "legacy-credentials", max: 5, windowMs: 60000 }).ok) {
    return fail("rate_limited", 429);
  }
  const parsed = credentialsSchema.strict().safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("invalid_credentials");
  const account = await prisma.user.findUnique({
    where: { id: user.id }, select: { email: true, passwordHash: true, username: true, role: true },
  });
  if (!account || !canComplete(account)) return fail("invalid_transaction", 409);
  const { email, username, password } = parsed.data;
  const passwordHash = await hashPassword(password);
  try {
    const error = await prisma.$transaction(async (db) => {
      const conflict = await credentialsConflict(db, { email, username });
      if (conflict) return conflict;
      const updated = await db.user.updateMany({
        where: { id: user.id, role: "user", username: account.username, email: null, passwordHash: null },
        data: { email, username: username.toLowerCase(), displayName: user.displayName ?? username, passwordHash },
      });
      if (!updated.count) return "invalid_transaction";
      await db.preference.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
      return null;
    });
    if (error) return fail(error, 409);
  } catch (error) {
    if (isUniqueConstraint(error)) return fail("account_exists", 409);
    throw error;
  }
  return NextResponse.json({ success: true }, { headers });
}

const disableSchema = z.object({ provider: z.enum(["anilist", "mal"]), password: z.string().min(1) }).strict();

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail("unauthorized", 401);
  if (!rateLimit(getClientIp(req), { bucket: "disable-provider-login", max: 5, windowMs: 60000 }).ok) {
    return fail("rate_limited", 429);
  }
  const parsed = disableSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("invalid_request");
  const account = await prisma.user.findUnique({
    where: { id: user.id }, select: { email: true, passwordHash: true },
  });
  if (!account?.email || !account.passwordHash || !(await verifyPassword(parsed.data.password, account.passwordHash))) {
    return fail("password_required", 403);
  }
  await prisma.oAuthLoginIdentity.updateMany({
    where: { userId: user.id, provider: parsed.data.provider, user: { passwordHash: account.passwordHash, email: account.email } },
    data: { enabled: false },
  });
  return NextResponse.json({ success: true }, { headers });
}
