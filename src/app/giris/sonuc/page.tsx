"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { useT } from "@/i18n";
import { webOAuthStorageKey } from "@/components/auth/account-entry";
import { AuthCard, AuthError, authErrorText, authLink } from "@/components/auth/auth-form";

export default function OAuthResultPage() {
  const t = useT();
  const [error, setError] = useState("");
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    async function finish() {
      try {
        const stored = sessionStorage.getItem(webOAuthStorageKey);
        sessionStorage.removeItem(webOAuthStorageKey);
        if (!stored) {
          setError(t("auth.loginTimeout"));
          return;
        }
        const response = await fetch("/api/auth/oauth/exchange", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: stored,
        });
        const data = await response.json();
        if (response.ok && data.success) {
          window.location.replace("/");
          return;
        }
        setError(authErrorText(t, data.error));
      } catch {
        setError(t("auth.loginGenericError"));
      }
    }
    void finish();
  }, [t]);
  return (
    <AuthCard title={t("auth.providerResult")} description={t("auth.providerResultDescription")}>
      {error ? (
        <>
          <AuthError error={error} />
          <Link href="/giris" className={authLink}>{t("auth.goLogin")}</Link>
          <Link href="/iletisim" className={`ms-4 ${authLink}`}>{t("auth.getHelp")}</Link>
        </>
      ) : <Loader2 className="animate-spin" aria-hidden="true" />}
    </AuthCard>
  );
}
