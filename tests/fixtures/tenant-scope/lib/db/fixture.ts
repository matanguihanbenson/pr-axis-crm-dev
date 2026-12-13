import type { SupabaseClient } from "@supabase/supabase-js";

export async function readHeldContacts(admin: SupabaseClient, tenantId: string) {
  return admin.from("contacts").select("id").eq("tenant_id", tenantId);
}

export async function readUnheldContacts(admin: SupabaseClient) {
  return admin.from("contacts").select("id");
}
