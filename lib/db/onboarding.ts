import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { sendLoginInvite } from "@/lib/auth/login-invite";
import { defaultBrandColor } from "@/lib/themes";
import { AppError, isNotNullViolation, isUniqueViolation } from "@/lib/errors";
import {
  ONBOARDING_CODE_TTL_DAYS,
  bookingPageLink,
  onboardingLink,
  reviewLink,
} from "@/lib/onboarding";
import {
  businessStepSchema,
  brandStepSchema,
  contactStepSchema,
  hoursStepSchema,
  servicesStepSchema,
  DEFAULT_MESSAGE_COPY,
  type StepAnswers,
  type StepCompletion,
  type StepKey,
  STEP_KEYS,
} from "@/lib/onboarding-flow";
import { sendPlatformMessage } from "@/lib/providers/platform";
import { defaultBookingMeetingMethods, meetingMethodsFrom } from "@/lib/booking";
import { decryptCredential, encryptCredential } from "@/lib/utils/crypto";
import { generateOnboardingCode, hashOnboardingCode } from "@/lib/utils/onboarding-code";
import { planModuleIds } from "@/lib/modules";
import { recordAudit } from "./audit";
import { linkMembership } from "./membership";
import { enablePlanModules } from "./tenant-plan";
import { query, type Result } from "./result";
import type { Tenant, TenantPlan, TelephonyProvider } from "./types";

export type OnboardingStep = StepKey;
export const ONBOARDING_STEPS: readonly OnboardingStep[] = STEP_KEYS;

type InviteRow = {
  id: string;
  tenant_id: string;
  code_hash: string;
  code_encrypted: string;
  expires_at: string;
  sent_at: string | null;
  used_at: string | null;
  invalidated_at: string | null;
  failed_attempts: number;
  locked_until: string | null;
  created_at: string;
};

type Actor = { actorId: string; actorRole: string };

type OnboardingMessageCopy = {
  linkSubject: string;
  linkBody: (businessName: string, ownerName: string, link: string, code: string) => string;
  changesSubject: string;
  changesBody: (
    businessName: string,
    ownerName: string,
    note: string,
    link: string,
    code: string,
  ) => string;
};

/** The wording in the onboarding admin fix spec section 2. */
const ONBOARDING_MESSAGE_COPY: OnboardingMessageCopy = {
  linkSubject: "Complete your onboarding with pr-axis",
  linkBody: (businessName, ownerName, link, code) =>
    `Hi ${ownerName},\n\nWelcome to pr-axis. To set up your ${businessName} CRM, please complete your onboarding here: ${link}\n\nYour code is: ${code}\n\nThe link and code expire in 7 days. If they expire, reply to this email and we will send you fresh ones.\n\npr-axis dev`,
  changesSubject: "A few changes to your onboarding",
  changesBody: (businessName, ownerName, note, link, code) =>
    `Hi ${ownerName},\n\nWe reviewed your onboarding for ${businessName} and need a few changes before we can set up your CRM:\n\n${note}\n\nPlease update your answers here: ${link}\n\nYour code is: ${code}\n\nThe link and code expire in 7 days. If they expire, reply to this email and we will send you fresh ones.\n\npr-axis dev`,
};

/**
 * The notice an approval sends when the owner already has a login: there is no
 * invite to send, only the business that is now waiting for them (tenant
 * membership spec §7).
 */
const MEMBERSHIP_NOTICE = {
  subject: (businessName: string) => `Your ${businessName} CRM is ready`,
  body: (businessName: string, ownerName: string) =>
    `Hi ${ownerName},\n\nYour ${businessName} CRM is ready. You already have a pr-axis login, so sign in with the same email and password here: ${process.env.NEXT_PUBLIC_APP_URL ?? "https://app.pr-axisdev.com"}\n\nYour new business is waiting in the business switcher in the sidebar.\n\npr-axis dev`,
};

export type OnboardingInviteView = {
  id: string;
  code: string;
  expiresAt: string;
  sentAt: string | null;
};

function issueInvite(
  admin: SupabaseClient,
  tenantId: string,
  code: string = generateOnboardingCode(),
): Promise<Result<InviteRow>> {
  const expiresAt = new Date(Date.now() + ONBOARDING_CODE_TTL_DAYS * 86_400_000).toISOString();
  return query<InviteRow>(() =>
    admin
      .from("onboarding_invites")
      .insert({
        tenant_id: tenantId,
        code_hash: hashOnboardingCode(code),
        code_encrypted: encryptCredential(code),
        expires_at: expiresAt,
      })
      .select("*")
      .single<InviteRow>(),
  );
}

async function invalidateOpenInvites(admin: SupabaseClient, tenantId: string): Promise<Result<null>> {
  return query<null>(async () => {
    const { error } = await admin
      .from("onboarding_invites")
      .update({ invalidated_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .is("used_at", null)
      .is("invalidated_at", null);
    return { data: null, error };
  });
}

function toView(row: InviteRow): OnboardingInviteView {
  return {
    id: row.id,
    code: decryptCredential(row.code_encrypted),
    expiresAt: row.expires_at,
    sentAt: row.sent_at,
  };
}

async function activeInvite(admin: SupabaseClient, tenantId: string): Promise<Result<InviteRow | null>> {
  return query<InviteRow | null>(() =>
    admin
      .from("onboarding_invites")
      .select("*")
      .eq("tenant_id", tenantId)
      .is("used_at", null)
      .is("invalidated_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle<InviteRow>(),
  );
}

/** The names both onboarding messages use. A client with no owner name is greeted by business. */
function messageNames(tenant: Pick<Tenant, "business_name" | "contact_name">) {
  return {
    businessName: tenant.business_name,
    ownerName: tenant.contact_name?.trim() || "there",
  };
}

function messageDestination(
  tenant: Pick<Tenant, "contact_email" | "contact_phone">,
  channel: SendChannel,
): string {
  const to = channel === "email" ? tenant.contact_email : tenant.contact_phone;
  if (!to) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: {
        field: channel === "email" ? "contactEmail" : "contactPhone",
        reason:
          channel === "email"
            ? "The client has no email address to send to."
            : "The client has no phone number to send to.",
      },
    });
  }
  return to;
}

async function sendInviteMessage(
  admin: SupabaseClient,
  tenant: Pick<Tenant, "business_name" | "contact_name" | "slug">,
  invite: InviteRow,
  channel: SendChannel,
  to: string,
): Promise<Result<InviteRow>> {
  const { businessName, ownerName } = messageNames(tenant);
  await sendPlatformMessage({
    channel,
    to,
    subject: ONBOARDING_MESSAGE_COPY.linkSubject,
    body: ONBOARDING_MESSAGE_COPY.linkBody(
      businessName,
      ownerName,
      onboardingLink(tenant.slug),
      toView(invite).code,
    ),
  });

  return query<InviteRow>(() =>
    admin
      .from("onboarding_invites")
      .update({ sent_at: new Date().toISOString() })
      .eq("tenant_id", invite.tenant_id)
      .eq("id", invite.id)
      .select("*")
      .single<InviteRow>(),
  );
}

/**
 * A paused or offboarded client must receive nothing, so every caller runs this
 * before it issues a code or sends a message, not after.
 */
function assertOnboardingOpen(tenant: Pick<Tenant, "status">): void {
  if (tenant.status === "paused" || tenant.status === "offboarded") {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: {
        field: "status",
        reason: `Onboarding cannot be re-opened while the client is ${tenant.status}.`,
      },
    });
  }
}

/**
 * A fresh code only opens the form if the tenant is back in onboarding. Callers
 * write this after a successful send, so a failed send leaves the status alone.
 */
async function reopenTenant(
  admin: SupabaseClient,
  tenant: Pick<Tenant, "id" | "status">,
  actor: Actor,
  detail: Record<string, unknown>,
): Promise<Result<null>> {
  if (tenant.status === "onboarding") return { ok: true, data: null };

  const updated = await query<null>(async () => {
    const { error } = await admin
      .from("tenants")
      .update({ status: "onboarding", updated_at: new Date().toISOString() })
      .eq("id", tenant.id);
    return { data: null, error };
  });
  if (!updated.ok) return updated;

  const audited = await recordAudit({
    tenantId: tenant.id,
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    action: "onboarding.reopened",
    targetType: "tenant",
    targetId: tenant.id,
    detail,
  });
  if (!audited.ok) return { ok: false, error: audited.error };

  return { ok: true, data: null };
}

export type NewOnboardingTenant = {
  businessName: string;
  slug: string;
  businessAddress: string | null;
  timezone: string | null;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  plan: TenantPlan;
  provider: TelephonyProvider;
  phoneNumber: string | null;
};

/**
 * Create the tenant in onboarding and its first invite. The review token is the
 * table's own default, so the database generates it for every tenant and nobody
 * types it.
 */
export async function createTenantWithOnboarding(
  admin: SupabaseClient,
  input: NewOnboardingTenant,
  actor: Actor,
): Promise<Result<{ tenant: Tenant; invite: OnboardingInviteView }>> {
  const created = await query<Tenant>(() =>
    admin
      .from("tenants")
      .insert({
        business_name: input.businessName,
        slug: input.slug,
        business_address: input.businessAddress,
        timezone: input.timezone,
        contact_name: input.contactName,
        contact_email: input.contactEmail,
        contact_phone: input.contactPhone,
        plan: input.plan,
        provider: input.provider,
        phone_number: input.phoneNumber,
        // The slug exists from creation, so the booking link is written then,
        // whether or not the booking module is on: the module gates the page,
        // not the stored address.
        booking_link: bookingPageLink(input.slug),
        status: "onboarding",
      })
      .select("*")
      .single<Tenant>(),
  );
  if (!created.ok) {
    // "Not set" is a real choice, so a schema that still forbids it is a setup
    // fault, not a form fault, and the admin needs the migration named.
    if (input.timezone === null && isNotNullViolation(created.error, "timezone")) {
      return {
        ok: false,
        error: new AppError("CRM_TENANT_TIMEZONE_REQUIRED", {
          detail: { column: "tenants.timezone", cause: created.error.detail.thrown },
        }),
      };
    }
    // The slug check and the insert are separate requests, so a client created
    // in between still reaches the unique index instead of the check.
    if (isUniqueViolation(created.error, "tenants_slug_key")) {
      return {
        ok: false,
        error: new AppError("CRM_VALIDATION_FAILED", {
          detail: { field: "businessName", reason: "That client URL is already taken." },
        }),
      };
    }
    return created;
  }

  const invite = await issueInvite(admin, created.data.id);
  if (!invite.ok) return invite;

  const audited = await recordAudit({
    tenantId: created.data.id,
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    action: "tenant.created",
    targetType: "tenant",
    targetId: created.data.id,
    detail: { plan: input.plan, status: "onboarding", slug: input.slug },
  });
  if (!audited.ok) return { ok: false, error: audited.error };

  return { ok: true, data: { tenant: created.data, invite: toView(invite.data) } };
}

export type OnboardingState = {
  tenantId: string;
  status: "not_sent" | "sent" | "in_progress" | "submitted" | "approved";
  link: string;
  reviewLink: string;
  invite: OnboardingInviteView | null;
  sentAt: string | null;
  openedAt: string | null;
  submittedAt: string | null;
  steps: Array<{ step: OnboardingStep; completedAt: string | null }>;
  /** A re-submit is marked by a count above one in the services answers. */
  submitCount: number;
};

export async function getOnboardingState(
  admin: SupabaseClient,
  tenant: Pick<Tenant, "id" | "slug" | "status" | "review_token">,
): Promise<Result<OnboardingState>> {
  const invites = await query<InviteRow[]>(() =>
    admin
      .from("onboarding_invites")
      .select("*")
      .eq("tenant_id", tenant.id)
      .order("created_at", { ascending: false })
      .returns<InviteRow[]>(),
  );
  if (!invites.ok) return invites;

  const progress = await query<
    Array<{ step: OnboardingStep; completed_at: string | null; updated_at: string; data: Record<string, unknown> }>
  >(
    () =>
      admin
        .from("onboarding_progress")
        .select("step, completed_at, updated_at, data")
        .eq("tenant_id", tenant.id)
        .returns<
          Array<{ step: OnboardingStep; completed_at: string | null; updated_at: string; data: Record<string, unknown> }>
        >(),
  );
  if (!progress.ok) return progress;

  const open = invites.data.find((row) => row.used_at === null && row.invalidated_at === null) ?? null;
  const lastUsed = invites.data.find((row) => row.used_at !== null) ?? null;
  const openedAt =
    progress.data.reduce<string | null>(
      (latest, row) => (latest === null || row.updated_at > latest ? row.updated_at : latest),
      null,
    ) ?? null;

  let status: OnboardingState["status"];
  if (tenant.status === "active") status = "approved";
  else if (tenant.status === "ready_for_review") status = "submitted";
  else if (progress.data.length > 0) status = "in_progress";
  else if (open?.sent_at) status = "sent";
  else status = "not_sent";

  return {
    ok: true,
    data: {
      tenantId: tenant.id,
      status,
      link: onboardingLink(tenant.slug),
      reviewLink: reviewLink(tenant.slug, tenant.review_token),
      invite: open ? toView(open) : null,
      sentAt: open?.sent_at ?? lastUsed?.sent_at ?? null,
      openedAt,
      submittedAt: lastUsed?.used_at ?? null,
      submitCount: Number(
        progress.data.find((row) => row.step === "services")?.data?.submitCount ?? 0,
      ),
      steps: ONBOARDING_STEPS.map((step) => ({
        step,
        completedAt: progress.data.find((row) => row.step === step)?.completed_at ?? null,
      })),
    },
  };
}

/** The link and the current code for a tenant. Null when there is no open invite. */
export async function getOnboardingLink(
  admin: SupabaseClient,
  tenant: Pick<Tenant, "id" | "slug">,
): Promise<Result<{ link: string; invite: OnboardingInviteView } | null>> {
  const open = await activeInvite(admin, tenant.id);
  if (!open.ok) return open;
  if (!open.data) return { ok: true, data: null };
  return {
    ok: true,
    data: { link: onboardingLink(tenant.slug), invite: toView(open.data) },
  };
}

export async function regenerateOnboardingCode(
  admin: SupabaseClient,
  tenantId: string,
  channel: SendChannel,
  actor: Actor,
): Promise<Result<OnboardingInviteView>> {
  const tenant = await query<Tenant | null>(() =>
    admin.from("tenants").select("*").eq("id", tenantId).maybeSingle<Tenant>(),
  );
  if (!tenant.ok) return tenant;
  if (!tenant.data) throw new AppError("CRM_TENANT_NOT_FOUND");

  assertOnboardingOpen(tenant.data);
  const to = messageDestination(tenant.data, channel);

  const reopened = await reopenTenant(admin, tenant.data, actor, {
    reason: "code_regenerated",
  });
  if (!reopened.ok) return reopened;

  const invalidated = await invalidateOpenInvites(admin, tenantId);
  if (!invalidated.ok) return invalidated;

  const invite = await issueInvite(admin, tenantId);
  if (!invite.ok) return invite;

  const delivered = await sendInviteMessage(admin, tenant.data, invite.data, channel, to);
  if (!delivered.ok) return delivered;

  const audited = await recordAudit({
    tenantId,
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    action: "onboarding.code_regenerated",
    targetType: "onboarding_invite",
    targetId: invite.data.id,
    detail: { channel },
  });
  if (!audited.ok) return { ok: false, error: audited.error };

  return { ok: true, data: toView(delivered.data) };
}

export type SendChannel = "email" | "sms" | "whatsapp";

export type MessageCopyKey = "missedCallCopy" | "instantReplyCopy";



export type MessageCopy = Record<MessageCopyKey, string>;

type StepState = { data: Record<string, unknown>; completed_at: string | null };

function readStep(
  client: SupabaseClient,
  tenantId: string,
  step: OnboardingStep,
): Promise<Result<StepState | null>> {
  return query<StepState | null>(() =>
    client
      .from("onboarding_progress")
      .select("data, completed_at")
      .eq("tenant_id", tenantId)
      .eq("step", step)
      .maybeSingle<StepState>(),
  );
}

// A step's answers are written as one row, so a key the caller does not send
// keeps whatever the client already saved for it.
async function saveStep(
  client: SupabaseClient,
  tenantId: string,
  step: OnboardingStep,
  answers: Record<string, unknown>,
  completedAt: string | null,
): Promise<Result<null>> {
  const current = await readStep(client, tenantId, step);
  if (!current.ok) return current;

  return query<null>(async () => {
    const { error } = await client.from("onboarding_progress").upsert(
      {
        tenant_id: tenantId,
        step,
        data: { ...(current.data?.data ?? {}), ...answers },
        completed_at: completedAt ?? current.data?.completed_at ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "tenant_id,step" },
    );
    return { data: null, error };
  });
}

/**
 * The automation copy the client wrote in onboarding step 4. It lives in the
 * services step's answers under the shared field names, so the admin edit and
 * the onboarding form write the same keys.
 */
export async function getMessageCopy(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<MessageCopy>> {
  const row = await query<{ data: Record<string, unknown> } | null>(() =>
    client
      .from("onboarding_progress")
      .select("data")
      .eq("tenant_id", tenantId)
      .eq("step", "services")
      .maybeSingle<{ data: Record<string, unknown> }>(),
  );
  if (!row.ok) return row;

  const read = (key: MessageCopyKey) => {
    const value = row.data?.data?.[key];
    return typeof value === "string" && value.trim() !== "" ? value : null;
  };

  return {
    ok: true,
    data: {
      missedCallCopy: read("missedCallCopy") ?? DEFAULT_MESSAGE_COPY.missedCallCopy,
      instantReplyCopy: read("instantReplyCopy") ?? DEFAULT_MESSAGE_COPY.instantReplyCopy,
    },
  };
}

export async function saveMessageCopy(
  client: SupabaseClient,
  tenantId: string,
  key: MessageCopyKey,
  copy: string,
): Promise<Result<MessageCopy>> {
  const saved = await saveStep(client, tenantId, "services", { [key]: copy.trim() }, null);
  if (!saved.ok) return saved;

  return getMessageCopy(client, tenantId);
}

export async function sendOnboardingLink(
  admin: SupabaseClient,
  tenant: Pick<
    Tenant,
    "id" | "slug" | "business_name" | "contact_name" | "contact_email" | "contact_phone" | "status"
  >,
  channel: SendChannel,
  actor: Actor,
): Promise<Result<OnboardingInviteView>> {
  assertOnboardingOpen(tenant);
  const to = messageDestination(tenant, channel);

  const open = await activeInvite(admin, tenant.id);
  if (!open.ok) return open;
  let invite = open.data;
  if (!invite) {
    const issued = await issueInvite(admin, tenant.id);
    if (!issued.ok) return issued;
    invite = issued.data;
  }

  const delivered = await sendInviteMessage(admin, tenant, invite, channel, to);
  if (!delivered.ok) return delivered;

  const reopened = await reopenTenant(admin, tenant, actor, {
    reason: "link_sent",
    channel,
  });
  if (!reopened.ok) return reopened;

  const audited = await recordAudit({
    tenantId: tenant.id,
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    action: "onboarding.link_sent",
    targetType: "onboarding_invite",
    targetId: invite.id,
    detail: { channel },
  });
  if (!audited.ok) return { ok: false, error: audited.error };

  return { ok: true, data: toView(delivered.data) };
}

/**
 * The Admin API has no lookup by email, so the profile row names the user and
 * getUserById proves the Auth user behind it still exists.
 */
async function findUserIdByEmail(admin: SupabaseClient, email: string): Promise<string | null> {
  const profile = await query<{ id: string } | null>(() =>
    admin.from("profiles").select("id").eq("email", email).maybeSingle<{ id: string }>(),
  );
  if (!profile.ok) throw profile.error;
  if (!profile.data) return null;

  const user = await admin.auth.admin.getUserById(profile.data.id);
  if (user.error || !user.data.user) return null;
  return profile.data.id;
}

function isEmailAlreadyRegistered(cause: unknown): boolean {
  if (!(cause instanceof AppError) || cause.code !== "CRM_LOGIN_INVITE_FAILED") return false;
  const providerError = cause.detail.providerError;
  return typeof providerError === "string" && providerError.includes("already been registered");
}

/** One owner per tenant, checked before any mail goes out. */
async function assertOwnerAvailable(
  admin: SupabaseClient,
  tenantId: string,
  userId: string,
): Promise<Result<null>> {
  const owner = await query<{ user_id: string } | null>(() =>
    admin
      .from("tenant_members")
      .select("user_id")
      .eq("tenant_id", tenantId)
      .eq("role", "client_admin")
      .maybeSingle<{ user_id: string }>(),
  );
  if (!owner.ok) return owner;

  if (owner.data && owner.data.user_id !== userId) {
    throw new AppError("CRM_TENANT_ALREADY_HAS_OWNER", {
      detail: { tenantId, ownerId: owner.data.user_id, requestedUserId: userId },
    });
  }

  return { ok: true, data: null };
}

/** The owner membership, plus the profile fields that are still empty. */
function writeOwnerLink(
  admin: SupabaseClient,
  tenant: Pick<Tenant, "id">,
  userId: string,
): Promise<Result<null>> {
  return linkMembership(admin, { tenantId: tenant.id, userId, role: "client_admin" });
}

type OwnerLink = { userId: string; linkedExistingUser: boolean };

/**
 * The one owner-link path approval and the repair action share: an existing
 * login is linked and told, a new email is invited, and either way the tenant
 * ends with exactly one owner for that email.
 */
async function linkOwnerAccount(
  admin: SupabaseClient,
  tenant: Pick<Tenant, "id" | "business_name" | "contact_name">,
  email: string,
): Promise<Result<OwnerLink>> {
  const existingUserId = await findUserIdByEmail(admin, email);

  if (existingUserId) {
    const available = await assertOwnerAvailable(admin, tenant.id, existingUserId);
    if (!available.ok) return available;

    // The notice goes out before anything is written: a skipped send throws,
    // and a failed notice must leave the client exactly as it was.
    await sendPlatformMessage({
      channel: "email",
      to: email,
      subject: MEMBERSHIP_NOTICE.subject(tenant.business_name),
      body: MEMBERSHIP_NOTICE.body(tenant.business_name, messageNames(tenant).ownerName),
    });

    const linked = await writeOwnerLink(admin, tenant, existingUserId);
    if (!linked.ok) return linked;
    return { ok: true, data: { userId: existingUserId, linkedExistingUser: true } };
  }

  let invited: { userId: string | null };
  try {
    invited = await sendLoginInvite(admin, email);
  } catch (cause) {
    if (!isEmailAlreadyRegistered(cause)) throw cause;
    throw new AppError("CRM_LOGIN_INVITE_FAILED", {
      detail: {
        email,
        reason:
          "This email already has an Auth account but no profile row, so no owner could be linked. Restore the profile row, then approve again.",
      },
    });
  }

  if (!invited.userId) {
    throw new AppError("CRM_LOGIN_INVITE_FAILED", {
      detail: {
        email,
        reason:
          "Supabase created no user for the invite, so the owner membership could not be written.",
      },
    });
  }

  const available = await assertOwnerAvailable(admin, tenant.id, invited.userId);
  if (!available.ok) return available;

  const linked = await writeOwnerLink(admin, tenant, invited.userId);
  if (!linked.ok) return linked;
  return { ok: true, data: { userId: invited.userId, linkedExistingUser: false } };
}

export async function approveTenant(
  admin: SupabaseClient,
  tenantId: string,
  actor: Actor,
): Promise<Result<Tenant>> {
  const current = await query<Tenant | null>(() =>
    admin.from("tenants").select("*").eq("id", tenantId).maybeSingle<Tenant>(),
  );
  if (!current.ok) return current;
  if (!current.data) throw new AppError("CRM_TENANT_NOT_FOUND");
  if (current.data.status !== "ready_for_review") {
    throw new AppError("CRM_TENANT_NOT_READY_FOR_REVIEW", {
      detail: { status: current.data.status },
    });
  }
  if (!current.data.contact_email) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: { field: "contactEmail", reason: "There is no email to send the login invite to." },
    });
  }

  const email = current.data.contact_email;
  const owner = await linkOwnerAccount(admin, current.data, email);
  if (!owner.ok) return owner;

  // Modules before the status flip: a failure here leaves the tenant Ready for
  // review, so approving again is a retry rather than a half-active client.
  const modules = await enablePlanModules(admin, current.data.id, actor.actorId);
  if (!modules.ok) return modules;

  const updated = await query<Tenant>(() =>
    admin
      .from("tenants")
      .update({ status: "active", updated_at: new Date().toISOString() })
      .eq("id", tenantId)
      .select("*")
      .single<Tenant>(),
  );
  if (!updated.ok) return updated;

  const open = await activeInvite(admin, tenantId);
  if (open.ok && open.data) {
    await admin
      .from("onboarding_invites")
      .update({ used_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .eq("id", open.data.id);
  }

  const audited = await recordAudit({
    tenantId,
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    action: "tenant.approved",
    targetType: "tenant",
    targetId: tenantId,
    detail: { email, linkedExistingUser: owner.data.linkedExistingUser },
  });
  if (!audited.ok) return { ok: false, error: audited.error };

  return { ok: true, data: updated.data };
}

/**
 * The fix behind "This client has no owner account yet": links the tenant's
 * contact email to its owner membership, creating the login if that email has
 * none. It never creates a second owner, so re-running it is safe.
 */
export async function repairTenantOwner(
  admin: SupabaseClient,
  tenantId: string,
  actor: Actor,
): Promise<Result<{ userId: string }>> {
  const tenant = await query<Tenant | null>(() =>
    admin.from("tenants").select("*").eq("id", tenantId).maybeSingle<Tenant>(),
  );
  if (!tenant.ok) return tenant;
  if (!tenant.data) throw new AppError("CRM_TENANT_NOT_FOUND");
  if (!tenant.data.contact_email) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: {
        field: "contactEmail",
        reason: "There is no owner email to link. Add the owner's email first.",
      },
    });
  }

  const owner = await linkOwnerAccount(admin, tenant.data, tenant.data.contact_email);
  if (!owner.ok) return owner;

  const audited = await recordAudit({
    tenantId,
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    action: "tenant.owner_repaired",
    targetType: "tenant",
    targetId: tenantId,
    detail: {
      email: tenant.data.contact_email,
      linkedExistingUser: owner.data.linkedExistingUser,
    },
  });
  if (!audited.ok) return { ok: false, error: audited.error };

  return { ok: true, data: { userId: owner.data.userId } };
}

/**
 * Send the note and the new code first, then re-open onboarding. A failed send
 * must leave the tenant exactly as it was, so nothing is written before the
 * message is out.
 */
export async function requestOnboardingChanges(
  admin: SupabaseClient,
  tenantId: string,
  note: string,
  actor: Actor,
): Promise<Result<OnboardingInviteView>> {
  const tenant = await query<Tenant | null>(() =>
    admin.from("tenants").select("*").eq("id", tenantId).maybeSingle<Tenant>(),
  );
  if (!tenant.ok) return tenant;
  if (!tenant.data) throw new AppError("CRM_TENANT_NOT_FOUND");
  if (!tenant.data.contact_email) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: { field: "contactEmail", reason: "This client has no email to send the note to." },
    });
  }

  const { businessName, ownerName } = messageNames(tenant.data);
  const code = generateOnboardingCode();
  await sendPlatformMessage({
    channel: "email",
    to: tenant.data.contact_email,
    subject: ONBOARDING_MESSAGE_COPY.changesSubject,
    body: ONBOARDING_MESSAGE_COPY.changesBody(
      businessName,
      ownerName,
      note,
      onboardingLink(tenant.data.slug),
      code,
    ),
  });

  const invalidated = await invalidateOpenInvites(admin, tenantId);
  if (!invalidated.ok) return invalidated;

  const invite = await issueInvite(admin, tenantId, code);
  if (!invite.ok) return invite;

  const updated = await query<null>(async () => {
    const { error } = await admin
      .from("tenants")
      .update({ status: "onboarding", updated_at: new Date().toISOString() })
      .eq("id", tenantId);
    return { data: null, error };
  });
  if (!updated.ok) return updated;

  const audited = await recordAudit({
    tenantId,
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    action: "onboarding.changes_requested",
    targetType: "tenant",
    targetId: tenantId,
    detail: {},
  });
  if (!audited.ok) return { ok: false, error: audited.error };

  return { ok: true, data: toView(invite.data) };
}

/**
 * Reset onboarding (§4.7.2): clear the answers, invalidate the open invite, and
 * issue a fresh code, so the client starts over with a live link.
 */
export async function resetTenantOnboarding(
  admin: SupabaseClient,
  tenantId: string,
  actor: Actor,
): Promise<Result<{ link: string; invite: OnboardingInviteView }>> {
  const tenant = await query<Pick<Tenant, "id" | "slug"> | null>(() =>
    admin.from("tenants").select("id, slug").eq("id", tenantId).maybeSingle<Pick<Tenant, "id" | "slug">>(),
  );
  if (!tenant.ok) return tenant;
  if (!tenant.data) throw new AppError("CRM_TENANT_NOT_FOUND");

  const invalidated = await invalidateOpenInvites(admin, tenantId);
  if (!invalidated.ok) return invalidated;

  const cleared = await query<null>(async () => {
    const { error } = await admin.from("onboarding_progress").delete().eq("tenant_id", tenantId);
    return { data: null, error };
  });
  if (!cleared.ok) return cleared;

  const invite = await issueInvite(admin, tenantId);
  if (!invite.ok) return invite;

  const updated = await query<null>(async () => {
    const { error } = await admin
      .from("tenants")
      .update({ status: "onboarding", updated_at: new Date().toISOString() })
      .eq("id", tenantId);
    return { data: null, error };
  });
  if (!updated.ok) return updated;

  const audited = await recordAudit({
    tenantId,
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    action: "tenant.onboarding_reset",
    targetType: "tenant",
    targetId: tenantId,
    detail: {},
  });
  if (!audited.ok) return { ok: false, error: audited.error };

  return {
    ok: true,
    data: { link: onboardingLink(tenant.data.slug), invite: toView(invite.data) },
  };
}

export type AdminOnboardingInput = {
  businessName: string;
  businessAddress: string | null;
  timezone: string | null;
  contactName: string;
  contactEmail: string;
  contactPhone: string | null;
  businessPhone: string | null;
  logoUrl: string | null;
  brandColor: string | null;
  missedCallCopy: string;
  instantReplyCopy: string;
};

/**
 * Complete onboarding on the client's behalf (§4.7.3). It writes the same
 * tenant fields the form writes and marks the tenant ready for review; the
 * client is not sent anything from here.
 */
export async function completeOnboardingForTenant(
  admin: SupabaseClient,
  tenantId: string,
  input: AdminOnboardingInput,
  actor: Actor,
): Promise<Result<Tenant>> {
  const updated = await query<Tenant>(() =>
    admin
      .from("tenants")
      .update({
        business_name: input.businessName,
        business_address: input.businessAddress,
        timezone: input.timezone,
        contact_name: input.contactName,
        contact_email: input.contactEmail,
        contact_phone: input.contactPhone,
        business_phone: input.businessPhone,
        logo_url: input.logoUrl,
        brand_color: input.brandColor,
        status: "ready_for_review",
        updated_at: new Date().toISOString(),
      })
      .eq("id", tenantId)
      .select("*")
      .single<Tenant>(),
  );
  if (!updated.ok) return updated;

  // The client form writes these rows one step at a time; completing it for
  // them records all four with the same answers, so the onboarding card shows
  // them complete instead of only the tenant fields changing.
  const completedAt = new Date().toISOString();
  const answers: Record<OnboardingStep, Record<string, unknown>> = {
    business: {
      businessName: input.businessName,
      slug: updated.data.slug,
      businessAddress: input.businessAddress ?? "",
      logoUrl: input.logoUrl ?? "",
    },
    hours: {
      timezone: input.timezone ?? "not_set",
      businessHours: null,
      skipped: true,
    },
    brand: {
      brandColor: input.brandColor ?? defaultBrandColor,
      messageName: input.businessName,
    },
    contact: {
      ownerName: input.contactName,
      replyEmail: input.contactEmail,
      businessPhone: input.businessPhone,
    },
    services: {
      missedCallCopy: input.missedCallCopy,
      instantReplyCopy: input.instantReplyCopy,
    },
  };

  for (const step of ONBOARDING_STEPS) {
    const saved = await saveStep(admin, tenantId, step, answers[step], completedAt);
    if (!saved.ok) return saved;
  }

  const audited = await recordAudit({
    tenantId,
    actorId: actor.actorId,
    actorRole: actor.actorRole,
    action: "tenant.onboarding_completed_by_admin",
    targetType: "tenant",
    targetId: tenantId,
    detail: {},
  });
  if (!audited.ok) return { ok: false, error: audited.error };

  return updated;
}

type ProgressRow = { step: StepKey; data: Record<string, unknown>; completed_at: string | null };

/** Every step's saved answers, in the stepper's shape; a step never saved is null. */
export async function readOnboardingAnswers(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<{ answers: StepAnswers; completion: StepCompletion }>> {
  const rows = await query<ProgressRow[]>(() =>
    admin
      .from("onboarding_progress")
      .select("step, data, completed_at")
      .eq("tenant_id", tenantId)
      .returns<ProgressRow[]>(),
  );
  if (!rows.ok) return rows;

  const answers: StepAnswers = {
    business: null,
    hours: null,
    contact: null,
    services: null,
    brand: null,
  };
  const completion = Object.fromEntries(STEP_KEYS.map((step) => [step, false])) as StepCompletion;

  for (const row of rows.data) {
    if (!STEP_KEYS.includes(row.step)) continue;
    completion[row.step] = row.completed_at !== null;
    const parsed =
      row.step === "business"
        ? businessStepSchema.safeParse(row.data)
        : row.step === "hours"
          ? hoursStepSchema.safeParse(row.data)
          : row.step === "contact"
            ? contactStepSchema.safeParse(row.data)
            : row.step === "services"
              ? servicesStepSchema.safeParse(row.data)
              : brandStepSchema.safeParse(row.data);
    if (!parsed.success) {
      completion[row.step] = false;
      continue;
    }
    answers[row.step] = parsed.data as never;
  }

  return { ok: true, data: { answers, completion } };
}

/** The stepper only writes while the tenant is waiting on it; approval closes it. */
async function assertOnboardingEditable(admin: SupabaseClient, tenantId: string): Promise<Result<Tenant>> {
  const tenant = await query<Tenant | null>(() =>
    admin.from("tenants").select("*").eq("id", tenantId).maybeSingle<Tenant>(),
  );
  if (!tenant.ok) return tenant;
  if (!tenant.data) throw new AppError("CRM_TENANT_NOT_FOUND");
  if (tenant.data.status !== "onboarding" && tenant.data.status !== "ready_for_review") {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: {
        field: "status",
        reason: CODE_SUBMITTED_REASON,
      },
    });
  }
  return { ok: true, data: tenant.data };
}

const CODE_SUBMITTED_REASON =
  "Onboarding is already submitted. If you need to change something, contact pr-axis.";

export async function saveOnboardingStep(
  admin: SupabaseClient,
  tenantId: string,
  step: StepKey,
  answers: Record<string, unknown>,
): Promise<Result<null>> {
  const editable = await assertOnboardingEditable(admin, tenantId);
  if (!editable.ok) return editable;
  return saveStep(admin, tenantId, step, answers, new Date().toISOString());
}

export type VerifiedInvite = { tenant: Tenant; inviteId: string };

export async function findTenantBySlug(
  admin: SupabaseClient,
  slug: string,
): Promise<Result<Tenant | null>> {
  return query<Tenant | null>(() =>
    admin.from("tenants").select("*").eq("slug", slug).maybeSingle<Tenant>(),
  );
}

export async function verifyOnboardingCode(
  admin: SupabaseClient,
  slug: string,
  code: string,
): Promise<Result<VerifiedInvite>> {
  const tenant = await findTenantBySlug(admin, slug);
  if (!tenant.ok) return tenant;
  if (!tenant.data) throw new AppError("CRM_TENANT_NOT_FOUND");
  if (tenant.data.status !== "onboarding" && tenant.data.status !== "ready_for_review") {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: { field: "code", reason: CODE_SUBMITTED_REASON },
    });
  }

  const invite = await activeInvite(admin, tenant.data.id);
  if (!invite.ok) return invite;
  if (!invite.data) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: {
        field: "code",
        reason: "That code is incorrect. Check the code and try again.",
      },
    });
  }

  const row = invite.data;
  if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    throw new AppError("CRM_RATE_LIMITED", {
      detail: { field: "code", reason: "Too many attempts. Try again in 15 minutes." },
    });
  }

  if (new Date(row.expires_at).getTime() < Date.now()) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: {
        field: "code",
        reason: "That code expired. Ask pr-axis to send a new one.",
      },
    });
  }

  if (hashOnboardingCode(code) !== row.code_hash) {
    const failed = row.failed_attempts + 1;
    const locked = failed >= 3;
    const saved = await query<null>(async () => {
      const { error } = await admin
        .from("onboarding_invites")
        .update({
          failed_attempts: locked ? 0 : failed,
          locked_until: locked ? new Date(Date.now() + 15 * 60_000).toISOString() : null,
        })
        .eq("tenant_id", row.tenant_id)
        .eq("id", row.id);
      return { data: null, error };
    });
    if (!saved.ok) return saved;
    throw new AppError(locked ? "CRM_RATE_LIMITED" : "CRM_VALIDATION_FAILED", {
      detail: {
        field: "code",
        reason: locked
          ? "Too many attempts. Try again in 15 minutes."
          : "That code is incorrect. Check the code and try again.",
      },
    });
  }

  if (row.failed_attempts !== 0 || row.locked_until !== null) {
    await admin
      .from("onboarding_invites")
      .update({ failed_attempts: 0, locked_until: null })
      .eq("tenant_id", row.tenant_id)
      .eq("id", row.id);
  }

  return { ok: true, data: { tenant: tenant.data, inviteId: row.id } };
}

const SIGNUP_VERIFY_SUBJECT = "Your pr-axis code";

function verificationBody(code: string): string {
  return `Hi,\n\nYour pr-axis code is: ${code}\n\nEnter it to finish setting up your account. The code expires in 7 days.\n\nIf you did not create a pr-axis account, ignore this email.\n\npr-axis dev`;
}

/** The first code a self-serve account gets, sent through the platform email from System settings. */
export async function sendSignupVerificationCode(
  admin: SupabaseClient,
  tenant: Pick<Tenant, "id" | "slug" | "contact_email">,
): Promise<Result<null>> {
  if (!tenant.contact_email) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: { field: "email", reason: "There is no email address to send the code to." },
    });
  }

  const invite = await issueInvite(admin, tenant.id);
  if (!invite.ok) return invite;

  await sendPlatformMessage({
    channel: "email",
    to: tenant.contact_email,
    subject: SIGNUP_VERIFY_SUBJECT,
    body: verificationBody(toView(invite.data).code),
  });

  const marked = await query<null>(async () => {
    const { error } = await admin
      .from("onboarding_invites")
      .update({ sent_at: new Date().toISOString() })
      .eq("tenant_id", tenant.id)
      .eq("id", invite.data.id);
    return { data: null, error };
  });
  if (!marked.ok) return marked;
  return { ok: true, data: null };
}

/** A resend replaces the open code, so the previous email stops working. */
export async function resendSignupVerificationCode(
  admin: SupabaseClient,
  tenant: Pick<Tenant, "id" | "slug" | "contact_email">,
): Promise<Result<null>> {
  const invalidated = await invalidateOpenInvites(admin, tenant.id);
  if (!invalidated.ok) return invalidated;
  return sendSignupVerificationCode(admin, tenant);
}

/**
 * Proving the email closes the invite. That used row is the marker the
 * onboarding page reads, because onboarding_progress only accepts step names.
 */
export async function verifySignupEmailCode(
  admin: SupabaseClient,
  tenant: Tenant,
  code: string,
): Promise<Result<null>> {
  const verified = await verifyOnboardingCode(admin, tenant.slug, code);
  if (!verified.ok) return verified;

  return query<null>(async () => {
    const { error } = await admin
      .from("onboarding_invites")
      .update({ used_at: new Date().toISOString() })
      .eq("tenant_id", tenant.id)
      .eq("id", verified.data.inviteId);
    return { data: null, error };
  });
}

export async function hasVerifiedSignupEmail(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<boolean>> {
  const row = await query<{ id: string } | null>(() =>
    admin
      .from("onboarding_invites")
      .select("id")
      .eq("tenant_id", tenantId)
      .not("used_at", "is", null)
      .limit(1)
      .maybeSingle<{ id: string }>(),
  );
  if (!row.ok) return row;
  return { ok: true, data: row.data !== null };
}

/** The signed-in owner's tenant while it waits for approval, if there is one. */
export type PendingOnboarding = {
  tenantId: string;
  businessName: string;
  slug: string;
  status: "onboarding" | "ready_for_review";
};

export async function pendingOnboardingForUser(
  admin: SupabaseClient,
  userId: string,
): Promise<Result<PendingOnboarding | null>> {
  // Service role: this runs for an owner before any business is active, so
  // there is no tenant session. The key is the signed-in user's own id, and the
  // rows returned are only that user's memberships.
  const members = await query<Array<{ tenant_id: string }>>(() =>
    admin.from("tenant_members").select("tenant_id").eq("user_id", userId),
  );
  if (!members.ok) return members;
  if (members.data.length === 0) return { ok: true, data: null };

  const tenants = await query<
    Array<{ id: string; business_name: string; slug: string; status: string; updated_at: string }>
  >(() =>
    admin
      .from("tenants")
      .select("id, business_name, slug, status, updated_at")
      .in(
        "id",
        members.data.map((row) => row.tenant_id),
      )
      .in("status", ["onboarding", "ready_for_review"])
      .order("updated_at", { ascending: false })
      .limit(1),
  );
  if (!tenants.ok) return tenants;
  const row = tenants.data[0];
  if (!row) return { ok: true, data: null };
  return {
    ok: true,
    data: {
      tenantId: row.id,
      businessName: row.business_name,
      slug: row.slug,
      status: row.status as PendingOnboarding["status"],
    },
  };
}

export type SubmitEntry = "session" | "code";
export type SubmitResult = { tenant: Tenant; activated: boolean };

async function ownerAccountLinked(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<boolean>> {
  const members = await query<Array<{ user_id: string }>>(() =>
    admin
      .from("tenant_members")
      .select("user_id")
      .eq("tenant_id", tenantId)
      .eq("role", "client_admin"),
  );
  if (!members.ok) return members;
  if (members.data.length === 0) return { ok: true, data: false };

  const profiles = await query<Array<{ id: string }>>(() =>
    admin
      .from("profiles")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("role", "client_admin")
      .in(
        "id",
        members.data.map((row) => row.user_id),
      ),
  );
  if (!profiles.ok) return profiles;
  return { ok: true, data: profiles.data.length > 0 };
}

/**
 * A self-serve tenant activates without approval only when the signed-in owner
 * was verified by the emailed code and is already linked to the tenant. Every
 * other submit keeps the review path, exactly as an invited client.
 */
async function autoActivationReady(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<boolean>> {
  const linked = await ownerAccountLinked(admin, tenantId);
  if (!linked.ok) return linked;
  if (!linked.data) return { ok: true, data: false };
  return hasVerifiedSignupEmail(admin, tenantId);
}

/**
 * A failed activation must leave nothing half-on. Modules are the only thing
 * written before the status flip, so they go back off with the status.
 */
async function rollBackActivation(admin: SupabaseClient, tenantId: string): Promise<void> {
  await admin
    .from("tenants")
    .update({ status: "onboarding", updated_at: new Date().toISOString() })
    .eq("id", tenantId);
  await admin
    .from("tenant_modules")
    .update({ enabled: false })
    .eq("tenant_id", tenantId)
    .in("module_id", planModuleIds());
  await admin.from("tenants").update({appointment_template_applied_at:null}).eq("id",tenantId);
}

/** Write the steps to the tenant and activate a self-serve one, or hand it to review. */
export async function submitOnboarding(
  admin: SupabaseClient,
  tenantId: string,
  actorId: string | null,
  entry: SubmitEntry = "code",
): Promise<Result<SubmitResult>> {
  const editable = await assertOnboardingEditable(admin, tenantId);
  if (!editable.ok) return editable;
  const tenant = editable.data;

  const stored = await readOnboardingAnswers(admin, tenantId);
  if (!stored.ok) return stored;
  const { answers, completion } = stored.data;

  const missing = STEP_KEYS.find((step) => step !== "hours" && (!completion[step] || !answers[step]));
  if (missing) {
    throw new AppError("CRM_VALIDATION_FAILED", {
      detail: { field: missing, reason: "Complete every step before submitting." },
    });
  }

  const business = businessStepSchema.parse(answers.business);
  const hours = answers.hours ? hoursStepSchema.parse(answers.hours) : null;
  const contact = contactStepSchema.parse(answers.contact);
  const services = servicesStepSchema.parse(answers.services);
  const brand = brandStepSchema.parse(answers.brand);
  const openHours =
    hours && !hours.skipped && hours.businessHours ? hours.businessHours : tenant.business_hours ?? null;
  const timezone =
    hours && !hours.skipped && hours.timezone !== "not_set" ? hours.timezone : tenant.timezone ?? null;

  if (business.slug !== tenant.slug) {
    const free = await query<Array<{ id: string }>>(() =>
      admin.from("tenants").select("id").eq("slug", business.slug),
    );
    if (!free.ok) return free;
    if (free.data.some((row) => row.id !== tenantId)) {
      throw new AppError("CRM_VALIDATION_FAILED", {
        detail: { field: "slug", reason: "That client URL is already taken." },
      });
    }
  }

  // Approval never gates a self-serve tenant: a verified, linked owner whose
  // submit came from the signed-in session activates now. The invited path (a
  // code with a slug) and any failed condition keep the review path.
  let activating = false;
  if (entry === "session" && actorId) {
    const ready = await autoActivationReady(admin, tenantId);
    if (!ready.ok) return ready;
    activating = ready.data;
  }
  const ownerId = activating ? actorId : null;

  // Modules before the status flip, so a module failure leaves the tenant in
  // onboarding with nothing to roll back.
  if (ownerId) {
    const modules = await enablePlanModules(admin, tenantId, ownerId);
    if (!modules.ok) return modules;
  }

  const updated = await query<Tenant>(() =>
    admin
      .from("tenants")
      .update({
        business_name: business.businessName,
        slug: business.slug,
        business_address: business.businessAddress || null,
        timezone,
        business_hours: openHours,
        logo_url: business.logoUrl || null,
        brand_color: brand.brandColor,
        message_name: brand.messageName || business.businessName,
        contact_name: contact.ownerName,
        contact_email: contact.replyEmail,
        business_phone: contact.businessPhone,
        notify_email: contact.replyEmail,
        services: services.services,
        // A self-serve tenant has no booking settings step, and the public page
        // refuses to book without a way to meet. Seed the one method the
        // stepper already collected, and only when nothing is configured.
        ...(activating && meetingMethodsFrom(tenant.booking_meeting_methods).length === 0
          ? { booking_meeting_methods: defaultBookingMeetingMethods() }
          : {}),
        status: activating ? "active" : "ready_for_review",
        updated_at: new Date().toISOString(),
      })
      .eq("id", tenantId)
      .select("*")
      .single<Tenant>(),
  );
  if (!updated.ok) {
    if (activating) await rollBackActivation(admin, tenantId);
    return updated;
  }

  if (ownerId) {
    // The notice goes before the audit row, so a failed send rolls back with
    // nothing claiming the activation succeeded. The append-only log cannot
    // take that row back afterwards.
    try {
      await sendPlatformMessage({
        channel: "email",
        to: contact.replyEmail,
        subject: MEMBERSHIP_NOTICE.subject(updated.data.business_name),
        body: MEMBERSHIP_NOTICE.body(
          updated.data.business_name,
          messageNames(updated.data).ownerName,
        ),
      });
    } catch (cause) {
      await rollBackActivation(admin, tenantId);
      throw cause;
    }

    const audited = await recordAudit({
      tenantId,
      actorId: ownerId,
      actorRole: "client_admin",
      action: "tenant.auto_activated",
      targetType: "tenant",
      targetId: tenantId,
      detail: { entryPath: entry },
    });
    if (!audited.ok) {
      await rollBackActivation(admin, tenantId);
      return { ok: false, error: audited.error };
    }
  }

  const latestInvite = await query<{ id: string } | null>(() =>
    admin
      .from("onboarding_invites")
      .select("id")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle<{ id: string }>(),
  );
  if (latestInvite.ok && latestInvite.data) {
    await admin
      .from("onboarding_invites")
      .update({ used_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .eq("id", latestInvite.data.id);
  }

  // The details page tells a first submission from a re-submission, so the
  // count lives beside the answers the client already saved.
  const servicesRow = await query<{ data: Record<string, unknown> } | null>(() =>
    admin
      .from("onboarding_progress")
      .select("data")
      .eq("tenant_id", tenantId)
      .eq("step", "services")
      .maybeSingle<{ data: Record<string, unknown> }>(),
  );
  const previousSubmits = Number(servicesRow.ok ? (servicesRow.data?.data?.submitCount ?? 0) : 0);
  await saveStep(admin, tenantId, "services", { submitCount: previousSubmits + 1 }, null);

  // An invited client has no login until approval, so there is no actor to
  // name. The row is written only when the submission has a real person behind
  // it, and an auto-activation writes its own row instead. Approval still
  // writes its own audit row either way.
  if (actorId && !activating) {
    const audited = await recordAudit({
      tenantId,
      actorId,
      actorRole: "client_admin",
      action: "tenant.onboarding_submitted",
      targetType: "tenant",
      targetId: tenantId,
      detail: { businessName: business.businessName },
    });
    if (!audited.ok) return { ok: false, error: audited.error };
  }

  return { ok: true, data: { tenant: updated.data, activated: activating } };
}
