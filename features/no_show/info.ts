import type { ModuleInfo } from "@/lib/modules";

export const info = {
  id: "no_show",
  title: "No-show follow-up",
  body: "If a customer misses their appointment, the system sends one message offering to rebook. If they still do not book, one more message goes out after 2 days. You mark a no-show from Calendar.",
} satisfies ModuleInfo;
