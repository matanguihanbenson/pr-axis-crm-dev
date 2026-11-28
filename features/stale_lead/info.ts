import type { ModuleInfo } from "@/lib/modules";

export const info = {
  id: "stale_lead",
  title: "Stale-lead alert",
  body: "A lead with no activity for 7 days in an open stage gets flagged. You receive an alert with a suggested follow-up message, so a warm lead does not quietly go cold. The check runs once a day.",
} satisfies ModuleInfo;
