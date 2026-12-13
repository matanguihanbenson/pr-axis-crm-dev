import { createHash } from "node:crypto";

/**
 * SEC-303. A trigger that is retried must reuse the run it already opened, or
 * the first slow answer becomes a second send. The run id is derived from the
 * business event instead of minted at random, so two attempts name one run and
 * the unique index on `workflow_runs.run_id` refuses the second insert.
 *
 * A contact-only event can legitimately repeat (a second inquiry, a second
 * missed call), so it carries a coarse time bucket. A booking event is once per
 * appointment, so its bucket is always zero.
 */
const BUCKET_MS = 10 * 60 * 1000;

export function triggerBucket(now = Date.now()): number {
  return Math.floor(now / BUCKET_MS);
}

export function triggerRunId(parts: {
  tenantId: string;
  moduleId: string;
  event: string;
  subject: string;
  bucket?: number;
}): string {
  const key = [
    parts.tenantId,
    parts.moduleId,
    parts.event,
    parts.subject,
    parts.bucket ?? 0,
  ].join(":");
  const bytes = Buffer.from(
    createHash("sha256").update(`pr-axis-trigger:${key}`).digest().subarray(0, 16),
  );
  bytes.writeUInt8((bytes.readUInt8(6) & 0x0f) | 0x50, 6);
  bytes.writeUInt8((bytes.readUInt8(8) & 0x3f) | 0x80, 8);
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
