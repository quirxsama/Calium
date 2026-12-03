import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { prisma } from "@/lib/db";
import { isProviderSessionActive } from "@/server/integrations/auth-policy.mjs";

export interface TokenPayload extends JWTPayload {
  sub: string; // userId
  role: string;
  oauthProvider?: string;
}

function getSecret() {
  const raw = process.env.JWT_SECRET;
  if (!raw) throw new Error("JWT_SECRET is not set");
  return new TextEncoder().encode(raw);
}

export async function signToken(userId: string, role: string, oauthProvider?: string): Promise<string> {
  return new SignJWT({ sub: userId, role, ...(oauthProvider ? { oauthProvider } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getSecret());
}

export async function verifyToken(token: string): Promise<TokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    if (!payload.sub || !(await isProviderSessionActive(prisma, payload.sub, payload.oauthProvider))) return null;
    return payload as TokenPayload;
  } catch {
    return null;
  }
}
