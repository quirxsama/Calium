import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signToken } from "@/lib/auth/jwt";
import { setSessionCookie } from "@/lib/auth/session";
import { credentialsConflict, isUniqueConstraint } from "@/lib/auth/registration";
import { registerSchema } from "@/lib/auth/validation";
import { rateLimit, getClientIp } from "@/lib/auth/rate-limit";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = rateLimit(ip, { bucket: "auth-register", max: 5, windowMs: 60_000 });
  if (!rl.ok) {
    return NextResponse.json({ success: false, error: "Çok fazla istek. Lütfen bekleyin." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Geçersiz istek." }, { status: 400 });
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: parsed.error.issues[0]?.message ?? "Doğrulama hatası." }, { status: 400 });
  }

  const { email, username, password } = parsed.data;

  const passwordHash = await hashPassword(password);
  const result = await prisma.$transaction(async (db) => {
    const conflict = await credentialsConflict(db, { email, username });
    if (conflict) return { conflict, user: null };
    const user = await db.user.create({
      data: {
        email, username: username.toLowerCase(), passwordHash, displayName: username,
        preference: { create: {} }, loginIps: { create: { ip } },
      },
    });
    return { conflict: null, user };
  }).catch((error: unknown) => {
    if (isUniqueConstraint(error)) return { conflict: "account_exists", user: null };
    throw error;
  });
  if (!result.user) {
    const error = result.conflict === "email_taken" ? "E-posta adresi zaten kullanılıyor."
      : result.conflict === "username_taken" ? "Kullanıcı adı zaten kullanılıyor."
      : "E-posta adresi veya kullanıcı adı zaten kullanılıyor.";
    return NextResponse.json({ success: false, error }, { status: 409 });
  }
  const user = result.user;

  const token = await signToken(user.id, user.role);
  const cookie = setSessionCookie(token);

  const res = NextResponse.json({
    success: true,
    token: token,
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      bio: user.bio,
      role: user.role,
      profilePublic: user.profilePublic,
      listsPublic: user.listsPublic,
      historyPublic: user.historyPublic,
      commentsPublic: user.commentsPublic,
    },
  });

  res.cookies.set(cookie);
  return res;
}
