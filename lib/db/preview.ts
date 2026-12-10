import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { weekRange } from "@/lib/utils/calendar-week";
import { listAppointments } from "./appointments";
import { listContacts } from "./contacts";
import { listThreads, type Thread } from "./messages";
import { listOpportunityCards } from "./opportunities";
import { getDefaultPipeline, listStagesForPipeline } from "./pipeline";
import { query, type Result } from "./result";
import { getTenantBySlug } from "./tenants";
import type {
  Appointment,
  Contact,
  OpportunityCard,
  PipelineStage,
  Tenant,
  TenantModuleRow,
} from "./types";

export type TenantPreview = {
  tenant: Tenant;
  enabledModuleIds: string[];
  threads: Thread[];
  stages: PipelineStage[];
  cards: OpportunityCard[];
  contacts: Contact[];
  appointments: Appointment[];
  weekStart: string;
};

/** Everything the review link shows, read from the tenant that will go live. */
export async function getTenantPreview(
  admin: SupabaseClient,
  slug: string,
): Promise<Result<TenantPreview | null>> {
  const tenant = await getTenantBySlug(admin, slug);
  if (!tenant.ok) return tenant;
  if (!tenant.data) return { ok: true, data: null };
  const tenantId = tenant.data.id;

  const modules = await query<Pick<TenantModuleRow, "module_id">[]>(() =>
    admin
      .from("tenant_modules")
      .select("module_id")
      .eq("tenant_id", tenantId)
      .eq("enabled", true)
      .returns<Pick<TenantModuleRow, "module_id">[]>(),
  );
  if (!modules.ok) return modules;

  const range = weekRange();
  const defaultPipeline = await getDefaultPipeline(admin, tenantId);
  if (!defaultPipeline.ok) return defaultPipeline;

  const [threads, stages, cards, contacts, appointments] = await Promise.all([
    listThreads(admin, tenantId),
    defaultPipeline.data
      ? listStagesForPipeline(admin, defaultPipeline.data.id)
      : Promise.resolve({ ok: true as const, data: [] as PipelineStage[] }),
    defaultPipeline.data
      ? listOpportunityCards(admin, defaultPipeline.data.id)
      : Promise.resolve({ ok: true as const, data: [] as OpportunityCard[] }),
    listContacts(admin, tenantId),
    listAppointments(admin, tenantId, { from: range.from, to: range.to }),
  ]);

  if (!threads.ok) return threads;
  if (!stages.ok) return stages;
  if (!cards.ok) return cards;
  if (!contacts.ok) return contacts;
  if (!appointments.ok) return appointments;

  return {
    ok: true,
    data: {
      tenant: tenant.data,
      enabledModuleIds: modules.data.map((row) => row.module_id),
      threads: threads.data,
      stages: stages.data,
      cards: cards.data,
      contacts: contacts.data,
      appointments: appointments.data,
      weekStart: range.start.toISOString(),
    },
  };
}
