import { planReply } from "@/lib/mail/reply";
import type { VerifiedSender } from "@/lib/db/mail-senders";

/**
 * A compile-time proof that a reply cannot name its own recipient. The only
 * `VerifiedSender` comes from the database module, and `planReply` will not
 * run without one. `npm run typecheck` runs this file.
 */

// @ts-expect-error a hand-written object is not a stored verified sender
const forged: VerifiedSender = {
  tenantId: "tenant-1",
  threadKey: "thread-1",
  address: "stranger@example.com",
  verifiedAt: "2026-12-11T10:00:00.000Z",
};

// @ts-expect-error a reply without a stored sender does not compile
planReply({
  row: {
    tenant_id: "tenant-1",
    state: "forwarded",
    subject: "Quote",
    body_text: "Body",
    thread_key: "thread-1",
  },
  from: { address: "shop@example.com" },
  text: "Hello.",
});

void forged;
