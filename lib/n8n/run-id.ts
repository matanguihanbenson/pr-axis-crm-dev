import { createHash } from "node:crypto";

/**
 * SEC-303. A trigger that is retried must reuse the run it already
 * opened, or the first slow answer becomes a second send. The run id is derived
 * from the business event itself instead of minted at random, so two attempts
 * at one event name one run and the unique index on `workflow_runs.run_id`
 * refuses the second insert.
 *
 * The identity is the event, never a clock window. A booking names its
 * appointment, a missed call names the provider call id, and any other caller
 * passes the id it already has. Two different events a second apart therefore
 * get two runs; a 10 minute bucket used to merge them and silently drop the
 * second send. A caller with no event identity gets a fresh key, because the
 * app cannot know two posts are one event and must not guess.
 */
export function triggerRunId(parts: {
  tenantId: string;
  moduleId: string;
  event: string;
  eventKey: string;
}): string {
  const key = [parts.tenantId, parts.moduleId, parts.event, parts.eventKey].join(":");
  const bytes = Buffer.from(
    createHash("sha256").update(`pr-axis-trigger:${key}`).digest().subarray(0, 16),
  );
  bytes.writeUInt8((bytes.readUInt8(6) & 0x0f) | 0x50, 6);
  bytes.writeUInt8((bytes.readUInt8(8) & 0x3f) | 0x80, 8);
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
