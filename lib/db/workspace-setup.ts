import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { can } from "@/lib/auth/roles";
import { AppError } from "@/lib/errors";
import { checkFeature } from "@/lib/limits";
import { routeIsDisabled } from "@/lib/modules";
import { readPlanLimitState } from "./limits";
import { query, type Result } from "./result";
import type { Role, Tenant } from "./types";

export const ROLE_LOCK_LINE = "Ask the owner to do this step.";
export const PLAN_LOCK_LINE = "This step is not included in your plan.";

export type WorkspaceSetupStepKey =
  | "business_details"
  | "first_contact"
  | "first_company"
  | "email_sender"
  | "email_template"
  | "first_automation";

type StepCopy = {
  title: string;
  href: string;
  path: string;
};

export const WORKSPACE_SETUP_COPY: Record<WorkspaceSetupStepKey, StepCopy> = {
  business_details: {
    title: "Add your business details",
    href: "/settings?tab=business",
    path: "/settings",
  },
  first_contact: {
    title: "Add your first contact",
    href: "/contacts",
    path: "/contacts",
  },
  first_company: {
    title: "Add your first company",
    href: "/companies",
    path: "/companies",
  },
  email_sender: {
    title: "Check your email sender",
    href: "/settings?tab=email",
    path: "/settings",
  },
  email_template: {
    title: "Create an email template",
    href: "/settings/emails",
    path: "/settings/emails",
  },
  first_automation: {
    title: "Build your first automation",
    href: "/automations",
    path: "/automations",
  },
};

const STEP_KEYS = Object.keys(WORKSPACE_SETUP_COPY) as WorkspaceSetupStepKey[];

export type WorkspaceSetupStep = StepCopy & {
  key: WorkspaceSetupStepKey;
  done: boolean;
  locked: boolean;
  lockLine: string | null;
};

export type WorkspaceSetupChecklist = {
  steps: WorkspaceSetupStep[];
  done: number;
  total: number;
  allDone: boolean;
  dismissed: boolean;
};

export type WorkspaceSetupContext = {
  userId: string;
  role: Role;
  enabledModuleIds: readonly string[];
  enabledFeatureKeys: readonly string[];
};

function roleCanDoStep(key: WorkspaceSetupStepKey, role: Role): boolean {
  if (key === "first_contact" || key === "first_company") {
    return can(role, "contacts.write");
  }
  return can(role, "settings.write");
}

type StepAvailability = {
  available: boolean;
  done: boolean;
};

function stepFromCount(result: Result<number>): StepAvailability {
  if (!result.ok) return { available: false, done: false };
  return { available: true, done: (result.data ?? 0) > 0 };
}

async function readCount(
  supabase: SupabaseClient,
  table: "contacts" | "companies" | "email_templates" | "automations",
  tenantId: string,
): Promise<Result<number>> {
  return query<number>(async () => {
    let request = supabase
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId);
    if (table === "contacts") {
      request = request.is("deleted_at", null).is("archived_at", null);
    } else if (table === "companies") {
      request = request.is("archived_at", null);
    }
    const { count, error } = await request;
    return { data: count ?? 0, error };
  });
}

/** Stores that this user hid the checklist for the active business. */
export async function dismissWorkspaceSetup(
  supabase: SupabaseClient,
): Promise<Result<string>> {
  const result = await query<string | null>(
    () => supabase.rpc("dismiss_workspace_setup"),
    "CRM_SETTINGS_SAVE_FAILED",
  );
  if (!result.ok) return result;
  if (!result.data) {
    return { ok: false, error: new AppError("CRM_SETTINGS_SAVE_FAILED") };
  }
  return { ok: true, data: result.data };
}

export async function getWorkspaceSetupChecklist(
  supabase: SupabaseClient,
  tenant: Tenant,
  context: WorkspaceSetupContext,
): Promise<Result<WorkspaceSetupChecklist>> {
  const member = await query<{ setup_checklist_dismissed_at: string | null } | null>(
    () =>
      supabase
        .from("tenant_members")
        .select("setup_checklist_dismissed_at")
        .eq("tenant_id", tenant.id)
        .eq("user_id", context.userId)
        .maybeSingle<{ setup_checklist_dismissed_at: string | null }>(),
  );
  if (member.ok && member.data?.setup_checklist_dismissed_at) {
    return {
      ok: true,
      data: { steps: [], done: 0, total: 0, allDone: false, dismissed: true },
    };
  }

  const [
    businessRow,
    contactCount,
    companyCount,
    templateCount,
    automationCount,
    sendingDomain,
    planState,
  ] = await Promise.all([
    query<{ business_name: string | null } | null>(() =>
      supabase
        .from("tenants")
        .select("business_name")
        .eq("id", tenant.id)
        .maybeSingle<{ business_name: string | null }>(),
    ),
    readCount(supabase, "contacts", tenant.id),
    readCount(supabase, "companies", tenant.id),
    readCount(supabase, "email_templates", tenant.id),
    readCount(supabase, "automations", tenant.id),
    query<{ state: string; verified_at: string | null } | null>(() =>
      supabase
        .from("mail_sending_domains")
        .select("state, verified_at")
        .eq("tenant_id", tenant.id)
        .maybeSingle<{ state: string; verified_at: string | null }>(),
    ),
    readPlanLimitState(supabase, tenant.id),
  ]);

  const details: StepAvailability = businessRow.ok && businessRow.data
    ? { available: true, done: Boolean(businessRow.data.business_name?.trim()) }
    : { available: false, done: false };

  const senderNameKnown = businessRow.ok && Boolean(businessRow.data);
  const senderNameSaved = senderNameKnown && Boolean(businessRow.data?.business_name?.trim());
  const domainKnown = sendingDomain.ok;
  const domainVerified = domainKnown && sendingDomain.data?.state === "verified";
  const senderAvailability: StepAvailability =
    senderNameSaved || domainVerified
      ? { available: true, done: true }
      : senderNameKnown && domainKnown
        ? { available: true, done: false }
        : { available: false, done: false };

  const contactAvailability = stepFromCount(contactCount);
  const companyAvailability = stepFromCount(companyCount);
  const templateAvailability = stepFromCount(templateCount);
  const automationAvailability = stepFromCount(automationCount);

  const automationRouteDisabled = routeIsDisabled(
    WORKSPACE_SETUP_COPY.first_automation.path,
    context.enabledModuleIds,
    context.enabledFeatureKeys,
  );
  const automationPlanAllowed = automationRouteDisabled
    ? false
    : planState.ok
      ? checkFeature(planState.data, "automations").allowed
      : null;

  const availability: Record<WorkspaceSetupStepKey, StepAvailability> = {
    business_details: details,
    first_contact: contactAvailability,
    first_company: companyAvailability,
    email_sender: senderAvailability,
    email_template: templateAvailability,
    first_automation: automationAvailability,
  };

  const steps: WorkspaceSetupStep[] = [];
  for (const key of STEP_KEYS) {
    const state = availability[key];
    if (!state.available) continue;

    const roleAllowed = roleCanDoStep(key, context.role);
    let planLocked = false;
    if (key === "first_contact" || key === "first_company") {
      planLocked = routeIsDisabled(
        WORKSPACE_SETUP_COPY[key].path,
        context.enabledModuleIds,
        context.enabledFeatureKeys,
      );
    } else if (key === "first_automation") {
      if (automationPlanAllowed === null && roleAllowed) continue;
      planLocked = automationPlanAllowed === false;
    }

    const locked = planLocked || !roleAllowed;
    const lockLine = locked ? (planLocked ? PLAN_LOCK_LINE : ROLE_LOCK_LINE) : null;
    steps.push({
      key,
      ...WORKSPACE_SETUP_COPY[key],
      done: locked ? false : state.done,
      locked,
      lockLine,
    });
  }

  const done = steps.filter((step) => step.done && !step.locked).length;
  const allDone =
    steps.length === STEP_KEYS.length &&
    steps.every((step) => step.done && !step.locked);

  return {
    ok: true,
    data: {
      steps,
      done,
      total: steps.length,
      allDone,
      dismissed: false,
    },
  };
}
