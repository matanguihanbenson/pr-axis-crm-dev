import "server-only";

import { runAutomationsForTrigger } from "@/lib/automations-runner";
import type { AutomationTrigger } from "@/lib/automations";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * Small bridge from an existing server action or data writer to the automation
 * runner. A missing service client or a runner failure never fails the event.
 */
export async function fireAutomationTrigger(input: {
  tenantId: string;
  triggerType: AutomationTrigger;
  sourceRecordId: string;
  contactId: string;
  stageId?: string;
}): Promise<void> {
  const admin = getAdminSupabase();
  if (!admin) return;
  try {
    await runAutomationsForTrigger(admin, input);
  } catch {
    // The event already committed. The automation log keeps any partial work.
  }
}
