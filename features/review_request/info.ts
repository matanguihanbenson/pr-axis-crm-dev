import type { ModuleInfo } from "@/lib/modules";

export const info = {
  id: "review_request",
  title: "Review request",
  body: "When you mark a job as done, the customer gets a text and an email with your Google review link. If they do not leave a review, the system tries again on day 1 and day 3. You can see every request in Reviews.",
} satisfies ModuleInfo;
