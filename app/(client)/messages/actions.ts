"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { platformSchema } from "@/lib/db/inbox";
import { guardAction } from "@/lib/http/action-guard";
import { getServerSupabase } from "@/lib/supabase/server";
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("send"),
    body: z.string().trim().min(1).max(4000),
  }),
  z.object({
    action: z.literal("read"),
    id: z.uuid(),
    platform: platformSchema,
  }),
]);
export async function updateInbox(input: unknown) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return "Check the message and try again.";
  const session = await getClientSession();
  const db = await getServerSupabase();
  if (!session.ok || !db) return "Sign in again to update your inbox.";
  const { tenant, userId, role } = session.data;
  await requireFeatureEnabled(tenant.id, "instant_reply", "messages");
  const change = parsed.data;
  if (change.action === "send" && !can(role, "messages.send"))
    return "Your role cannot send team messages.";

  const guarded = await guardAction(
    {
      scope: "inbox",
      key: userId,
      limit: 100,
      windowMs: 60_000,
      maxBytes: 8 * 1024,
      payload: change,
      timeoutMs: 15_000,
    },
    async () => {
      const { error } =
        change.action === "send"
          ? await db
              .from("team_messages")
              .insert({ tenant_id: tenant.id, body: change.body })
          : await db
              .from("inbox_reads")
              .upsert(
                {
                  tenant_id: tenant.id,
                  user_id: userId,
                  platform: change.platform,
                  message_id: change.id,
                },
                { ignoreDuplicates: true },
              );
      if (error) {
        console.error("Inbox update failed", error.code);
        return "Your inbox could not be updated. Refresh and try again.";
      }
      revalidatePath("/messages");
      return null;
    },
  );

  if (!guarded.ok) return "Too many requests. Try again in a minute.";
  return guarded.value;
}
