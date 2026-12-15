"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getClientSession } from "@/lib/auth/session";
import {
  FIELD_TYPES,
  addField,
  restoreField,
  retireField,
  type FieldRecordType,
  type FieldType,
} from "@/lib/db/custom-fields";
import { AppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import { getServerSupabase } from "@/lib/supabase/server";

const fieldInput = z.object({
  label: z.string().trim().min(1).max(60),
  type: z.enum(["text", "number", "money", "date", "yesno", "choice"]),
  choices: z.array(z.string()).max(20),
  isRequired: z.boolean(),
  recordType: z.enum(["person", "deal", "company"]).default("person"),
});

const FIELD_ACTION_LIMIT = {
  limit: 20,
  windowMs: 60_000,
  maxBytes: 8 * 1024,
  timeoutMs: 15_000,
} as const;

const RATE_REFUSAL = "Too many requests. Try again in a minute.";

function guardField<T>(userId: string, payload: unknown, run: () => Promise<T>) {
  return guardAction(
    {
      scope: "settings-fields",
      key: userId,
      ...FIELD_ACTION_LIMIT,
      payload,
    },
    run,
  );
}

export type FieldActionResult = { error: string | null };

type FieldContext =
  | { ok: false; error: string }
  | {
      ok: true;
      session: { userId: string; role: string; tenantId: string };
      supabase: NonNullable<Awaited<ReturnType<typeof getServerSupabase>>>;
    };

async function fieldContext(): Promise<FieldContext> {
  const session = await getClientSession();
  if (!session.ok) return { ok: false, error: "Your session ended. Sign in and try again." };
  if (session.data.role !== "client_admin" && session.data.role !== "client_user") {
    return { ok: false, error: "Your role cannot change your fields." };
  }
  const supabase = await getServerSupabase();
  if (!supabase) return { ok: false, error: "The app is not configured. Contact pr-axis." };
  return {
    ok: true,
    session: {
      userId: session.data.userId,
      role: session.data.role,
      tenantId: session.data.tenant.id,
    },
    supabase,
  };
}

function plainError(error: AppError): string {
  return typeof error.detail?.thrown === "string" ? error.detail.thrown : error.message;
}

function revalidateFieldScreens() {
  revalidatePath("/settings/fields");
  revalidatePath("/contacts");
  revalidatePath("/companies");
  revalidatePath("/pipeline");
}

export async function addFieldAction(input: {
  label: string;
  type: FieldType;
  choices: string[];
  isRequired: boolean;
  recordType?: FieldRecordType;
}): Promise<FieldActionResult> {
  const ready = await fieldContext();
  if (!ready.ok) return { error: ready.error };

  const parsed = fieldInput.safeParse(input);
  if (!parsed.success || !FIELD_TYPES.some((entry) => entry.value === parsed.data.type)) {
    return { error: "Check the field name and the type, then try again." };
  }

  const guarded = await guardField(
    ready.session.userId,
    parsed.data,
    async (): Promise<FieldActionResult> => {
      const added = await addField(ready.supabase, ready.session.tenantId, ready.session, {
        label: parsed.data.label,
        type: parsed.data.type,
        choices: parsed.data.choices,
        isRequired: parsed.data.isRequired,
        recordType: parsed.data.recordType,
      });
      if (!added.ok) {
        await failAction(added.error, { tenantId: ready.session.tenantId, module: "core_crm" });
        return { error: plainError(added.error) };
      }

      revalidateFieldScreens();
      return { error: null };
    },
  );
  if (!guarded.ok) return { error: RATE_REFUSAL };
  return guarded.value;
}

export async function retireFieldAction(fieldId: string): Promise<FieldActionResult> {
  const ready = await fieldContext();
  if (!ready.ok) return { error: ready.error };
  if (!z.uuid().safeParse(fieldId).success) return { error: "That field could not be found. Refresh and try again." };

  const guarded = await guardField(
    ready.session.userId,
    { fieldId },
    async (): Promise<FieldActionResult> => {
      const retired = await retireField(ready.supabase, ready.session.tenantId, ready.session, fieldId);
      if (!retired.ok) {
        await failAction(retired.error, { tenantId: ready.session.tenantId, module: "core_crm" });
        return { error: "The field was not set aside. Nothing changed. Try again." };
      }

      revalidateFieldScreens();
      return { error: null };
    },
  );
  if (!guarded.ok) return { error: RATE_REFUSAL };
  return guarded.value;
}

export async function restoreFieldAction(fieldId: string): Promise<FieldActionResult> {
  const ready = await fieldContext();
  if (!ready.ok) return { error: ready.error };
  if (!z.uuid().safeParse(fieldId).success) return { error: "That field could not be found. Refresh and try again." };

  const guarded = await guardField(
    ready.session.userId,
    { fieldId },
    async (): Promise<FieldActionResult> => {
      const restored = await restoreField(ready.supabase, ready.session.tenantId, ready.session, fieldId);
      if (!restored.ok) {
        await failAction(restored.error, { tenantId: ready.session.tenantId, module: "core_crm" });
        return { error: "The field was not restored. Try again." };
      }

      revalidateFieldScreens();
      return { error: null };
    },
  );
  if (!guarded.ok) return { error: RATE_REFUSAL };
  return guarded.value;
}
