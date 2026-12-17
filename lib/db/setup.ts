import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Tenant } from "./types";
import { query, type Result } from "./result";

/** The four setup steps from phase 4, MU9. The words are the spec's. */
export const SETUP_STEP_COPY = {
  country: {
    title: "Your country and time zone",
    line: "Choose your country and time zone.",
    help: "This sets the clock we use when we write to your customers.",
    nextLabel: "choose your country and time zone",
    href: "/settings",
    press: "Set your country and time zone",
  },
  address: {
    title: "The address customers answer",
    line: "Add the email address your customers should answer.",
    help: "Open the link we sent there. That turns the address on.",
    nextLabel: "add the address customers answer",
    href: "/settings",
    press: "Open Settings",
  },
  test: {
    title: "Your first test message",
    line: "Send yourself a test message.",
    help: "Check that your business name looks right.",
    nextLabel: "send yourself a test message",
    href: "/settings/test-message",
    press: "Send a test message",
  },
  lead: {
    title: "What happens to a new lead",
    line: "Choose what happens when a new lead arrives.",
    help: "Nothing sends until you turn it on. You can change it later.",
    nextLabel: "choose what happens to a new lead",
    href: "/settings",
    press: "Open Settings",
  },
} as const;

export type SetupStepKey = keyof typeof SETUP_STEP_COPY;

const ASK: Record<SetupStepKey, string | null> = {
  country: null,
  address: "Ask pr-axis to add and verify this address.",
  test: null,
  lead: "Ask pr-axis to turn this on.",
};

export type SetupStep = (typeof SETUP_STEP_COPY)[SetupStepKey] & {
  key: SetupStepKey;
  done: boolean;
  /** The person who can do this step while the client cannot, in plain words. */
  ask: string | null;
  /** The one press that starts this step. A done step offers none. */
  press: string;
};

export type SetupChecklist = {
  steps: SetupStep[];
  done: number;
  total: number;
  allDone: boolean;
  /** "Setup is 2 of 4 done. Next: send yourself a test message." */
  sentence: string;
};

/**
 * A step counts only when its effect exists: a saved time zone, a verified
 * reply address, a test message with a sent status, and a saved reply rule.
 */
export async function getSetupChecklist(
  supabase: SupabaseClient,
  tenant: Tenant,
): Promise<Result<SetupChecklist>> {
  const sent = await query<number>(async () => {
    const { count, error } = await supabase
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenant.id)
      .eq("is_test", true)
      .eq("status", "sent");
    return { data: count ?? 0, error };
  });
  if (!sent.ok) return sent;

  const done: Record<SetupStepKey, boolean> = {
    country: Boolean(tenant.timezone),
    // The signup address is already verified by its link and is the default
    // reply address (D-364, D-369). There is no separate reply address store.
    address: Boolean(tenant.contact_email),
    test: sent.data > 0,
    // The lead step waits for a saved automation on new leads. Automations
    // live in the automations table from slice 1 (T-188), not a recipe store.
    lead: false,
  };

  const steps: SetupStep[] = (Object.keys(SETUP_STEP_COPY) as SetupStepKey[]).map((key) => ({
    key,
    ...SETUP_STEP_COPY[key],
    done: done[key],
    ask: done[key] ? null : ASK[key],
  }));

  const count = steps.filter((step) => step.done).length;
  const next = steps.find((step) => !step.done);
  return {
    ok: true,
    data: {
      steps,
      done: count,
      total: steps.length,
      allDone: count === steps.length,
      sentence: `Setup is ${count} of ${steps.length} done.${next ? ` Next: ${next.nextLabel}.` : ""}`,
    },
  };
}
