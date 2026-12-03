import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser, setSessionCookie } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/password";
import { credentialsConflict, credentialsSchema, isUniqueConstraint } from "@/lib/auth/registration";
import { signToken } from "@/lib/auth/jwt";
import { getClientIp, rateLimit } from "@/lib/auth/rate-limit";
import { configuration, digest, nonce, providers, seal, unseal, validVerifier } from "@/server/integrations/core.mjs";
import { providerAuthDecision } from "@/server/integrations/auth-policy.mjs";
import { identity, tokens } from "@/server/integrations/providers.mjs";
import { z } from "zod";

export const runtime = "nodejs";

const startSchema = z.object({
  intent: z.enum(["login", "signup", "link", "reauth"]),
  platform: z.enum(["mobile", "web"]),
  challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
}).strict();
const transactionIdSchema = z.string().min(1).max(100).regex(/^[a-zA-Z0-9_-]+$/);
const exchangeSchema = z.object({
  transactionId: transactionIdSchema,
  verifier: z.string().min(43).max(128),
  cancel: z.boolean().optional(),
}).strict();
const completeSchema = credentialsSchema.extend({
  transactionId: transactionIdSchema,
  enableProviderLogin: z.boolean(),
}).strict();

const userFields = {
  id: true, email: true, username: true, displayName: true, avatarUrl: true, bio: true,
  role: true, profilePublic: true, listsPublic: true, historyPublic: true, commentsPublic: true,
} as const;
const noStore = { "Cache-Control": "no-store" };
const cookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const,
  path: "/api/auth/oauth", maxAge: 600,
};
const cookieName = (id: string) => `oauth_${id}`;
const startCookieName = (id: string) => `oauth_start_${id}`;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: noStore });
const isAuthIntent = (intent: string) => intent === "login" || intent === "signup";
const page = (ok: boolean) => new NextResponse(
  `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Calium</title></head><body><h1>${ok ? "İşlem tamamlandı" : "İşlem tamamlanamadı"}</h1><p>Calium uygulamasına dönüp devam edebilirsin.</p></body></html>`,
  { status: ok ? 200 : 400, headers: {
    ...noStore, "Content-Type": "text/html; charset=utf-8", "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  } },
);

function redirect(origin: string, path: string) {
  const response = NextResponse.redirect(new URL(path, origin), 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

async function exchange(body: unknown, ip: string) {
  const parsed = exchangeSchema.safeParse(body);
  if (!parsed.success) return fail("invalid_request");
  const { transactionId, verifier, cancel } = parsed.data;
  const transaction = await prisma.oAuthTransaction.findUnique({ where: { id: transactionId } });
  if (!transaction || !validVerifier(verifier, transaction.challenge)) return fail("invalid_transaction", 403);
  if (transaction.expiresAt <= new Date()) return fail("expired", 410);
  if (cancel) {
    const result = await prisma.oAuthTransaction.updateMany({
      where: { id: transactionId, status: { in: ["pending", "processing", "onboarding", "ready", "login_ready", "signup_ready", "reauth_ready"] } },
      data: { status: "cancelled", verifier: null },
    });
    return result.count ? NextResponse.json({ cancelled: true }, { headers: noStore }) : fail("already_consumed", 409);
  }
  if (["pending", "processing", "onboarding"].includes(transaction.status)) {
    return NextResponse.json({ pending: true }, { headers: noStore });
  }
  const auth = isAuthIntent(transaction.intent);
  const validStatus = auth
    ? transaction.status === "login_ready" || transaction.status === "signup_ready"
    : transaction.intent === "reauth" ? transaction.status === "reauth_ready" : transaction.status === "ready";
  if (!validStatus || !transaction.userId) {
    return fail(transaction.error ?? "invalid_transaction", transaction.status === "consumed" ? 409 : 403);
  }

  const user = await prisma.$transaction(async (db) => {
    const consumed = await db.oAuthTransaction.updateMany({
      where: { id: transaction.id, status: transaction.status, expiresAt: { gt: new Date() } },
      data: { status: transaction.intent === "reauth" ? "reauth_consumed" : "consumed", verifier: null },
    });
    if (!consumed.count) return null;
    if (transaction.status === "login_ready" || transaction.status === "reauth_ready") {
      const providerUserId = unseal(transaction.verifier!, transaction.id);
      const identity = await db.oAuthLoginIdentity.findUnique({
        where: { provider_providerUserId: { provider: transaction.provider, providerUserId } },
      });
      if (!identity?.enabled || identity.userId !== transaction.userId) return null;
    }
    const user = await db.user.findUnique({ where: { id: transaction.userId! }, select: userFields });
    if (user && auth) await db.loginIp.create({ data: { userId: user.id, ip } });
    return user;
  });
  if (!user) return fail("invalid_transaction", 403);

  if (auth) {
    const token = await signToken(
      user.id, user.role, transaction.status === "login_ready" ? transaction.provider : undefined,
    );
    const response = NextResponse.json(
      transaction.platform === "web" ? { success: true, user } : { success: true, token, user },
      { headers: noStore },
    );
    if (transaction.platform === "web") response.cookies.set(setSessionCookie(token));
    return response;
  }
  return NextResponse.json(
    transaction.intent === "link" ? { linked: true } : { reauthenticated: true, reauthToken: transaction.id },
    { headers: noStore },
  );
}

async function complete(req: NextRequest, body: unknown, ip: string) {
  const limit = rateLimit(ip, { bucket: "oauth-complete", max: 8, windowMs: 60000 });
  if (!limit.ok) return fail("rate_limited", 429);
  const parsed = completeSchema.safeParse(body);
  if (!parsed.success) return fail("invalid_credentials");
  const { transactionId, email, username, password, enableProviderLogin } = parsed.data;
  const transaction = await prisma.oAuthTransaction.findUnique({ where: { id: transactionId } });
  const browser = req.cookies.get(cookieName(transactionId))?.value;
  if (!transaction || !isAuthIntent(transaction.intent) || transaction.status !== "onboarding" ||
      !transaction.verifier || !browser || digest(browser) !== transaction.browserHash ||
      req.headers.get("origin") !== configuration(transaction.provider).origin) return fail("invalid_transaction", 403);
  if (transaction.expiresAt <= new Date()) return fail("expired", 410);

  const providerUserId = unseal(transaction.verifier, transaction.id);
  const passwordHash = await hashPassword(password);
  try {
    await prisma.$transaction(async (db) => {
      const claimed = await db.oAuthTransaction.updateMany({
        where: { id: transaction.id, status: "onboarding", expiresAt: { gt: new Date() } },
        data: { status: "signup_ready", verifier: null },
      });
      if (!claimed.count) throw new Error("invalid_transaction");
      const providerKey = { provider: transaction.provider, providerUserId };
      const [loginIdentity, syncIdentity] = await Promise.all([
        db.oAuthLoginIdentity.findUnique({ where: { provider_providerUserId: providerKey } }),
        db.integration.findUnique({ where: { provider_providerUserId: providerKey } }),
      ]);
      if (loginIdentity || syncIdentity) throw new Error("account_exists");
      const conflict = await credentialsConflict(db, { email, username });
      if (conflict) throw new Error(conflict);
      const user = await db.user.create({
        data: {
          email, username: username.toLowerCase(), displayName: username, passwordHash,
          preference: { create: {} },
          loginIdentities: { create: { ...providerKey, enabled: enableProviderLogin } },
        },
        select: { id: true },
      });
      await db.oAuthTransaction.update({ where: { id: transaction.id }, data: { userId: user.id } });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (["account_exists", "email_taken", "username_taken", "invalid_transaction"].includes(message)) {
      return fail(message, 409);
    }
    if (isUniqueConstraint(error)) return fail("account_exists", 409);
    throw error;
  }
  const response = NextResponse.json({ success: true, platform: transaction.platform }, { headers: noStore });
  response.cookies.set(cookieName(transaction.id), "", { ...cookieOptions, maxAge: 0 });
  return response;
}

export async function POST(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const ip = getClientIp(req);
  // Integration clients poll while the browser is open.
  const limit = rateLimit(ip, { bucket: "oauth", max: 60, windowMs: 60000 });
  if (!limit.ok) return fail("rate_limited", 429);
  let body: unknown;
  try { body = await req.json(); } catch { return fail("invalid_request"); }
  if (path.length === 1 && path[0] === "exchange") return exchange(body, ip);
  if (path.length === 1 && path[0] === "complete") return complete(req, body, ip);
  if (path.length !== 2 || path[1] !== "start" || !providers.includes(path[0])) return fail("not_found", 404);
  const provider = path[0];
  const config = configuration(provider);
  if (!config.configured) return fail("integration_not_configured", 503);
  const parsed = startSchema.safeParse(body);
  if (!parsed.success) return fail("invalid_request");
  const { intent, platform, challenge } = parsed.data;
  const user = await getCurrentUser();
  const auth = isAuthIntent(intent);
  if (!auth && !user) return fail("unauthorized", 401);
  if (auth && user) return fail("already_signed_in", 409);
  const origin = req.headers.get("origin");
  if (origin && origin !== config.origin) return fail("invalid_origin", 403);
  if (platform === "web" && origin !== config.origin) return fail("invalid_origin", 403);
  if (!auth && !origin && !req.headers.get("authorization")?.startsWith("Bearer ")) return fail("invalid_origin", 403);
  const state = nonce();
  const browser = platform === "web" ? nonce() : null;
  const transaction = await prisma.oAuthTransaction.create({ data: {
    provider, intent, platform, challenge, stateHash: digest(state), userId: auth ? null : user!.id,
    browserHash: browser ? digest(browser) : null,
    verifier: provider === "mal" ? seal(nonce(), state) : null, expiresAt: new Date(Date.now() + 10 * 60000),
  } });
  const response = NextResponse.json({
    authorizationUrl: `${config.origin}/api/auth/oauth/${provider}/authorize?state=${state}`,
    transactionId: transaction.id,
    expiresAt: transaction.expiresAt,
  }, { headers: noStore });
  if (browser) response.cookies.set(startCookieName(transaction.id), browser, cookieOptions);
  return response;
}

export async function GET(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  if (path.length !== 2 || !providers.includes(path[0]) || !["authorize", "callback"].includes(path[1])) {
    return fail("not_found", 404);
  }
  const provider = path[0];
  const config = configuration(provider);
  if (!config.configured) return fail("integration_not_configured", 503);
  const state = req.nextUrl.searchParams.get("state");
  if (!state || !/^[A-Za-z0-9_-]{43}$/.test(state)) return page(false);
  const transaction = await prisma.oAuthTransaction.findUnique({ where: { stateHash: digest(state) } });
  if (!transaction || transaction.provider !== provider || transaction.expiresAt <= new Date() || transaction.status !== "pending") {
    return page(false);
  }
  const webAuth = transaction.platform === "web" && isAuthIntent(transaction.intent);
  if (path[1] === "authorize") {
    if (transaction.platform === "web") {
      const started = req.cookies.get(startCookieName(transaction.id))?.value;
      if (!started || digest(started) !== transaction.browserHash) return page(false);
    } else if (transaction.browserHash) {
      return page(false);
    }
    const browser = nonce();
    const bound = await prisma.oAuthTransaction.updateMany({
      where: { id: transaction.id, browserHash: transaction.browserHash, status: "pending" },
      data: { browserHash: digest(browser) },
    });
    if (!bound.count) return page(false);
    const url = new URL(provider === "mal" ? "https://myanimelist.net/v1/oauth2/authorize" : "https://anilist.co/api/v2/oauth/authorize");
    url.search = new URLSearchParams({
      response_type: "code", client_id: config.id!, redirect_uri: config.redirectUri, state,
      ...(provider === "mal" ? { code_challenge: unseal(transaction.verifier!, state), code_challenge_method: "plain" } : {}),
    }).toString();
    const response = NextResponse.redirect(url);
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    response.cookies.set(cookieName(transaction.id), browser, cookieOptions);
    if (transaction.platform === "web") response.cookies.set(startCookieName(transaction.id), "", { ...cookieOptions, maxAge: 0 });
    return response;
  }
  const browser = req.cookies.get(cookieName(transaction.id))?.value;
  if (!browser || digest(browser) !== transaction.browserHash) return page(false);
  const claimed = await prisma.oAuthTransaction.updateMany({
    where: { id: transaction.id, status: "pending", expiresAt: { gt: new Date() } },
    data: { status: "processing" },
  });
  if (!claimed.count) return page(false);
  try {
    const code = req.nextUrl.searchParams.get("code");
    if (req.nextUrl.searchParams.has("error") || !code || code.length > 8192) throw new Error("authorization_denied");
    const credentials = await tokens(provider, {
      grant_type: "authorization_code", code, redirect_uri: config.redirectUri,
      ...(provider === "mal" ? { code_verifier: unseal(transaction.verifier!, state) } : {}),
    });
    const account = await identity(provider, credentials.access_token);
    const outcome = await prisma.$transaction(async (db) => {
      const providerKey = { provider, providerUserId: account.id };
      const loginIdentity = await db.oAuthLoginIdentity.findUnique({ where: { provider_providerUserId: providerKey } });
      const existingSync = await db.integration.findUnique({ where: { provider_providerUserId: providerKey } });
      const finish = async (status: string, userId: string | null, verifier: string | null = null) => {
        const updated = await db.oAuthTransaction.updateMany({
          where: { id: transaction.id, status: "processing", expiresAt: { gt: new Date() } },
          data: { status, userId, verifier },
        });
        if (!updated.count) throw new Error("invalid_transaction");
        return status;
      }
      if (isAuthIntent(transaction.intent)) {
        const decision = providerAuthDecision(transaction.intent, loginIdentity, !!existingSync);
        if (decision === "login_ready" && loginIdentity) {
          return finish(decision, loginIdentity.userId, seal(account.id, transaction.id));
        }
        if (decision === "onboarding") {
          return finish(decision, null, seal(account.id, transaction.id));
        }
        throw new Error(decision);
      }
      const userId = transaction.userId!;
      if (transaction.intent === "reauth") {
        if (!loginIdentity?.enabled || loginIdentity.userId !== userId) throw new Error("identity_mismatch");
        return finish("reauth_ready", userId, seal(account.id, transaction.id));
      }
      if ((existingSync && existingSync.userId !== userId) ||
          (loginIdentity && loginIdentity.userId !== userId)) throw new Error("already_linked");
      const current = await db.integration.findUnique({ where: { userId_provider: { userId, provider } } });
      if (current && current.providerUserId !== account.id) throw new Error("provider_already_connected");
      if (current?.leaseUntil && current.leaseUntil > new Date()) throw new Error("integration_busy");
      const data = {
        providerUserId: account.id, username: account.username,
        credentials: seal(JSON.stringify(credentials), `${provider}:${userId}`),
        expiresAt: new Date(Date.now() + credentials.expires_in * 1000),
        status: "connected", error: null, nextRunAt: new Date(), attempts: 0,
      };
      await db.integration.upsert({ where: { userId_provider: { userId, provider } }, create: { userId, provider, ...data }, update: data });
      return finish("ready", userId);
    });
    if (outcome === "onboarding") return redirect(config.origin, `/kayit/tamamla/${transaction.id}`);
    const response = webAuth ? redirect(config.origin, "/giris/sonuc") : page(true);
    response.cookies.set(cookieName(transaction.id), "", { ...cookieOptions, maxAge: 0 });
    return response;
  } catch (error) {
    const allowed = ["authorization_denied", "already_linked", "identity_mismatch", "provider_already_connected",
      "integration_busy", "sync_only", "invalid_transaction", "provider_login_disabled", "account_exists"];
    const message = error instanceof Error && allowed.includes(error.message) ? error.message : "authorization_failed";
    await prisma.oAuthTransaction.updateMany({
      where: { id: transaction.id, status: "processing" }, data: { status: "failed", error: message, verifier: null },
    });
    const response = webAuth ? redirect(config.origin, "/giris/sonuc") : page(false);
    response.cookies.set(cookieName(transaction.id), "", { ...cookieOptions, maxAge: 0 });
    return response;
  }
}
