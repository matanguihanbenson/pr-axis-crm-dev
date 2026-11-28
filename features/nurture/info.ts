import type { ModuleInfo } from "@/lib/modules";

export const info = {
  id: "nurture",
  title: "Follow-up",
  body: "If someone does not reply, the system follows up on day 1, day 3, and day 7, then stops. It stops immediately if they reply or book, so no one gets repeated messages. You can change the timing and the wording in Settings.",
} satisfies ModuleInfo;
