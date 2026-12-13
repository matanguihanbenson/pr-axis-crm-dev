import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

export type TenantNote = {
  id: string;
  tenant_id: string;
  author_id: string;
  body: string;
  created_at: string;
  updated_at: string;
};

export type TenantNoteWithAuthor = TenantNote & { author: string | null };

/** Admin only. RLS returns nothing for any other role. */
export async function listTenantNotes(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<TenantNote[]>> {
  return query<TenantNote[]>(() =>
    supabase
      .from("tenant_notes")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .returns<TenantNote[]>(),
  );
}

export async function addTenantNote(
  supabase: SupabaseClient,
  tenantId: string,
  authorId: string,
  body: string,
): Promise<Result<TenantNote>> {
  return query<TenantNote>(() =>
    supabase
      .from("tenant_notes")
      .insert({ tenant_id: tenantId, author_id: authorId, body: body.trim() })
      .select("*")
      .single<TenantNote>(),
  );
}

export async function deleteTenantNote(
  supabase: SupabaseClient,
  tenantId: string,
  noteId: string,
): Promise<Result<null>> {
  return query<null>(() =>
    supabase
      .from("tenant_notes")
      .delete()
      .eq("tenant_id", tenantId)
      .eq("id", noteId)
      .select("id")
      .maybeSingle(),
  );
}
