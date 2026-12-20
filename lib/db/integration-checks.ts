import "server-only";

import { isFileStorageConfigured } from "@/lib/file-storage";
import {
  connectionRows,
  type ConnectionFacts,
  type ConnectionRow,
} from "@/lib/integration-checks";
import { polarConfigured } from "@/lib/payments/polar";
import { platformChannelAvailability } from "@/lib/providers/platform";

/**
 * Reads each connection once and keeps only a yes or no per row. The values
 * never leave this function; the page gets booleans, never a key.
 */
export function connectionFacts(
  channels: { email: boolean; sms: boolean; whatsapp: boolean },
  env: Record<string, string | undefined> = process.env,
): ConnectionFacts {
  return {
    email: channels.email,
    "inbound-mail": Boolean(env.RESEND_WEBHOOK_SECRET?.trim()),
    whatsapp: channels.whatsapp,
    telephony: channels.sms,
    "file-storage": isFileStorageConfigured(env),
    payments: polarConfigured(env),
  };
}

export async function readConnections(): Promise<ConnectionRow[]> {
  const channels = await platformChannelAvailability();
  return connectionRows(connectionFacts(channels));
}
