import type { CleanMail } from "@/lib/mail/outbound";
import type { MailProvider, ProviderResult } from "./types";

export type TestProvider = MailProvider & { calls: CleanMail[] };

/**
 * A provider for tests. It records every message it was given and answers as
 * the test asks, so a send can be proved without a key or a network.
 */
export function createTestProvider(
  answer:
    | ProviderResult
    | ((message: CleanMail) => ProviderResult | Promise<ProviderResult>) = {
    ok: true,
    providerMessageId: "test-message",
  },
): TestProvider {
  const calls: CleanMail[] = [];

  return {
    name: "test",
    calls,
    async send(message: CleanMail): Promise<ProviderResult> {
      calls.push(message);
      if (typeof answer === "function") return answer(message);
      return { ...answer };
    },
  };
}
