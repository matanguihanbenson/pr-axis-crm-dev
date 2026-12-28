/**
 * Turns the export rows into CSV, and the CSV files into a zip, without a
 * third-party package. The whole business never sits in memory: one kind is
 * built, added to the zip, and let go before the next begins.
 */

import { toDownloadCsv } from "@/lib/utils/csv";

/** Internal keys never reach a spreadsheet: an id is not a column a person reads. */
const HIDDEN_KEY = /(^id$|_id$|_at$|^position$|token|secret|storage_path|download_url)/i;

export function csvHeaderName(key: string, currency: string): string {
  const words = key.replace(/_cents$/, "").replace(/_/g, " ").trim();
  const plain = words.charAt(0).toUpperCase() + words.slice(1);
  return key.endsWith("_cents") ? `${plain} (${currency})` : plain;
}

/**
 * One CSV for a kind: a header row of plain names, then one row per record.
 * A money column is written as a plain decimal in the business currency, and
 * the shared spreadsheet writer adds the byte order mark and the quoting.
 */
export function rowsToCsv(
  rows: ReadonlyArray<Record<string, unknown>>,
  currency: string,
): string {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (seen.has(key) || HIDDEN_KEY.test(key) || key === "id") continue;
      seen.add(key);
      keys.push(key);
    }
  }
  if (keys.length === 0) return "";
  const headers = keys.map((key) => csvHeaderName(key, currency));
  const cells = rows.map((row) =>
    keys.map((key) => {
      const value = row[key];
      if (value === null || value === undefined) return "";
      if (typeof value === "boolean") return value ? "yes" : "no";
      if (typeof value === "number") {
        return key.endsWith("_cents") ? (value / 100).toFixed(2) : String(value);
      }
      if (Array.isArray(value) || typeof value === "object") return "";
      return String(value);
    }),
  );
  return toDownloadCsv(headers, cells);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date): { time: number; date: number } {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day =
    ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, date: day };
}

export type ZipEntry = { name: string; bytes: Uint8Array };

/**
 * A store-only zip needs no compression to open in a spreadsheet, and it keeps
 * the local header sizes known before the bytes go out, so the file streams.
 */
export function zipEntryParts(
  entry: ZipEntry,
  offset: number,
  now: Date,
): { local: Uint8Array; central: Uint8Array } {
  const name = new TextEncoder().encode(entry.name);
  const crc = crc32(entry.bytes);
  const size = entry.bytes.byteLength;
  const stamp = dosDateTime(now);

  const local = new Uint8Array(30 + name.length);
  const localView = new DataView(local.buffer);
  localView.setUint32(0, 0x04034b50, true);
  localView.setUint16(4, 20, true);
  localView.setUint16(6, 0, true);
  localView.setUint16(8, 0, true);
  localView.setUint16(10, stamp.time, true);
  localView.setUint16(12, stamp.date, true);
  localView.setUint32(14, crc, true);
  localView.setUint32(18, size, true);
  localView.setUint32(22, size, true);
  localView.setUint16(26, name.length, true);
  localView.setUint16(28, 0, true);
  local.set(name, 30);

  const central = new Uint8Array(46 + name.length);
  const centralView = new DataView(central.buffer);
  centralView.setUint32(0, 0x02014b50, true);
  centralView.setUint16(4, 20, true);
  centralView.setUint16(6, 20, true);
  centralView.setUint16(8, 0, true);
  centralView.setUint16(10, 0, true);
  centralView.setUint16(12, stamp.time, true);
  centralView.setUint16(14, stamp.date, true);
  centralView.setUint32(16, crc, true);
  centralView.setUint32(20, size, true);
  centralView.setUint32(24, size, true);
  centralView.setUint16(28, name.length, true);
  centralView.setUint16(30, 0, true);
  centralView.setUint16(32, 0, true);
  centralView.setUint16(34, 0, true);
  centralView.setUint16(36, 0, true);
  centralView.setUint32(38, 0, true);
  centralView.setUint32(42, offset, true);
  central.set(name, 46);
  return { local, central };
}

export function zipEnd(count: number, centralSize: number, centralOffset: number): Uint8Array {
  const out = new Uint8Array(22);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(4, 0, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, count, true);
  view.setUint16(10, count, true);
  view.setUint32(12, centralSize, true);
  view.setUint32(16, centralOffset, true);
  view.setUint16(20, 0, true);
  return out;
}

/** The zip bytes in order: each entry, then the central directory, then the end. */
export async function* zipChunks(
  entries: AsyncIterable<ZipEntry>,
  now: Date,
): AsyncGenerator<Uint8Array> {
  let offset = 0;
  const central: Uint8Array[] = [];
  for await (const entry of entries) {
    const parts = zipEntryParts(entry, offset, now);
    yield parts.local;
    yield entry.bytes;
    offset += parts.local.byteLength + entry.bytes.byteLength;
    central.push(parts.central);
  }
  const centralOffset = offset;
  let centralSize = 0;
  for (const part of central) {
    yield part;
    centralSize += part.byteLength;
  }
  yield zipEnd(central.length, centralSize, centralOffset);
}

export function exportZipFilename(slug: string, date: string): string {
  return `my-business-${slug}-${date}.zip`;
}
