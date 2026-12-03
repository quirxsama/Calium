import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CompleteSignup from "@/components/auth/complete-signup";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "same-origin",
};

export default async function CompleteSignupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) notFound();
  return <CompleteSignup transactionId={id} />;
}
