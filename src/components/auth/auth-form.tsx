"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useT } from "@/i18n";
import type { TFunction } from "@/i18n";

export const authInput = "w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]";
export const authPrimaryButton = "flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-3 text-sm font-semibold text-[var(--primary-foreground)] transition hover:opacity-90 disabled:opacity-60";
export const authSecondaryButton = "flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-3 text-sm font-semibold transition hover:border-[var(--primary)] disabled:opacity-60";
export const authLink = "font-medium text-[var(--primary)] hover:underline";

export function AuthCard({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const t = useT();
  return (
    <section className="mx-auto flex min-h-[72vh] w-full max-w-md items-center px-4 py-10 sm:py-16">
      <div className="w-full rounded-3xl border border-[var(--border)] bg-[var(--card)] px-5 py-7 shadow-xl shadow-black/10 sm:px-8">
        <header className="mb-6">
          <Link href="/" className="mb-4 inline-flex items-center gap-2.5 text-sm font-semibold">
            <Image src="/icon.webp" alt="" width={34} height={34} className="rounded-lg" />
            Calium
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">{description}</p>
        </header>
        {children}
        <Link href="/kesfet" className="mt-5 block text-center text-sm text-[var(--muted-foreground)] hover:underline">
          {t("auth.guest")}
        </Link>
      </div>
    </section>
  );
}

export function AuthError({ error }: { error: string }) {
  if (!error) return null;
  return <p role="alert" className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-3 text-sm text-[var(--foreground)]">{error}</p>;
}

export type Credentials = { email: string; username: string; password: string };

export function CredentialForm({
  mode, busy, submitText, onSubmit, children,
}: {
  mode: "login" | "register";
  busy: boolean;
  submitText: string;
  onSubmit: (credentials: Credentials) => void;
  children?: ReactNode;
}) {
  const t = useT();
  const [showPassword, setShowPassword] = useState(false);
  const registration = mode === "register";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSubmit({
      email: String(form.get("email") ?? "").trim(),
      username: String(form.get("username") ?? "").trim(),
      password: String(form.get("password") ?? ""),
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {registration && (
        <label className="block text-sm font-medium">
          {t("auth.username")}
          <input name="username" required autoComplete="username" minLength={3} maxLength={20}
            pattern="[A-Za-z0-9_]+" placeholder={t("auth.usernamePlaceholder")} aria-describedby="auth-username-hint"
            className={`mt-1.5 ${authInput}`} />
          <span id="auth-username-hint" className="mt-1 block text-xs font-normal text-[var(--muted-foreground)]">{t("auth.usernameHint")}</span>
        </label>
      )}
      <label className="block text-sm font-medium">
        {t("auth.email")}
        <input name="email" type="email" required maxLength={254} autoComplete={registration ? "email" : "username"}
          placeholder={t("auth.emailPlaceholder")} className={`mt-1.5 ${authInput}`} />
      </label>
      <div>
        <label htmlFor="auth-password" className="text-sm font-medium">{t("auth.password")}</label>
        <div className="relative mt-1.5">
          <input id="auth-password" name="password" required type={showPassword ? "text" : "password"}
            minLength={registration ? 6 : undefined} maxLength={registration ? 72 : undefined}
            autoComplete={registration ? "new-password" : "current-password"}
            className={`${authInput} pe-12`} />
          <button type="button" onClick={() => setShowPassword((value) => !value)}
            aria-label={t(showPassword ? "auth.hidePassword" : "auth.showPassword")}
            aria-pressed={showPassword}
            className="absolute inset-y-0 end-0 grid w-11 place-items-center text-[var(--muted-foreground)]">
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        {registration && <p className="mt-1 text-xs text-[var(--muted-foreground)]">{t("auth.passwordPlaceholder")}</p>}
      </div>
      {children}
      <button type="submit" disabled={busy} className={authPrimaryButton}>
        {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
        {submitText}
      </button>
    </form>
  );
}

export function authErrorText(t: TFunction, code: unknown): string {
  const codes: Record<string, string> = {
    invalid_credentials: "invalidCredentials",
    email_taken: "emailTaken",
    username_taken: "usernameTaken",
    rate_limited: "tooManyRequests",
    expired: "loginTimeout",
    invalid_transaction: "loginTimeout",
    account_exists: "accountExists",
    authorization_denied: "providerDenied",
    integration_not_configured: "providerUnavailable",
    already_signed_in: "alreadySignedIn",
    sync_only: "syncOnly",
    provider_login_disabled: "providerDisabled",
    password_required: "passwordMismatch",
  };
  const known = typeof code === "string" && Object.hasOwn(codes, code) ? codes[code] : null;
  return t(`auth.${known ?? "loginGenericError"}`);
}
