import type { SupabaseClient } from "@supabase/supabase-js";
import { tenantHealthState, type TenantHealthState } from "@/lib/health/status";
import { listAudit } from "./audit";
import { listHealthEvents } from "./health";
import {
  getMessageCopy,
  getOnboardingState,
  type MessageCopy,
  type OnboardingState,
} from "./onboarding";
import { listTenantNotes, type TenantNoteWithAuthor } from "./notes";
import { query, type Result } from "./result";
import { getTenantById } from "./tenants";
import type { AuditEntry, HealthEvent, Heartbeat, Tenant, TenantModuleRow } from "./types";

type TenantHealthRecord = {
  tenant_id: string;
  last_heartbeat: string | null;
  messages_sent_24h: number;
  messages_failed_24h: number;
  open_errors: number;
};

export type ClientRow = Pick<
  Tenant,
  | "id"
  | "slug"
  | "business_name"
  | "contact_name"
  | "contact_email"
  | "contact_phone"
  | "logo_url"
  | "status"
  | "plan"
  | "provider"
  | "a2p_status"
>;

export type ClientRowWithHealth = ClientRow & {
  moduleIds: string[];
  lastHeartbeat: string | null;
  openErrors: number;
  sent24h: number;
  failed24h: number;
  health: TenantHealthState;
};

export type ClientTab = "clients" | "offboarded";
export type ClientSortKey = "business" | "plan" | "status" | "heartbeat" | "health";

export type ClientFilters = {
  search?: string;
  tab?: ClientTab;
  status?: string;
  plan?: string;
  provider?: string;
  health?: string;
  a2pStatus?: string;
  module?: string;
  attention?: boolean;
  sort?: { key: ClientSortKey; direction: "asc" | "desc" };
  page?: number;
  pageSize?: number;
};

export type ClientListSummary = {
  total: number;
  active: number;
  paused: number;
  needsAttention: number;
};

export type ClientListResult = {
  rows: ClientRowWithHealth[];
  total: number;
  page: number;
  pageSize: number;
  counts: { clients: number; offboarded: number };
  summary: ClientListSummary;
};

const HEALTH_RANK: Record<TenantHealthState, number> = { down: 0, degraded: 1, healthy: 2 };

const HEALTH_LABEL: Record<string, TenantHealthState> = {
  healthy: "healthy",
  degraded: "degraded",
  down: "down",
};

function matchesSearch(row: ClientRow, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return [row.business_name, row.contact_name, row.contact_email, row.contact_phone].some(
    (value) => (value ?? "").toLowerCase().includes(needle),
  );
}

/**
 * The Clients list. One tenant read plus the existing aggregate functions, so
 * the page never touches contacts, messages, or form content. Filtering,
 * sorting, and paging run here rather than in the database because every row
 * needs computed health, and admin tenant counts are small.
 */
export async function listTenants(
  supabase: SupabaseClient,
  filters: ClientFilters = {},
): Promise<Result<ClientListResult>> {
  const [tenants, health, modules] = await Promise.all([
    query<Tenant[]>(() =>
      supabase
        .from("tenants")
        .select(
          "id, slug, business_name, contact_name, contact_email, contact_phone, logo_url, status, plan, provider, a2p_status",
        )
        .is("deleted_at", null)
        .returns<Tenant[]>(),
    ),
    query<TenantHealthRecord[]>(() => supabase.rpc("tenant_health")),
    query<Array<{ tenant_id: string; module_id: string }>>(() =>
      supabase
        .from("tenant_modules")
        .select("tenant_id, module_id")
        .eq("enabled", true)
        .returns<Array<{ tenant_id: string; module_id: string }>>(),
    ),
  ]);

  if (!tenants.ok) return tenants;
  if (!health.ok) return health;
  if (!modules.ok) return modules;

  const healthByTenant = new Map(health.data.map((row) => [row.tenant_id, row]));
  const modulesByTenant = new Map<string, string[]>();
  for (const row of modules.data) {
    const list = modulesByTenant.get(row.tenant_id) ?? [];
    list.push(row.module_id);
    modulesByTenant.set(row.tenant_id, list);
  }

  const all: ClientRowWithHealth[] = tenants.data.map((tenant) => {
    const record = healthByTenant.get(tenant.id);
    const moduleIds = modulesByTenant.get(tenant.id) ?? [];
    const shape = {
      open_errors: record?.open_errors ?? 0,
      last_heartbeat: record?.last_heartbeat ?? null,
      messages_failed_24h: record?.messages_failed_24h ?? 0,
    };
    return {
      id: tenant.id,
      slug: tenant.slug,
      business_name: tenant.business_name,
      contact_name: tenant.contact_name,
      contact_email: tenant.contact_email,
      contact_phone: tenant.contact_phone,
      logo_url: tenant.logo_url,
      status: tenant.status,
      plan: tenant.plan,
      provider: tenant.provider,
      a2p_status: tenant.a2p_status,
      moduleIds,
      lastHeartbeat: shape.last_heartbeat,
      openErrors: shape.open_errors,
      sent24h: record?.messages_sent_24h ?? 0,
      failed24h: shape.messages_failed_24h,
      health: tenantHealthState(shape),
    };
  });

  const tab: ClientTab = filters.tab === "offboarded" ? "offboarded" : "clients";
  const inTab = all.filter((row) =>
    tab === "offboarded" ? row.status === "offboarded" : row.status !== "offboarded",
  );

  const counts = {
    clients: all.filter((row) => row.status !== "offboarded").length,
    offboarded: all.filter((row) => row.status === "offboarded").length,
  };

  const summary: ClientListSummary = {
    total: counts.clients,
    active: all.filter((row) => row.status === "active").length,
    paused: all.filter((row) => row.status === "paused").length,
    needsAttention: all.filter((row) => row.status !== "offboarded" && row.health !== "healthy").length,
  };

  const healthFilter = filters.health ? HEALTH_LABEL[filters.health] : undefined;

  const filtered = inTab.filter((row) => {
    if (filters.status && row.status !== filters.status) return false;
    if (filters.plan && row.plan !== filters.plan) return false;
    if (filters.provider && row.provider !== filters.provider) return false;
    if (healthFilter && row.health !== healthFilter) return false;
    if (filters.a2pStatus && row.a2p_status !== filters.a2pStatus) return false;
    if (filters.module && !row.moduleIds.includes(filters.module)) return false;
    if (filters.attention && row.health === "healthy") return false;
    return matchesSearch(row, filters.search ?? "");
  });

  const sort = filters.sort ?? { key: "health" as ClientSortKey, direction: "asc" as const };
  const factor = sort.direction === "desc" ? -1 : 1;
  const sorted = filtered.toSorted((a, b) => {
    if (sort.key === "business") {
      return a.business_name.localeCompare(b.business_name) * factor;
    }
    if (sort.key === "plan") {
      return a.plan.localeCompare(b.plan) * factor;
    }
    if (sort.key === "status") {
      return a.status.localeCompare(b.status) * factor;
    }
    if (sort.key === "heartbeat") {
      const left = a.lastHeartbeat ? new Date(a.lastHeartbeat).getTime() : 0;
      const right = b.lastHeartbeat ? new Date(b.lastHeartbeat).getTime() : 0;
      return (left - right) * factor;
    }
    const rank = HEALTH_RANK[a.health] - HEALTH_RANK[b.health];
    if (rank !== 0) return rank * factor;
    return a.business_name.localeCompare(b.business_name);
  });

  const pageSize = filters.pageSize ?? 20;
  const page = Math.max(1, filters.page ?? 1);
  const start = (page - 1) * pageSize;

  return {
    ok: true,
    data: {
      rows: sorted.slice(start, start + pageSize),
      total: sorted.length,
      page,
      pageSize,
      counts,
      summary,
    },
  };
}

export type CredentialLabel = {
  provider: string;
  label: string;
  updated_at: string;
};

export type HealthDay = { date: string; state: TenantHealthState };

export type ClientDetail = {
  tenant: Tenant;
  modules: TenantModuleRow[];
  credentials: CredentialLabel[];
  health: {
    state: TenantHealthState;
    lastHeartbeat: string | null;
    sent24h: number;
    failed24h: number;
    openErrors: number;
  };
  history: HealthDay[];
  errors: HealthEvent[];
  audit: Array<AuditEntry & { actor: string | null }>;
  notes: TenantNoteWithAuthor[];
  onboarding: OnboardingState;
  messageCopy: MessageCopy;
};

/** Seven days back from today, oldest first, as YYYY-MM-DD. */
function lastSevenDays(): string[] {
  const days: string[] = [];
  const today = new Date();
  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = new Date(today.getTime() - offset * 24 * 60 * 60 * 1000);
    days.push(day.toISOString().slice(0, 10));
  }
  return days;
}

async function actorNames(
  supabase: SupabaseClient,
  ids: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const { data } = await supabase
    .from("profiles")
    .select("id, email, full_name")
    .in("id", unique);
  const names = new Map<string, string>();
  for (const row of (data ?? []) as Array<{ id: string; email: string; full_name: string | null }>) {
    names.set(row.id, row.full_name ?? row.email);
  }
  return names;
}

export async function getTenantDetail(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<ClientDetail | null>> {
  const tenant = await getTenantById(supabase, tenantId);
  if (!tenant.ok) return tenant;
  if (!tenant.data) return { ok: true, data: null };

  const [modules, credentials, health, heartbeats, errors, audit, notes, onboarding, messageCopy] =
    await Promise.all([
      query<TenantModuleRow[]>(() =>
        supabase
          .from("tenant_modules")
          .select("*")
          .eq("tenant_id", tenantId)
          .order("module_id", { ascending: true })
          .returns<TenantModuleRow[]>(),
      ),
      query<CredentialLabel[]>(() =>
        supabase.rpc("tenant_credential_labels", { p_tenant_id: tenantId }),
      ),
      query<TenantHealthRecord[]>(() => supabase.rpc("tenant_health")),
      query<Heartbeat[]>(() =>
        supabase
          .from("heartbeats")
          .select("*")
          .eq("tenant_id", tenantId)
          .gte("date", lastSevenDays()[0])
          .order("date", { ascending: true })
          .returns<Heartbeat[]>(),
      ),
      listHealthEvents(supabase, { tenantId, openOnly: true }),
      listAudit(supabase, { tenantId }),
      listTenantNotes(supabase, tenantId),
      getOnboardingState(supabase, tenant.data),
      getMessageCopy(supabase, tenantId),
    ]);

  if (!modules.ok) return modules;
  if (!credentials.ok) return credentials;
  if (!health.ok) return health;
  if (!heartbeats.ok) return heartbeats;
  if (!errors.ok) return errors;
  if (!audit.ok) return audit;
  if (!notes.ok) return notes;
  if (!onboarding.ok) return onboarding;
  if (!messageCopy.ok) return messageCopy;

  const record = health.data.find((row) => row.tenant_id === tenantId);
  const shape = {
    open_errors: record?.open_errors ?? 0,
    last_heartbeat: record?.last_heartbeat ?? null,
    messages_failed_24h: record?.messages_failed_24h ?? 0,
  };

  const heartbeatByDate = new Map(heartbeats.data.map((row) => [row.date, row]));
  const history: HealthDay[] = lastSevenDays().map((date) => {
    const row = heartbeatByDate.get(date);
    if (!row) return { date, state: "down" };
    return {
      date,
      state: row.errors > 0 || row.messages_failed > 0 ? "degraded" : "healthy",
    };
  });

  const recentAudit = audit.data.slice(0, 10);
  const names = await actorNames(supabase, [
    ...recentAudit.map((entry) => entry.actor_id),
    ...notes.data.map((note) => note.author_id),
  ]);

  return {
    ok: true,
    data: {
      tenant: tenant.data,
      modules: modules.data,
      credentials: credentials.data,
      health: {
        state: tenantHealthState(shape),
        lastHeartbeat: shape.last_heartbeat,
        sent24h: record?.messages_sent_24h ?? 0,
        failed24h: shape.messages_failed_24h,
        openErrors: shape.open_errors,
      },
      history,
      errors: errors.data,
      audit: recentAudit.map((entry) => ({
        ...entry,
        actor: names.get(entry.actor_id) ?? null,
      })),
      notes: notes.data.map((note) => ({
        ...note,
        author: names.get(note.author_id) ?? null,
      })),
      onboarding: onboarding.data,
      messageCopy: messageCopy.data,
    },
  };
}
