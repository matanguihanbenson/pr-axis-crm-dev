import { buildOutboundMessage, type CleanMail } from "@/lib/mail/outbound";

/**
 * A compile-time proof that a message cannot be made without the builder.
 * `CleanMail` carries a brand that only `lib/mail/outbound.ts` can set, so a
 * hand-written object fails the type check. `npm run typecheck` runs this file.
 */

// @ts-expect-error a hand-written object cannot be a clean message
const forged: CleanMail = { raw: "From: alice@example.com\r\n\r\nBody" };

// @ts-expect-error a clean message needs the builder's brand
const alsoForged: CleanMail = {};

const built = buildOutboundMessage({
  from: { address: "alice@example.com" },
  to: ["bob@example.com"],
  subject: "Hello",
  text: "Hello.",
});

void forged;
void alsoForged;
void built;
