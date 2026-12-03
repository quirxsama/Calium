"use client";

import { useState } from "react";
import { useT } from "@/i18n";
import { AuthCard, AuthError, authErrorText, CredentialForm, type Credentials } from "./auth-form";

export default function CompleteSignup({ transactionId }: { transactionId: string }) {
  const t = useT();
  const [allowLogin, setAllowLogin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function submit(credentials: Credentials) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/oauth/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...credentials, transactionId, enableProviderLogin: allowLogin }),
      });
      const data = await response.json();
      if (response.ok && data.success) {
        if (data.platform === "web") {
          window.location.replace("/giris/sonuc");
          return;
        }
        setDone(true);
      } else {
        setError(authErrorText(t, data.error));
      }
    } catch {
      setError(t("auth.registerFailed"));
    }
    setBusy(false);
  }

  return (
    <AuthCard title={t(done ? "auth.registrationComplete" : "auth.finishTitle")}
      description={t(done ? "auth.returnToApp" : "auth.finishDescription")}>
      {!done && (
        <>
          <AuthError error={error} />
          <CredentialForm mode="register" busy={busy} submitText={t("auth.finishAction")} onSubmit={submit}>
            <label className="flex items-start gap-3 rounded-xl border border-[var(--border)] p-3 text-sm">
              <input className="mt-0.5 size-4 accent-[var(--primary)]" type="checkbox" checked={allowLogin}
                onChange={(event) => setAllowLogin(event.target.checked)} />
              <span>
                {t("auth.enableProviderLogin")}
                <span className="mt-1 block text-xs text-[var(--muted-foreground)]">{t("auth.enableProviderLoginHint")}</span>
              </span>
            </label>
          </CredentialForm>
        </>
      )}
    </AuthCard>
  );
}
