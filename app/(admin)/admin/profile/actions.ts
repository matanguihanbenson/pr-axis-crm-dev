"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import type { AccountState } from "@/lib/forms/states";
import { AppError } from "@/lib/errors";
import { getServerSupabase } from "@/lib/supabase/server";

const schema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Enter at least 2 characters.")
    .max(80, "Use 80 characters or fewer."),
});

export async function saveProfileAction(
  _previous: AccountState,
  formData: FormData,
): Promise<AccountState> {
  const session = await getAdminSession();
  if (!session.ok) {
    return { error: session.error.message, notice: null, fields: {} };
  }

  const parsed = schema.safeParse({ fullName: formData.get("fullName") });
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Enter your name.";
    return { error: message, notice: null, fields: { fullName: message } };
  }

  try {
    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const { error } = await supabase
      .from("profiles")
      .update({ full_name: parsed.data.fullName })
      .eq("id", session.data.userId);

    if (error) {
      return {
        error: `Your name was not saved. ${error.message} (${error.code ?? "no code"})`,
        notice: null,
        fields: {},
      };
    }

    revalidatePath("/admin/profile");
    return { error: null, notice: "Name saved.", fields: {} };
  } catch (cause) {
    return {
      error: cause instanceof AppError ? cause.message : "Your name was not saved.",
      notice: null,
      fields: {},
    };
  }
}
