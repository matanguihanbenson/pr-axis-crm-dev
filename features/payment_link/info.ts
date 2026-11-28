import type { ModuleInfo } from "@/lib/modules";

export const info = {
  id: "payment_link",
  title: "Payment links",
  body: "Create a payment link for a quote or invoice and send it to your customer. Payments go to your own Stripe account, and the platform never holds your money or stores card details.",
} satisfies ModuleInfo;
