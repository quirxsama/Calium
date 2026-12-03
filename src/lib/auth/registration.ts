import type { Prisma } from "@prisma/client";
import { z } from "zod";

export const legacySocialUsername = /^user_[A-Za-z0-9_-]{20}$/;

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).email("Geçerli bir e-posta adresi girin."),
  username: z.string().trim().min(3).max(20).regex(/^[a-zA-Z0-9_]+$/),
  password: z.string().min(6).refine(
    (value) => new TextEncoder().encode(value).length <= 72,
    "Şifre en fazla 72 bayt olabilir.",
  ),
});

export async function credentialsConflict(
  db: Prisma.TransactionClient,
  { email, username }: Pick<z.infer<typeof credentialsSchema>, "email" | "username">,
): Promise<"email_taken" | "username_taken" | null> {
  const matches = await db.$queryRaw<{ email: string | null; username: string }[]>`
    SELECT email, username FROM User
    WHERE email = ${email} COLLATE NOCASE OR username = ${username} COLLATE NOCASE
  `;
  if (matches.some((row) => row.email?.toLowerCase() === email)) return "email_taken";
  if (matches.length) return "username_taken";
  return null;
}

export function isUniqueConstraint(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}
