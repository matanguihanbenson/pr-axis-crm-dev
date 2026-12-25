import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import type { Tenant } from "@/lib/db/types";
import { bookingPageLink } from "@/lib/onboarding";
import { canDiscardUnverifiedSignup } from "@/lib/onboarding-flow";
import { recordAudit } from "./audit";
import { linkMembership } from "./membership";
import { query, type Result } from "./result";

export type SignUpInput = {
  email: string;
  password: string;
};

export type SignUpResult = { userId: string; tenant: Tenant };

const SLUG_ATTEMPTS = 50;

/** Lowercase, ASCII, single hyphens: the same shape the tenant slug checks use. */
export function slugFromBusinessName(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || "client";
}

/**
 * Before the business step there is no business name yet, so the workspace
 * starts from the email's local part and the first step replaces it.
 */
export function placeholderBusinessName(email: string): string {
  const local = email.split("@")[0] ?? "client";
  const words = local.replace(/[._-]+/g, " ").trim();
  return (words || "client").slice(0, 120);
}

/** The first free `name`, `name-2`, `name-3`, ... at or before SLUG_ATTEMPTS. */
export async function availableSlug(
  admin: SupabaseClient,
  businessName: string,
): Promise<Result<string>> {
  const base = slugFromBusinessName(businessName);
  // Service role: a new signup has no tenant yet, and the slug must be free
  // across every business, so this read cannot be tenant-scoped.
  const taken = await query<Array<{ slug: string }>>(() =>
    admin.from("tenants").select("slug").like("slug", `${base}%`),
  );
  if (!taken.ok) return taken;

  const used = new Set(taken.data.map((row) => row.slug));
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate) && suffix <= SLUG_ATTEMPTS) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  if (used.has(candidate)) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", {
        detail: {
          field: "businessName",
          reason: "Too many clients share that name. Change the business name and try again.",
        },
      }),
    };
  }
  return { ok: true, data: candidate };
}

export async function slugIsAvailable(
  admin: SupabaseClient,
  slug: string,
  tenantId: string,
): Promise<Result<boolean>> {
  const rows = await query<Array<{ id: string }>>(() =>
    admin.from("tenants").select("id").eq("slug", slug),
  );
  if (!rows.ok) return rows;
  return { ok: true, data: rows.data.every((row) => row.id === tenantId) };
}

/**
 * One sign-up makes one Auth user, one profile, one tenant and one owner
 * membership. A failure after the Auth user exists deletes it, so a retry with
 * the same email is not told the account exists when nothing else was made.
 */
export async function createSelfServeTenant(
  admin: SupabaseClient,
  input: SignUpInput,
): Promise<Result<SignUpResult>> {
  const created = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    // The app's own six-digit code proves the email before the stepper. The
    // Auth record is confirmed so the session started below works; the code
    // is what unlocks onboarding. See D-249.
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    if (
      created.error &&
      /already|exists|registered/i.test(`${created.error.message} ${created.error.code ?? ""}`)
    ) {
      return {
        ok: false,
        error: new AppError("CRM_VALIDATION_FAILED", {
          detail: {
            field: "email",
            reason: "An account with this email already exists. Sign in instead.",
          },
        }),
      };
    }
    return {
      ok: false,
      error: new AppError("CRM_LOGIN_INVITE_FAILED", {
        detail: {
          email: input.email,
          reason: created.error?.message ?? "Supabase created no user for the sign-up.",
        },
      }),
    };
  }

  const userId = created.data.user.id;

  const rollback = async (tenantId: string | null) => {
    if (tenantId) await admin.from("tenants").delete().eq("id", tenantId);
    await admin.auth.admin.deleteUser(userId).catch(() => undefined);
  };

  const businessName = placeholderBusinessName(input.email);
  const slug = await availableSlug(admin, businessName);
  if (!slug.ok) {
    await rollback(null);
    return slug;
  }

  const tenant = await query<Tenant>(() =>
    admin
      .from("tenants")
      .insert({
        business_name: businessName,
        slug: slug.data,
        contact_email: input.email,
        booking_link: bookingPageLink(slug.data),
        status: "onboarding",
        // Starter is the free plan, so a new account starts there and never on
        // a paid plan it has not bought.
        plan: "starter",
      })
      .select("*")
      .single<Tenant>(),
  );
  if (!tenant.ok) {
    await rollback(null);
    return tenant;
  }

  // Auth creates the profile row through its own trigger, so this fills the
  // row rather than assuming it is absent.
  const profile = await query<null>(async () => {
    const { error } = await admin.from("profiles").upsert(
      {
        id: userId,
        email: input.email,
        tenant_id: tenant.data.id,
        role: "client_admin",
      },
      { onConflict: "id" },
    );
    return { data: null, error };
  });
  if (!profile.ok) {
    await rollback(tenant.data.id);
    return profile;
  }

  // The schema seeds a new tenant with the default modules. A sign-up enables
  // none of them; approval turns on the plan's set.
  await admin.from("tenant_modules").delete().eq("tenant_id", tenant.data.id);

  const membership = await linkMembership(admin, {
    tenantId: tenant.data.id,
    userId,
    role: "client_admin",
  });
  if (!membership.ok) {
    await rollback(tenant.data.id);
    return membership;
  }

  const audited = await recordAudit({
    tenantId: tenant.data.id,
    actorId: userId,
    actorRole: "client_admin",
    action: "tenant.created",
    targetType: "tenant",
    targetId: tenant.data.id,
    detail: { source: "signup", slug: tenant.data.slug },
  });
  if (!audited.ok) {
    await rollback(tenant.data.id);
    return { ok: false, error: audited.error };
  }

  return { ok: true, data: { userId, tenant: tenant.data } };
}

/**
 * Leaving an unfinished signup removes its placeholder business and Auth user
 * so no empty record is left behind. A verified draft, an invited tenant, or a
 * tenant with saved answers is never removed; signing in again resumes it.
 * A login that also belongs to another business keeps its Auth user, and the
 * Auth user goes before the tenant so a failed delete keeps the tenant whole.
 */
export async function discardUnverifiedSignup(
  admin: SupabaseClient,
  tenantId: string,
  userId: string,
): Promise<Result<{ discarded: boolean }>> {
  const tenant = await query<{ id: string; status: string } | null>(() =>
    admin.from("tenants").select("id, status").eq("id", tenantId).maybeSingle(),
  );
  if (!tenant.ok) return tenant;
  if (!tenant.data) return { ok: true, data: { discarded: false } };

  const audit = await query<Array<{ detail: Record<string, unknown> | null }>>(() =>
    admin
      .from("audit_log")
      .select("detail")
      .eq("tenant_id", tenantId)
      .eq("action", "tenant.created")
      .eq("target_type", "tenant")
      .eq("target_id", tenantId)
      .limit(5),
  );
  if (!audit.ok) return audit;
  const createdBySignup = audit.data.some((row) => row.detail?.source === "signup");

  const verified = await query<{ id: string } | null>(() =>
    admin
      .from("onboarding_invites")
      .select("id")
      .eq("tenant_id", tenantId)
      .not("used_at", "is", null)
      .limit(1)
      .maybeSingle<{ id: string }>(),
  );
  if (!verified.ok) return verified;

  const progress = await query<Array<{ id: string }>>(() =>
    admin.from("onboarding_progress").select("id").eq("tenant_id", tenantId).limit(1),
  );
  if (!progress.ok) return progress;

  const members = await query<Array<{ user_id: string; role: string }>>(() =>
    admin
      .from("tenant_members")
      .select("user_id, role")
      .eq("tenant_id", tenantId)
      .limit(2),
  );
  if (!members.ok) return members;

  // Service role: a login can belong to several businesses, so the check must
  // see every membership for the user, not only the tenant being left.
  const otherMemberships = await query<Array<{ tenant_id: string }>>(() =>
    admin
      .from("tenant_members")
      .select("tenant_id")
      .eq("user_id", userId)
      .neq("tenant_id", tenantId)
      .limit(1),
  );
  if (!otherMemberships.ok) return otherMemberships;

  const mayDiscard = canDiscardUnverifiedSignup({
    createdBySignup,
    tenantStatus: tenant.data.status,
    emailVerified: verified.data !== null,
    progressCount: progress.data.length,
    memberCount: members.data.length,
    ownerMatches:
      members.data.length === 1 &&
      members.data[0]?.user_id === userId &&
      members.data[0]?.role === "client_admin",
  });
  if (!mayDiscard) return { ok: true, data: { discarded: false } };

  if (otherMemberships.data.length === 0) {
    const removed = await admin.auth.admin.deleteUser(userId);
    if (removed.error) {
      return {
        ok: false,
        error: new AppError("CRM_DATA_FAILED", {
          detail: {
            stage: "discard-unverified-signup",
            reason: removed.error.message,
          },
        }),
      };
    }
  }

  const deleted = await query<null>(async () => {
    const { error } = await admin.from("tenants").delete().eq("id", tenantId);
    return { data: null, error };
  });
  if (!deleted.ok) return deleted;
  return { ok: true, data: { discarded: true } };
}

