"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getClientSession } from "@/lib/auth/session";
import { setReplyRead } from "@/lib/db/email-replies";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";

const inputSchema = z.object({
  id: z.string().uuid(),
  read: z.boolean(),
});

export type ReplyReadActionResult = {
  error: string | null;
  value?: boolean;
};

/** The owner marks one reply New or Read. Staff cannot change the mark. */
export async function setReplyReadAction(
  replyId: string,
  read: boolean,
): Promise<ReplyReadActionResult> {
  const session = await getClientSession();
  if (!session.ok) {
    return { error: "Your session ended. Sign in and try again." };
  }
  if (session.data.role !== "client_admin") {
    return { error: "Only the owner can change a reply mark." };
  }

  const parsed = inputSchema.safeParse({ id: replyId, read });
  if (!parsed.success) {
    return { error: "Choose a reply to mark." };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return { error: "The app is not configured. Contact pr-axis." };
  }

  const updated = await setReplyRead(
    supabase,
    session.data.tenant.id,
    parsed.data.id,
    parsed.data.read,
  );
  if (!updated.ok) {
    const message = await failAction(
      updated.error,
      { tenantId: session.data.tenant.id, module: "mail" },
      "That did not go through. Try again.",
    );
    return { error: message };
  }
  if (!updated.data) {
    return { error: "That reply could not be found." };
  }

  revalidatePath("/inbox");
  return { error: null, value: parsed.data.read };
}
