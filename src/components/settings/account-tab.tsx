"use client";
import { useT } from "@/i18n";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/context";
import { AccountCredentials } from "@/components/settings/account-credentials";
import { Loader2, KeyRound, Mail, Trash2, AlertTriangle, Shield, BellOff, Lock, Users } from "lucide-react";

export function AccountTab() {
  const t = useT();
  const { user, logout } = useAuth();
  const router = useRouter();

  return (
    <div className="space-y-8">
      <div>
        <h2 className="mb-1 text-lg font-semibold text-[var(--foreground)]">{t("settings.tabs.account")}</h2>
        <p className="mb-6 text-sm text-[var(--muted-foreground)]">{t("accountSettings.subtitle")}</p>
      </div>

      <AccountCredentials />
      <PrivacySection />
      {user?.email && <ChangePasswordSection />}
      {user?.email && <ChangeEmailSection email={user.email} />}
      <DeleteAccountSection
        onDeleted={async () => {
          await logout();
          router.push("/");
        }}
      />
    </div>
  );
}

function PrivacySection() {
  const t = useT();
  const { user, refresh } = useAuth();
  const [isPrivate, setIsPrivate] = useState<boolean>(!!user?.isPrivate);
  const [dnd, setDnd] = useState<boolean>(!!user?.dndEnabled);
  const [offlineInvites, setOfflineInvites] = useState<boolean>(!!user?.allowOfflineInvites);
  const [savingKey, setSavingKey] = useState<"isPrivate" | "dndEnabled" | "allowOfflineInvites" | null>(null);

  async function save(key: "isPrivate" | "dndEnabled" | "allowOfflineInvites", value: boolean) {
    setSavingKey(key);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: value }),
      });
      const data = await res.json();
      if (!data.success) {
        // rollback
        if (key === "isPrivate") setIsPrivate(!value);
        else if (key === "dndEnabled") setDnd(!value);
        else if (key === "allowOfflineInvites") setOfflineInvites(!value);
      } else {
        refresh?.();
      }
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <Section icon={<Shield className="h-5 w-5" />} title={t("accountSettings.privacyTitle")}>
      <Toggle
        icon={<Lock className="h-4 w-4" />}
        label={t("accountSettings.privateProfile")}
        description={t("accountSettings.privateProfileDesc")}
        value={isPrivate}
        loading={savingKey === "isPrivate"}
        onChange={(v) => {
          setIsPrivate(v);
          save("isPrivate", v);
        }}
      />
      <div className="my-4 border-t border-[var(--border)]" />
      <Toggle
        icon={<BellOff className="h-4 w-4" />}
        label={t("accountSettings.dnd")}
        description={t("accountSettings.dndDesc")}
        value={dnd}
        loading={savingKey === "dndEnabled"}
        onChange={(v) => {
          setDnd(v);
          save("dndEnabled", v);
        }}
      />
      <div className="my-4 border-t border-[var(--border)]" />
      <Toggle
        icon={<Users className="h-4 w-4" />}
        label={t("accountSettings.offlineInvites")}
        description={t("accountSettings.offlineInvitesDesc")}
        value={offlineInvites}
        loading={savingKey === "allowOfflineInvites"}
        onChange={(v) => {
          setOfflineInvites(v);
          save("allowOfflineInvites", v);
        }}
      />
    </Section>
  );
}

function Toggle({
  icon,
  label,
  description,
  value,
  loading,
  onChange,
}: {
  icon: React.ReactNode;
  label: string;
  description: string;
  value: boolean;
  loading?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 text-[var(--muted-foreground)]">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{label}</p>
        <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">{description}</p>
      </div>
      <button
        type="button"
        onClick={() => onChange(!value)}
        disabled={loading}
        role="switch"
        aria-checked={value}
        aria-label={label}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-[var(--border)] transition disabled:opacity-50 ${
          value ? "bg-[var(--primary)]" : "bg-[var(--muted)]"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
            value ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

function ChangePasswordSection() {
  const t = useT();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    const res = await fetch("/api/account/password", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await res.json();
    setLoading(false);
    if (data.success) {
      setMessage({ type: "success", text: t("accountSettings.passwordChanged") });
      setCurrentPassword("");
      setNewPassword("");
    } else {
      setMessage({ type: "error", text: data.error ?? t("common.error") });
    }
  }

  return (
    <Section icon={<KeyRound className="h-5 w-5" />} title={t("accountSettings.changePassword")}>
      {message && <Msg {...message} />}
      <form onSubmit={handleSubmit} className="space-y-3">
        <input
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          required
          placeholder={t("accountSettings.currentPassword")}
          autoComplete="current-password"
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm outline-none transition focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/30"
        />
        <input
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
          minLength={6}
          placeholder={t("accountSettings.newPassword")}
          autoComplete="new-password"
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm outline-none transition focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/30"
        />
        <button
          type="submit"
          disabled={loading}
          className="flex items-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] transition hover:opacity-90 disabled:opacity-50"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {t("accountSettings.submitChange")}
        </button>
      </form>
    </Section>
  );
}

function ChangeEmailSection({ email }: { email: string }) {
  const t = useT();
  const [password, setPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    const res = await fetch("/api/account/email", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password, newEmail }),
    });
    const data = await res.json();
    setLoading(false);
    if (data.success) {
      setMessage({ type: "success", text: t("accountSettings.emailChanged") });
      setPassword("");
      setNewEmail("");
    } else {
      setMessage({ type: "error", text: data.error ?? t("common.error") });
    }
  }

  return (
    <Section icon={<Mail className="h-5 w-5" />} title={t("accountSettings.changeEmail")}>
      <p className="mb-3 text-xs text-[var(--muted-foreground)]">{t("accountSettings.currentEmail", { email })}</p>
      {message && <Msg {...message} />}
      <form onSubmit={handleSubmit} className="space-y-3">
        <input
          type="email"
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
          required
          placeholder={t("accountSettings.newEmail")}
          autoComplete="email"
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm outline-none transition focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/30"
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          placeholder={t("accountSettings.confirmCurrentPassword")}
          autoComplete="current-password"
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm outline-none transition focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/30"
        />
        <button
          type="submit"
          disabled={loading}
          className="flex items-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] transition hover:opacity-90 disabled:opacity-50"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {t("accountSettings.submitChange")}
        </button>
      </form>
    </Section>
  );
}

function DeleteAccountSection({ onDeleted }: { onDeleted: () => void }) {
  const t = useT();
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");

  async function handleDelete() {
    setLoading(true);
    setError("");
    const res = await fetch("/api/account/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const data = await res.json();
    setLoading(false);
    if (data.success) {
      onDeleted();
    } else {
      setError(data.error ?? t("common.error"));
    }
  }

  return (
    <Section icon={<Trash2 className="h-5 w-5 text-red-400" />} title={t("accountSettings.deleteAccount")} danger>
      <p className="mb-3 text-sm text-[var(--muted-foreground)]">
        {t("accountSettings.deleteWarning")}
      </p>

      {!confirm ? (
        <button
          onClick={() => setConfirm(true)}
          className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-5 py-2.5 text-sm font-semibold text-red-400 transition hover:bg-red-500/20"
        >
          <AlertTriangle className="h-4 w-4" />
          {t("accountSettings.deleteMyAccount")}
        </button>
      ) : (
        <div className="space-y-3">
          {error && <Msg type="error" text={error} />}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t("accountSettings.confirmPassword")}
            autoComplete="current-password"
            className="w-full rounded-xl border border-red-500/30 bg-[var(--background)] px-4 py-3 text-sm outline-none transition focus:ring-2 focus:ring-red-500/30"
          />
          <div className="flex gap-2">
            <button
              onClick={handleDelete}
              disabled={loading || !password}
              className="flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {t("accountSettings.confirmDelete")}
            </button>
            <button
              onClick={() => {
                setConfirm(false);
                setPassword("");
                setError("");
              }}
              className="rounded-xl border border-[var(--border)] px-5 py-2.5 text-sm text-[var(--muted-foreground)] transition hover:bg-[var(--muted)]"
            >
              {t("common.cancel")}
            </button>
          </div>
        </div>
      )}
    </Section>
  );
}

function Section({
  icon,
  title,
  danger,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-2xl border p-6 ${danger ? "border-red-500/20 bg-red-500/5" : "border-[var(--border)] bg-[var(--card)]"}`}>
      <div className="mb-4 flex items-center gap-2.5">
        <span className={danger ? "text-red-400" : "text-[var(--primary)]"}>{icon}</span>
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{title}</h3>
      </div>
      {children}
    </div>
  );
}

function Msg({ type, text }: { type: "success" | "error"; text: string }) {
  return (
    <div className={`mb-3 rounded-lg border px-4 py-2.5 text-sm ${type === "success" ? "border-green-500/30 bg-green-500/10 text-green-400" : "border-red-500/30 bg-red-500/10 text-red-400"}`}>
      {text}
    </div>
  );
}
