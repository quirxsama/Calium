// WS için JWT doğrulama (cookie'den)
import { jwtVerify } from "jose";
import { isProviderSessionActive } from "../integrations/auth-policy.mjs";

const COOKIE_NAME = "calium_session";

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function getSecret() {
  const raw = process.env.JWT_SECRET;
  if (!raw) throw new Error("JWT_SECRET is not set");
  return new TextEncoder().encode(raw);
}

/** Returns { userId, role } or null. */
export async function authenticateRequest(req, db) {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[COOKIE_NAME];
    if (!token) return null;
    const { payload } = await jwtVerify(token, getSecret());
    if (!payload?.sub || !(await isProviderSessionActive(db, payload.sub, payload.oauthProvider))) return null;
    return { userId: String(payload.sub), role: String(payload.role ?? "user") };
  } catch {
    return null;
  }
}
