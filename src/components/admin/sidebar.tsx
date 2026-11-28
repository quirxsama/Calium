"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Users, Shield, Settings, BarChart3, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";

const NAV = [
  { href: "/admin", labelKey: "admin.nav.dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/kullanicilar", labelKey: "admin.nav.users", icon: Users },
  { href: "/admin/moderasyon", labelKey: "admin.nav.moderation", icon: Shield },
  { href: "/admin/istatistikler", labelKey: "admin.nav.stats", icon: BarChart3 },
  { href: "/admin/apk", labelKey: "admin.nav.apk", icon: Smartphone },
  { href: "/admin/ayarlar", labelKey: "admin.nav.settings", icon: Settings },
];

export function AdminSidebar() {
  const pathname = usePathname();
  const t = useT();

  return (
    <aside className="flex flex-col gap-1">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
        {t("admin.nav.panelLabel")}
      </h2>
      {NAV.map((n) => {
        const Icon = n.icon;
        const active = n.exact
          ? pathname === n.href
          : pathname.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition",
              active
                ? "bg-[var(--primary)]/10 text-[var(--primary)]"
                : "text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
            )}
          >
            <Icon className="h-4 w-4" />
            {t(n.labelKey)}
          </Link>
        );
      })}
    </aside>
  );
}
