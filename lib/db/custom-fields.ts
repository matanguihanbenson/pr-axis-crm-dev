import type { SupabaseClient } from "@supabase/supabase-js";
import {
  checkValue,
  cleanChoices,
  cleanLabel,
  refusedFieldKind,
  refusedFieldSentence,
  type FieldDef,
  type FieldRecordType,
  type FieldType,
  type FieldWithValue,
  type RecordType,
} from "@/lib/fields-words";
import { AppError } from "@/lib/errors";
import { recordAudit } from "./audit";
import { planLimitRefusal } from "./limits";
import { query, type Result } from "./result";

type DefRow = {
  id: string;
  record_type: RecordType;
  label: string;
  type: FieldType;
  choices: unknown;
  is_required: boolean;
  position: number;
  retired_at: string | null;
};

function defOf(row: DefRow): FieldDef {
  return {
    id: row.id,
    record_type: row.record_type,
    label: row.label,
    type: row.type,
    choices: Array.isArray(row.choices) ? row.choices.filter((choice): choice is string => typeof choice === "string") : [],
    is_required: row.is_required,
    position: row.position,
    retired_at: row.retired_at,
  };
}

const DEF_COLUMNS = "id, record_type, label, type, choices, is_required, position, retired_at";

/** Retired fields older than 30 days go, with their values. The press never deletes. */
export async function sweepRetired(supabase: SupabaseClient, tenantId: string): Promise<void> {
  await supabase.rpc("custom_fields_sweep", { p_tenant: tenantId });
}

export async function listFieldDefs(
  supabase: SupabaseClient,
  tenantId: string,
  recordType: RecordType,
): Promise<Result<{ active: FieldDef[]; retired: FieldDef[] }>> {
  await sweepRetired(supabase, tenantId);
  const rows = await query<DefRow[]>(() =>
    supabase
      .from("custom_field_defs")
      .select(DEF_COLUMNS)
      .eq("tenant_id", tenantId)
      .eq("record_type", recordType)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
  );
  if (!rows.ok) return rows;
  const defs = rows.data.map(defOf);
  return { ok: true, data: { active: defs.filter((def) => def.retired_at === null), retired: defs.filter((def) => def.retired_at !== null) } };
}

export async function readRecordFields(
  supabase: SupabaseClient,
  tenantId: string,
  recordType: RecordType,
  recordId: string,
  currency: string | null,
): Promise<Result<{ fields: FieldWithValue[]; missingRequired: string[] }>> {
  const defs = await listFieldDefs(supabase, tenantId, recordType);
  if (!defs.ok) return defs;
  if (defs.data.active.length === 0) return { ok: true, data: { fields: [], missingRequired: [] } };

  const values = await query<Array<{ field_id: string; value_text: string }>>(() =>
    supabase
      .from("custom_field_values")
      .select("field_id, value_text")
      .eq("tenant_id", tenantId)
      .eq("record_id", recordId)
      .in("field_id", defs.data.active.map((def) => def.id)),
  );
  if (!values.ok) return values;
  const byField = new Map(values.data.map((row) => [row.field_id, row.value_text]));

  const fields = defs.data.active.map((def) => ({ ...def, value: byField.get(def.id) ?? null }));
  return {
    ok: true,
    data: {
      fields,
      missingRequired: fields.filter((field) => field.is_required && !field.value).map((field) => field.label),
    },
  };
}

export * from "@/lib/fields-words";

/** Values for many records of one type, keyed by record id, in one read. */
export async function readFieldValuesForRecords(
  supabase: SupabaseClient,
  tenantId: string,
  fieldIds: string[],
  recordIds: string[],
): Promise<Result<Record<string, Record<string, string>>>> {
  if (fieldIds.length === 0 || recordIds.length === 0) return { ok: true, data: {} };
  const rows = await query<Array<{ field_id: string; record_id: string; value_text: string }>>(() =>
    supabase
      .from("custom_field_values")
      .select("field_id, record_id, value_text")
      .eq("tenant_id", tenantId)
      .in("field_id", fieldIds)
      .in("record_id", recordIds),
  );
  if (!rows.ok) return rows;
  const byRecord: Record<string, Record<string, string>> = {};
  for (const row of rows.data) {
    const record = (byRecord[row.record_id] ??= {});
    record[row.field_id] = row.value_text;
  }
  return { ok: true, data: byRecord };
}

export type FieldWrite = { field: FieldDef; value: string | null };

/** Check every typed value before anything is written, so one bad field stops no half save. */
export function checkWrites(fields: FieldDef[], raw: Record<string, string>): Result<FieldWrite[]> {
  const writes: FieldWrite[] = [];
  for (const field of fields) {
    const checked = checkValue(field, raw[field.id]);
    if (!checked.ok) return { ok: false, error: new AppError("CRM_VALIDATION_FAILED", { message: checked.error }) };
    writes.push({ field, value: checked.data });
  }
  return { ok: true, data: writes };
}

/** An empty value is stored as an empty text, so no client needs a delete grant. */
export async function saveRecordFields(
  supabase: SupabaseClient,
  tenantId: string,
  writes: FieldWrite[],
  recordId: string,
): Promise<Result<null>> {
  if (writes.length === 0) return { ok: true, data: null };

  return query<null>(async () => {
    const { error } = await supabase.from("custom_field_values").upsert(
      writes.map((write) => ({
        tenant_id: tenantId,
        field_id: write.field.id,
        record_id: recordId,
        value_text: write.value ?? "",
      })),
      { onConflict: "field_id,record_id" },
    );
    return { data: null, error };
  });
}

export type FieldActor = { userId: string; role: string };

export async function addField(
  supabase: SupabaseClient,
  tenantId: string,
  actor: FieldActor,
  input: {
    label: string;
    type: FieldType;
    choices: string[];
    isRequired: boolean;
    recordType?: FieldRecordType;
  },
): Promise<Result<{ id: string; position: number }>> {
  const recordType = input.recordType ?? "person";
  const refused = await planLimitRefusal(supabase, tenantId, "custom_fields", { recordType });
  if (refused) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", {
        message: refused,
        detail: { planLimit: "custom_fields", recordType },
      }),
    };
  }
  const defs = await listFieldDefs(supabase, tenantId, recordType);
  if (!defs.ok) return defs;
  const label = cleanLabel(input.label);
  if (!label) {
    return { ok: false, error: new AppError("CRM_VALIDATION_FAILED", { message: "Give the field a name, then try again." }) };
  }
  if (refusedFieldKind(label)) {
    return { ok: false, error: new AppError("CRM_VALIDATION_FAILED", { message: refusedFieldSentence(label, "field") }) };
  }
  const choices = input.type === "choice" ? cleanChoices(input.choices) : [];
  if (input.type === "choice" && choices.length === 0) {
    return { ok: false, error: new AppError("CRM_VALIDATION_FAILED", { message: "Add at least one choice, then try again." }) };
  }
  const position = defs.data.active.reduce((max, def) => Math.max(max, def.position), 0) + 1;

  const added = await query<{ id: string }>(() =>
    supabase
      .from("custom_field_defs")
      .insert({
        tenant_id: tenantId,
        record_type: recordType,
        label,
        type: input.type,
        choices,
        is_required: input.isRequired,
        position,
        created_by: actor.userId,
      })
      .select("id")
      .single<{ id: string }>(),
  );
  if (!added.ok) return added;

  await recordAudit({
    tenantId,
    actorId: actor.userId,
    actorRole: actor.role,
    action: "custom_field.added",
    targetType: "custom_field",
    targetId: added.data.id,
    detail: { label, type: input.type, position, record_type: recordType },
    module: "core_crm",
  });
  return { ok: true, data: { id: added.data.id, position } };
}

export async function retireField(
  supabase: SupabaseClient,
  tenantId: string,
  actor: FieldActor,
  fieldId: string,
): Promise<Result<null>> {
  const retired = await query<{ id: string; label: string }>(() =>
    supabase
      .from("custom_field_defs")
      .update({ retired_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .eq("id", fieldId)
      .select("id, label")
      .single<{ id: string; label: string }>(),
  );
  if (!retired.ok) return retired;
  await recordAudit({
    tenantId,
    actorId: actor.userId,
    actorRole: actor.role,
    action: "custom_field.retired",
    targetType: "custom_field",
    targetId: fieldId,
    detail: { label: retired.data.label },
    module: "core_crm",
  });
  return { ok: true, data: null };
}

/** Restore inside 30 days. After that the sweep has taken the field and the values. */
export async function restoreField(
  supabase: SupabaseClient,
  tenantId: string,
  actor: FieldActor,
  fieldId: string,
): Promise<Result<null>> {
  const restored = await query<{ id: string; label: string }>(() =>
    supabase
      .from("custom_field_defs")
      .update({ retired_at: null })
      .eq("tenant_id", tenantId)
      .eq("id", fieldId)
      .select("id, label")
      .single<{ id: string; label: string }>(),
  );
  if (!restored.ok) return restored;
  await recordAudit({
    tenantId,
    actorId: actor.userId,
    actorRole: actor.role,
    action: "custom_field.restored",
    targetType: "custom_field",
    targetId: fieldId,
    detail: { label: restored.data.label },
    module: "core_crm",
  });
  return { ok: true, data: null };
}
