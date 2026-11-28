import { Mail, Shield, Scale, Heart } from "lucide-react";
import { T } from "@/components/i18n/t";

export const metadata = {
  title: "İletişim — Calium",
  description: "Calium iletişim bilgileri, yasal uyarılar ve telif hakları bildirimleri.",
};

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="mb-8 text-3xl font-bold text-[var(--foreground)]"><T k="contactPage.title" /></h1>

      <div className="space-y-8">
        <Section
          icon={<Mail className="h-6 w-6 text-[var(--primary)]" />}
          title={<T k="contactPage.contactTitle" />}
        >
          <p><T k="contactPage.contactBody" /></p>
          <p className="mt-2 font-medium text-[var(--foreground)]">
            info@calium.fun
          </p>
        </Section>

        <Section
          icon={<Shield className="h-6 w-6 text-[var(--primary)]" />}
          title={<T k="contactPage.copyrightTitle" />}
        >
          <p><T k="contactPage.copyrightBody" /></p>
          <p className="mt-2 font-medium text-[var(--foreground)]">
            dmca@calium.fun
          </p>
          <p className="mt-2 text-sm"><T k="contactPage.copyrightDetails" /></p>
        </Section>

        <Section
          icon={<Scale className="h-6 w-6 text-[var(--primary)]" />}
          title={<T k="contactPage.disclaimerTitle" />}
        >
          <p><T k="contactPage.disclaimerBody" /></p>
          <p className="mt-2"><T k="contactPage.termsBody" /></p>
        </Section>

        <Section
          icon={<Heart className="h-6 w-6 text-[var(--primary)]" />}
          title={<T k="contactPage.aboutTitle" />}
        >
          <p><T k="contactPage.aboutBody" /></p>
        </Section>
      </div>
    </div>
  );
}

function Section({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary)]/10 ring-1 ring-[var(--primary)]/20">
          {icon}
        </div>
        <h2 className="text-lg font-semibold text-[var(--foreground)]">{title}</h2>
      </div>
      <div className="text-sm leading-relaxed text-[var(--muted-foreground)]">
        {children}
      </div>
    </div>
  );
}
