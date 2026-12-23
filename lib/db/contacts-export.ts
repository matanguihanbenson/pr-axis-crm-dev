import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { dateInZone } from "@/lib/booking";
import { leadStateLabel } from "@/lib/leads";
import { escapeDownloadCsvCell, CSV_BOM } from "@/lib/utils/csv";
import { listCompanies } from "./companies";
import { listContacts, type ContactFilters } from "./contacts";
import { followUpAssignees } from "./follow-up";
import { query } from "./result";
import { sourceBucket } from "./leads-content";
import type { Contact } from "./types";

export const CONTACT_EXPORT_PAGE = 500;
export const CONTACT_EXPORT_HEADERS = [
  "Name",
  "Business",
  "Email",
  "Phone",
  "Source",
  "Status",
  "Owner",
  "Created date",
] as const;

export function contactExportFilename(slug: string, day: string): string {
  return `contacts-${slug}-${day}.csv`;
}

function csvLine(cells: ReadonlyArray<string>): string {
  return `${cells.map((cell) => escapeDownloadCsvCell(cell)).join(",")}\r\n`;
}

/** One row of the file, with the same columns as the header. */
export function contactCsvRow(
  row: Pick<Contact, "name" | "email" | "phone" | "source" | "lifecycle" | "created_at">,
  names: { company: string; owner: string; timeZone: string },
): string {
  return csvLine([
    row.name,
    names.company,
    row.email ?? "",
    row.phone ?? "",
    sourceBucket(row.source).label,
    leadStateLabel(row.lifecycle),
    names.owner,
    dateInZone(new Date(row.created_at), names.timeZone),
  ]);
}

async function openDealOwners(
  supabase: SupabaseClient,
  tenantId: string,
  contactIds: string[],
  names: Map<string, string>,
): Promise<Map<string, string>> {
  const owners = new Map<string, string>();
  if (contactIds.length === 0) return owners;
  const deals = await query<
    Array<{ contact_id: string; action_owner: string | null }>
  >(() =>
    supabase
      .from("opportunities")
      .select("contact_id, action_owner")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .is("archived_at", null)
      .is("closed_at", null)
      .in("contact_id", contactIds),
  );
  if (!deals.ok) throw deals.error;
  for (const deal of deals.data) {
    const owner = deal.action_owner ? names.get(deal.action_owner) : null;
    if (owner && !owners.has(deal.contact_id)) owners.set(deal.contact_id, owner);
  }
  return owners;
}

/**
 * One CSV for the contacts the owner is looking at, sent a page of rows at a
 * time so a long list never waits for the whole file in memory.
 */
export async function* contactCsvChunks(
  supabase: SupabaseClient,
  tenant: { id: string; timezone: string | null },
  filters: Pick<
    ContactFilters,
    "search" | "companyId" | "tag" | "filter" | "today" | "timeZone" | "owedContactIds"
  >,
): AsyncGenerator<string> {
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const companies = await listCompanies(supabase, tenant.id);
  if (!companies.ok) throw companies.error;
  const companyNames = new Map(companies.data.map((company) => [company.id, company.name]));
  const assignees = await followUpAssignees(supabase);
  if (!assignees.ok) throw assignees.error;
  const assigneeNames = new Map(assignees.data.map((member) => [member.id, member.label]));

  yield `${CSV_BOM}${csvLine([...CONTACT_EXPORT_HEADERS])}`;

  for (let offset = 0; ; offset += CONTACT_EXPORT_PAGE) {
    const page = await listContacts(supabase, tenant.id, {
      ...filters,
      lifecycle: "won",
      limit: CONTACT_EXPORT_PAGE,
      offset,
    });
    if (!page.ok) throw page.error;
    const rows: Contact[] = page.data;
    if (rows.length === 0) break;
    const owners = await openDealOwners(
      supabase,
      tenant.id,
      rows.map((row) => row.id),
      assigneeNames,
    );
    for (const row of rows) {
      yield contactCsvRow(row, {
        company: row.company_id ? companyNames.get(row.company_id) ?? "" : "",
        owner: owners.get(row.id) ?? "",
        timeZone,
      });
    }
    if (rows.length < CONTACT_EXPORT_PAGE) break;
  }
}
