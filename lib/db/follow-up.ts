import type { SupabaseClient } from "@supabase/supabase-js";
import { followUpFields } from "@/lib/follow-up";
import { query } from "./result";

export function followUpAssignees(db: SupabaseClient) {
  return query<Array<{ id: string; label: string }>>(() =>
    db.rpc("follow_up_assignees"),
  );
}

export function changeFollowUp(
  db: SupabaseClient,
  tenant: string,
  id: string,
  version: string,
  fields: ReturnType<typeof followUpFields>,
) {
  let update = db
    .from("opportunities")
    .update(fields)
    .eq("tenant_id", tenant)
    .eq("id", id)
    .eq("updated_at", version)
    .is("closed_at", null)
    .is("archived_at", null);
  if (fields.next_action === null)
    update = update.not("next_action", "is", null);
  return query<{ contact_id: string }>(() =>
    update.select("contact_id").single(),
  );
}

export function followUpQueue(
  db: SupabaseClient,
  tenant: string,
  page: number,
) {
  return query<
    Array<{
      id: string;
      pipeline_id: string;
      contact_id: string;
      title: string;
      next_action: string | null;
      action_due: string | null;
    }>
  >(() =>
    db
      .from("opportunities")
      .select(
        "id,pipeline_id,contact_id,title,next_action,action_due,contacts!inner(deleted_at),pipelines!inner(archived_at)",
      )
      .eq("tenant_id", tenant)
      .is("contacts.deleted_at", null)
      .is("pipelines.archived_at", null)
      .is("closed_at", null)
      .is("archived_at", null)
      .order("action_due", { nullsFirst: false })
      .order("id")
      .range(page * 50, page * 50 + 49),
  );
}
