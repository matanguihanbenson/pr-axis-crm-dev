import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { rowsToCsv, zipChunks } from "@/lib/export-csv";
import { businessCurrency, exportKinds } from "@/lib/export-kinds";
import { tenantDataExportChunks } from "@/lib/db/tenant-data-export";

/**
 * The spreadsheet export: one CSV per kind in one zip, built from the same
 * streamed JSON rows the one-file export uses. One kind is in memory at a
 * time, and the zip bytes go out as they are made.
 */
export async function* tenantDataExportZip(
  supabase: SupabaseClient,
  tenantId: string,
  now: Date = new Date(),
): AsyncGenerator<Uint8Array> {
  const chunks = tenantDataExportChunks(supabase, tenantId, { now });
  const iterator = chunks[Symbol.asyncIterator]();
  const first = await iterator.next();
  if (first.done) return;
  const currency = businessCurrency(first.value);

  const source = (async function* () {
    yield first.value;
    while (true) {
      const next = await iterator.next();
      if (next.done) return;
      yield next.value;
    }
  })();

  const entries = (async function* () {
    for await (const part of exportKinds(source)) {
      const csv = rowsToCsv(part.rows, currency);
      yield { name: `${part.name}.csv`, bytes: new TextEncoder().encode(csv) };
    }
  })();

  yield* zipChunks(entries, now);
}
