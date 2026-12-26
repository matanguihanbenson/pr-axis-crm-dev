"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { addFollowUpDays } from "@/lib/follow-ups";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

const SNOOZE_DAYS = 7;

const input = z.object({
  kind: z.enum(["invoice", "quote", "deal", "task"]),
  itemId: z.string().uuid(),
});

export type SnoozeFollowUpResult = { ok: true; until: string } | { error: string };

/** Hide one Follow-ups row for this person for 7 days. Re-running extends the day. */
export async function snoozeFollowUpAction(raw: unknown): Promise<SnoozeFollowUpResult> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { error: "This row cannot be snoozed." };

  const session = await getClientSession();
  if (!session.ok) return { error: "Sign in again to snooze this row." };
  const { tenant, userId } = session.data;
  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The CRM is not configured. Ask your admin to check the setup." };

  const today = dateInZone(new Date(), tenant.timezone ?? "UTC");
  const until = addFollowUpDays(today, SNOOZE_DAYS);

  const { error } = await supabase.from("follow_up_snoozes").upsert(
    {
      tenant_id: tenant.id,
      user_id: userId,
      kind: parsed.data.kind,
      item_id: parsed.data.itemId,
      snoozed_until: until,
    },
    { onConflict: "tenant_id,user_id,kind,item_id" },
  );
  if (error) {
    await logPageFailure(
      new AppError("CRM_FOLLOW_UP_SNOOZE_FAILED", { detail: { reason: error.message }, module: "tasks" }),
      { tenantId: tenant.id, module: "tasks" },
    );
    return { error: "The snooze was not saved. The row stays in the list." };
  }

  revalidatePath("/follow-ups");
  return { ok: true, until };
}
