"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { platformFromAddress } from "@/lib/mail/test-message";
import { askAllForReview, askForReview, type AskAllResult, type AskResult } from "./ask";

const contactIdSchema = z.string().uuid();
const contactIdsSchema = z.array(z.string().uuid()).min(1).max(50);

const NO_PERMISSION = "You do not have permission to send a review request.";
const NO_SESSION = "Your session ended. Sign in and try again.";
const NOT_CONFIGURED = "The app is not configured. Contact pr-axis.";
const NO_SENDER = "Email is not set up yet. Ask pr-axis to add the sender address.";

/** One review request for one person of this business. */
export async function askForReviewAction(contactId: string): Promise<AskResult> {
  const parsed = contactIdSchema.safeParse(contactId);
  const failure = async (message: string): Promise<AskResult> => ({
    contactId: parsed.success ? parsed.data : "",
    status: "failed",
    message,
    askedAt: null,
  });

  const session = await getClientSession();
  if (!session.ok) return failure(NO_SESSION);
  if (!can(session.data.role, "contacts.write")) return failure(NO_PERMISSION);
  if (!parsed.success) return failure("Choose a person to ask.");

  const admin = getAdminSupabase();
  if (!admin) return failure(NOT_CONFIGURED);
  const from = platformFromAddress();
  if (!from) return failure(NO_SENDER);

  const result = await askForReview(admin, {
    tenant: session.data.tenant,
    contactId: parsed.data,
    from,
  });
  revalidatePath("/reviews");
  return result;
}

/** The whole block, one person at a time, so one failure does not stop the rest. */
export async function askAllForReviewAction(contactIds: string[]): Promise<AskAllResult> {
  const parsed = contactIdsSchema.safeParse(contactIds);
  const refuse = (message: string): AskAllResult => {
    const ids = parsed.success ? parsed.data : [];
    return {
      count: ids.length,
      sent: 0,
      failed: ids.length,
      already: 0,
      results: ids.map((contactId) => ({ contactId, status: "failed", message, askedAt: null })),
    };
  };

  const session = await getClientSession();
  if (!session.ok) return refuse(NO_SESSION);
  if (!can(session.data.role, "contacts.write")) return refuse(NO_PERMISSION);
  if (!parsed.success) return refuse("Choose the people to ask.");

  const admin = getAdminSupabase();
  if (!admin) return refuse(NOT_CONFIGURED);
  const from = platformFromAddress();
  if (!from) return refuse(NO_SENDER);

  const result = await askAllForReview(admin, {
    tenant: session.data.tenant,
    contactIds: parsed.data,
    from,
  });
  revalidatePath("/reviews");
  return result;
}
