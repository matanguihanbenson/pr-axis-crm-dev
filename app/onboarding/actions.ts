"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { resolveOnboardingAccess } from "@/lib/onboarding-access";
import { clearOnboardingGrant, setOnboardingGrant } from "@/lib/onboarding-session";
import {
  businessStepSchema,
  brandStepSchema,
  contactStepSchema,
  hoursStepSchema,
  servicesStepSchema,
  type StepKey,
} from "@/lib/onboarding-flow";
import {
  saveOnboardingStep,
  submitOnboarding,
  verifyOnboardingCode,
} from "@/lib/db/onboarding";
import { discardUnverifiedSignup, slugIsAvailable } from "@/lib/db/signup";
import { sendAdminNotification } from "@/lib/db/notifications";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { reviewLink } from "@/lib/onboarding";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

export type CodeState = { error: string | null };
export type StepSaveState = { error: string | null; fields: Record<string, string> };
export type SubmitState = { error: string | null; activated: boolean };

function fieldsFrom(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    fields[String(issue.path[0] ?? "form")] ??= issue.message;
  }
  return fields;
}

export async function verifyCodeAction(
  _previous: CodeState,
  formData: FormData,
): Promise<CodeState> {
  const slug = String(formData.get("slug") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim();
  if (!/^\d{6}$/.test(code)) {
    return { error: "Enter the six-digit code from your email." };
  }

  const admin = getAdminSupabase();
  if (!admin) {
    return {
      error: "The app is not connected to its database yet. Contact pr-axis and we will finish the setup.",
    };
  }

  try {
    const verified = await verifyOnboardingCode(admin, slug, code);
    if (!verified.ok) return { error: verified.error.message };
    await setOnboardingGrant({ tenantId: verified.data.tenant.id, slug: verified.data.tenant.slug });
  } catch (cause) {
    if (cause instanceof AppError) {
      const reason = cause.detail.reason;
      return { error: typeof reason === "string" ? reason : cause.message };
    }
    throw cause;
  }

  redirect(`/onboarding/${slug}`);
}

/**
 * Every step and verification screen offers a clean way out. An unverified
 * signup with no saved answers is discarded; a verified draft keeps its
 * answers for the next sign-in. The session and invite grant are always
 * cleared, and the person lands on sign in.
 */
export async function leaveOnboardingAction(): Promise<void> {
  const admin = getAdminSupabase();
  const supabase = await getServerSupabase();

  try {
    if (admin) {
      const access = await resolveOnboardingAccess();
      if (access.ok && access.data.mode === "session" && access.data.actorId) {
        const discarded = await discardUnverifiedSignup(
          admin,
          access.data.tenant.id,
          access.data.actorId,
        );
        if (!discarded.ok) {
          await logHealthEvent(admin, discarded.error, { module: "auth" });
        }
      }
    }
  } catch (cause) {
    if (admin) {
      const error =
        cause instanceof AppError
          ? cause
          : new AppError("CRM_DATA_FAILED", {
              detail: {
                stage: "leave-onboarding",
                reason: cause instanceof Error ? cause.message : "unknown",
              },
            });
      await logHealthEvent(admin, error, { module: "auth" });
    }
  }

  await clearOnboardingGrant();
  await supabase?.auth.signOut({ scope: "local" });
  redirect("/login");
}

export async function saveStepAction(step: StepKey, data: unknown): Promise<StepSaveState> {
  const access = await resolveOnboardingAccess();
  if (!access.ok) return { error: access.error.message, fields: {} };

  const admin = getAdminSupabase();
  if (!admin) return { error: "The app is not connected to its database yet.", fields: {} };

  const schema =
    step === "business"
      ? businessStepSchema
      : step === "hours"
        ? hoursStepSchema
        : step === "contact"
          ? contactStepSchema
          : step === "services"
            ? servicesStepSchema
            : brandStepSchema;
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Check the highlighted field and try again.",
      fields: fieldsFrom(parsed.error),
    };
  }

  if (step === "business") {
    const business = parsed.data as z.infer<typeof businessStepSchema>;
    const free = await slugIsAvailable(admin, business.slug, access.data.tenant.id);
    if (!free.ok) return { error: free.error.message, fields: {} };
    if (!free.data) {
      return {
        error: "That client URL is already taken.",
        fields: { slug: "That client URL is already taken." },
      };
    }
  }

  const saved = await saveOnboardingStep(
    admin,
    access.data.tenant.id,
    step,
    parsed.data as Record<string, unknown>,
  );
  if (!saved.ok) return { error: saved.error.message, fields: {} };
  return { error: null, fields: {} };
}

const LOGO_TYPES = ["image/png", "image/jpeg"];
const LOGO_LIMIT = 2 * 1024 * 1024;

export async function uploadLogoAction(
  formData: FormData,
): Promise<{ url: string | null; error: string | null }> {
  const access = await resolveOnboardingAccess();
  if (!access.ok) return { url: null, error: access.error.message };

  const admin = getAdminSupabase();
  if (!admin) return { url: null, error: "The app is not connected to its database yet." };

  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) return { url: null, error: null };
  if (!LOGO_TYPES.includes(file.type)) {
    return { url: null, error: "Choose a PNG or JPG image." };
  }
  if (file.size > LOGO_LIMIT) {
    return { url: null, error: "Choose an image of 2 MB or less." };
  }

  const extension = file.type === "image/png" ? "png" : "jpg";
  const path = `${access.data.tenant.id}/logo.${extension}`;
  const uploaded = await admin.storage
    .from("tenant-logos")
    .upload(path, file, { contentType: file.type, upsert: true });
  if (uploaded.error) {
    return {
      url: null,
      error:
        "The logo could not be uploaded. Save the rest of the step and send the image to pr-axis, or try again.",
    };
  }

  const publicUrl = admin.storage.from("tenant-logos").getPublicUrl(path).data.publicUrl;
  return { url: publicUrl, error: null };
}

export async function submitOnboardingAction(): Promise<SubmitState> {
  const access = await resolveOnboardingAccess();
  if (!access.ok) return { error: access.error.message, activated: false };

  const admin = getAdminSupabase();
  if (!admin) {
    return { error: "The app is not connected to its database yet.", activated: false };
  }

  const submitted = await submitOnboarding(
    admin,
    access.data.tenant.id,
    access.data.actorId,
    access.data.mode,
  );
  if (!submitted.ok) return { error: submitted.error.message, activated: false };

  const { tenant, activated } = submitted.data;
  await sendAdminNotification(admin, {
    type: "client_submitted",
    subject: `Client ${tenant.business_name} submitted onboarding. Review it in the admin.`,
    body: `Client ${tenant.business_name} submitted onboarding. Review it in the admin: ${reviewLink(
      tenant.slug,
      tenant.review_token,
    )}`,
    tenantId: tenant.id,
  });

  return { error: null, activated };
}
