import "server-only";

import { cookies } from "next/headers";
import { decryptCredential, encryptCredential } from "@/lib/utils/crypto";

const COOKIE = "onboarding_access";
const TTL_SECONDS = 7 * 86_400;

export type OnboardingGrant = { tenantId: string; slug: string };

/**
 * The invited path proves the code once and then carries this signed cookie.
 * It is encrypted with the same key as onboarding codes, so a client cannot
 * read or invent a tenant id; the actions still re-check the tenant status.
 */
export async function setOnboardingGrant(grant: OnboardingGrant): Promise<void> {
  const payload = encryptCredential(
    JSON.stringify({ ...grant, exp: Date.now() + TTL_SECONDS * 1000 }),
  );
  const store = await cookies();
  store.set({
    name: COOKIE,
    value: payload,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/onboarding",
    maxAge: TTL_SECONDS,
  });
}

export async function readOnboardingGrant(): Promise<OnboardingGrant | null> {
  const store = await cookies();
  const value = store.get(COOKIE)?.value;
  if (!value) return null;
  try {
    const parsed = JSON.parse(decryptCredential(value)) as OnboardingGrant & { exp: number };
    if (
      typeof parsed.tenantId !== "string" ||
      typeof parsed.slug !== "string" ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return { tenantId: parsed.tenantId, slug: parsed.slug };
  } catch {
    return null;
  }
}

export async function clearOnboardingGrant(): Promise<void> {
  const store = await cookies();
  store.delete({ name: COOKIE, path: "/onboarding" });
}
