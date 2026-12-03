"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth/context";
import { useT } from "@/i18n";
import { AuthCard, AuthError, authErrorText, authLink, authSecondaryButton, CredentialForm, type Credentials } from "./auth-form";

export const webOAuthStorageKey = "calium:web-oauth";

export default function AccountEntry({ mode }: { mode: "login" | "register" }) {
  const t = useT();
  const { login, register } = useAuth();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const registration = mode === "register";

  async function submit(credentials: Credentials) {
    setBusy(true);
    setError("");
    try {
      const { email, username, password } = credentials;
      const result = registration ? await register(email, username, password) : await login(email, password);
      if (result.success) {
        window.location.assign("/");
        return;
      }
      setError(result.error || t(registration ? "auth.registerFailed" : "auth.loginFailed"));
    } catch {
      setError(t("auth.loginGenericError"));
    }
    setBusy(false);
  }

  async function startProvider(provider: "anilist" | "mal") {
    setBusy(true);
    setError("");
    try {
      const base64url = (bytes: Uint8Array) =>
        btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
      const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
      const response = await fetch(`/api/auth/oauth/${provider}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: registration ? "signup" : "login", platform: "web", challenge }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(authErrorText(t, data.error));
      } else {
        const authorization = new URL(data.authorizationUrl);
        if (authorization.origin !== window.location.origin) throw new Error("invalid_origin");
        sessionStorage.setItem(webOAuthStorageKey, JSON.stringify({ verifier, transactionId: data.transactionId }));
        window.location.assign(authorization.href);
        return;
      }
    } catch {
      setError(t("auth.loginStartFailed"));
    }
    setBusy(false);
  }

  return (
    <AuthCard title={t(registration ? "auth.registerTitle" : "auth.loginTitle")}
      description={t(registration ? "auth.registerSubtitle" : "auth.loginSubtitle")}>
      <div className="mb-6 grid grid-cols-2 gap-1 rounded-xl bg-[var(--muted)] p-1 text-center text-sm">
        {(["login", "register"] as const).map((entry) => (
          <Link key={entry} href={entry === "login" ? "/giris" : "/kayit"}
            aria-current={mode === entry ? "page" : undefined}
            className={`rounded-lg px-3 py-2 font-medium ${mode === entry ? "bg-[var(--card)] shadow-sm" : "text-[var(--muted-foreground)]"}`}>
            {t(entry === "login" ? "auth.loginAction" : "auth.registerAction")}
          </Link>
        ))}
      </div>
      <AuthError error={error} />
      <CredentialForm mode={mode} busy={busy} onSubmit={submit}
        submitText={t(registration ? "auth.registerAction" : "auth.loginAction")} />

      <div className="my-5 flex items-center gap-3 text-xs text-[var(--muted-foreground)]">
        <span className="h-px flex-1 bg-[var(--border)]" />{t("auth.or")}<span className="h-px flex-1 bg-[var(--border)]" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={busy} onClick={() => startProvider("anilist")} className={authSecondaryButton}
          aria-label={t(registration ? "auth.registerAniList" : "auth.loginWithAniList")}>AniList</button>
        <button type="button" disabled={busy} onClick={() => startProvider("mal")} className={authSecondaryButton}
          aria-label={t(registration ? "auth.registerMal" : "auth.loginWithMal")}>MyAnimeList</button>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-[var(--muted-foreground)]">
        {t(registration ? "auth.providerSignupHint" : "auth.providerLoginHint")}
      </p>
      {!registration && (
        <p className="mt-4 text-xs">
          <Link href="/iletisim" className={authLink}>{t("auth.getHelp")}</Link>
        </p>
      )}
    </AuthCard>
  );
}
