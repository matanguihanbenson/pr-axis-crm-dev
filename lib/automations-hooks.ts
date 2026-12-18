import "server-only";

import {
  rescheduleVisitRemindersForAppointment,
  runAutomationsForTrigger,
} from "@/lib/automations-runner";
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

/** Updates pending visit reminders after a visit moves or stops being booked. */
export async function fireVisitReminderRescheduled(input: {
  tenantId: string;
  appointmentId: string;
}): Promise<void> {
  const admin = getAdminSupabase();
  if (!admin) return;
  try {
    await rescheduleVisitRemindersForAppointment(admin, input);
  } catch {
    // The appointment already changed. A reminder problem never undoes it.
  }
}
