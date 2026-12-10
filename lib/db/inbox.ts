import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { query } from "./result";

export const platformSchema = z.enum(["team", "sms", "email"]);
export type Platform = z.infer<typeof platformSchema>;
export type InboxMessage = {
  id: string;
  label: string;
  body: string;
  created_at: string;
  contact_id: string | null;
  unread: boolean;
  status: string | null;
};

export function inboxCounts(db: SupabaseClient, tenant: string) {
  return Promise.all(
    platformSchema.options.map((platform) =>
      query<number>(async () => {
        const { count, error } = await db
          .from("inbox_messages")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenant)
          .eq("platform", platform)
          .eq("unread", true);
        return { data: count, error };
      }),
    ),
  );
}

export function inboxPage(
  db: SupabaseClient,
  tenant: string,
  platform: Platform,
  unread: boolean,
  search: string,
  page: number,
) {
  return query<{ rows: InboxMessage[]; total: number }>(async () => {
    let read = db
      .from("inbox_messages")
      .select("id,label,body,created_at,contact_id,unread,status", {
        count: "exact",
      })
      .eq("tenant_id", tenant)
      .eq("platform", platform);
    if (unread) read = read.eq("unread", true);
    if (search) {
      const pattern = JSON.stringify(
        "%" + search.replace(/[\\%_]/g, "\\$&") + "%",
      );
      read = read.or(`label.ilike.${pattern},body.ilike.${pattern}`);
    }
    const { data, count, error } = await read
      .order("created_at", { ascending: false })
      .order("id")
      .range(page * 50, page * 50 + 49);
    return { data: { rows: data ?? [], total: count ?? 0 }, error };
  });
}
