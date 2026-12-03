"use client";

import { useEffect, useState } from "react";
import { useT } from "@/i18n";
import { useAuth } from "@/lib/auth/context";
import {
  AuthError, authErrorText, authInput, authSecondaryButton, CredentialForm, type Credentials,
} from "@/components/auth/auth-form";

type Provider = "anilist" | "mal";
type AccountMethods = { canComplete: boolean; loginProviders: Provider[] };

export function AccountCredentials() {
  const t = useT();
  const { user, refresh } = useAuth();
  const [methods, setMethods] = useState<AccountMethods | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/account/credentials", { signal: controller.signal })
      .then(async (response) => {
        if (response.ok) setMethods(await response.json());
      }).catch(() => {});
    return () => controller.abort();
  }, [user?.id]);

  async function save(method: "POST" | "DELETE", body: Credentials | { provider: Provider; password: string }) {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const response = await fetch("/api/account/credentials", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (response.ok && data.success) {
        if ("provider" in body) {
          setMethods((current) => current && {
            ...current, loginProviders: current.loginProviders.filter((provider) => provider !== body.provider),
          });
        } else {
          setMethods((current) => current && { ...current, canComplete: false });
        }
        await refresh();
        setSaved(true);
      } else {
        setError(authErrorText(t, data.error));
      }
    } catch {
      setError(t("auth.loginGenericError"));
    } finally {
      setBusy(false);
    }
  }

  if (!methods || (!methods.canComplete && !methods.loginProviders.length && !saved)) return null;
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 sm:p-6">
      <h3 className="font-semibold">{t(methods.canComplete ? "auth.finishTitle" : "auth.loginMethods")}</h3>
      <p className="mb-4 mt-1 text-sm text-[var(--muted-foreground)]">
        {t(methods.canComplete ? "auth.legacyDescription" : "auth.loginMethodsDescription")}
      </p>
      <AuthError error={error} />
      {saved && <p role="status" className="mb-4 text-sm text-[var(--primary)]">{t("auth.credentialsSaved")}</p>}
      {methods.canComplete && (
        <CredentialForm mode="register" busy={busy} submitText={t("auth.finishAction")}
          onSubmit={(credentials) => save("POST", credentials)} />
      )}
      {methods.loginProviders.map((provider) => {
        const name = provider === "anilist" ? "AniList" : "MyAnimeList";
        return (
          <form key={provider} className="mt-4 space-y-2" onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            void save("DELETE", { provider, password: String(new FormData(form).get("password") ?? "") });
          }}>
            <label className="block text-sm">
              {name} · {t("auth.password")}
              <input name="password" type="password" autoComplete="current-password" required className={`mt-1.5 ${authInput}`} />
            </label>
            <button className={authSecondaryButton} type="submit" disabled={busy}>
              {t("auth.disableProviderLogin", { provider: name })}
            </button>
          </form>
        );
      })}
    </section>
  );
}
