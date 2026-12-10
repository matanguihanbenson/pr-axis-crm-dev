"use server";

import { revalidatePath } from "next/cache";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { saveLeadNote } from "@/lib/db/leads";
import { AppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * Saves the note on a lead. Both client roles may write a lead, and the
 * capability in use is contacts.write, because a lead is a contacts row until
 * the work is won.
 */
export async function saveLeadNoteAction(
  leadId: string,
  note: string,
): Promise<{ error: string | null }> {
  const session = await getClientSession();
  if (!session.ok) return { error: "Your session ended. Sign in and try again." };
  if (!can(session.data.role, "contacts.write")) {
    return { error: "You do not have permission to change this lead." };
  }

  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The app is not configured. Contact pr-axis." };

  const result = await saveLeadNote(supabase, session.data.tenant.id, leadId, note);
  if (!result.ok) {
    await failAction(result.error, {
      tenantId: session.data.tenant.id,
      module: "leads",
    });
    return {
      error:
        result.error.code === "CRM_VALIDATION_FAILED"
          ? "The note is too long. Keep it under 2000 characters."
          : "The note was not saved. Try again.",
    };
  }

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  return { error: null };
}
