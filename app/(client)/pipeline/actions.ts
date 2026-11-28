"use server";

import { revalidatePath } from "next/cache";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { moveContactToStage } from "@/lib/db/pipeline";
import { AppError } from "@/lib/errors";
import { getServerSupabase } from "@/lib/supabase/server";

export async function moveContactStageAction(contactId: string, stage: string): Promise<void> {
  const session = await getClientSession();
  if (!session.ok) throw session.error;
  if (!can(session.data.role, "contacts.write")) {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot change stages" } });
  }
  if (!contactId || !stage) {
    throw new AppError("CRM_VALIDATION_FAILED", { detail: { fields: ["contactId", "stage"] } });
  }

  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

  const result = await moveContactToStage(supabase, session.data.tenant.id, contactId, stage);
  if (!result.ok) throw result.error;

  revalidatePath("/pipeline");
  revalidatePath("/contacts");
  revalidatePath("/dashboard");
}
