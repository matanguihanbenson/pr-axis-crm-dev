import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { AppError } from "@/lib/errors";
import { sendPlatformEmail } from "@/lib/email/resend";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * The send-connect-link flow: the admin never holds the client's provider
 * login, so the client authorizes from a single-use link that is bound to their
 * tenant and expires in seven days, like the onboarding code.
 */

const LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * COPY: needs riv's approval. The connect-link email has no approved wording
 * in the spec, so this is the proposed text.
 */
export const CONNECT_LINK_SUBJECT = "Connect your account to pr-axis";

function bodyFor(businessName: string, providerName: string, url: string): string {
  return [
    `Hello ${businessName},`,
    "",
    `Use this link to connect ${providerName} to your pr-axis workspace. You will sign in to ${providerName} on its own screen, so pr-axis never sees your password.`,
    "",
    url,
    "",
    "The link works once and expires in seven days. If it has expired, ask us for a new one.",
    "",
    "pr-axis",
  ].join("\n");
}

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export type ConnectLink = { url: string; expiresAt: string; emailedTo: string | null };

export async function createConnectLink(input: {
  tenantId: string;
  tenantName: string;
  provider: string;
  providerName: string;
  expectedAccount?: string | null;
  actorId: string;
}): Promise<ConnectLink> {
  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");

  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + LINK_TTL_MS).toISOString();

  const { error } = await admin.from("oauth_connect_links").insert({
    tenant_id: input.tenantId,
    provider: input.provider,
    token_hash: tokenHash,
    expected_account: input.expectedAccount?.trim() || null,
    expires_at: expiresAt,
    created_by: input.actorId,
  });
  if (error) {
    throw new AppError("CRM_VALIDATION_FAILED", { detail: { reason: error.message } });
  }

  const url = `${appUrl()}/api/oauth/${input.provider}/start?link=${token}`;

  const { data: tenant } = await admin
    .from("tenants")
    .select("contact_email")
    .eq("id", input.tenantId)
    .maybeSingle<{ contact_email: string | null }>();

  const emailedTo = tenant?.contact_email ?? null;
  if (emailedTo) {
    const sent = await sendPlatformEmail(
      emailedTo,
      CONNECT_LINK_SUBJECT,
      bodyFor(input.tenantName, input.providerName, url),
    );
    if (!sent.ok) {
      throw new AppError(
        sent.skipped ? "CRM_RESEND_NOT_CONFIGURED" : "CRM_EMAIL_SEND_FAILED",
        { detail: { provider: "resend", reason: sent.error } },
      );
    }
  }

  return { url, expiresAt, emailedTo };
}

export type ConsumedConnectLink = {
  id: string;
  tenantId: string;
  provider: string;
  expectedAccount: string | null;
};

export async function consumeConnectLink(
  token: string,
  provider: string,
): Promise<ConsumedConnectLink> {
  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const { data } = await admin
    .from("oauth_connect_links")
    .select("id, tenant_id, provider, expected_account, expires_at, used_at")
    .eq("token_hash", tokenHash)
    .maybeSingle<{
      id: string;
      tenant_id: string;
      provider: string;
      expected_account: string | null;
      expires_at: string;
      used_at: string | null;
    }>();

  if (
    !data ||
    data.provider !== provider ||
    data.used_at ||
    new Date(data.expires_at).getTime() < Date.now()
  ) {
    throw new AppError("CRM_OAUTH_STATE_INVALID", {
      detail: { reason: "connect_link", provider },
    });
  }

  const marked = await admin
    .from("oauth_connect_links")
    .update({ used_at: new Date().toISOString() })
    .eq("id", data.id)
    .is("used_at", null)
    .select("id")
    .maybeSingle<{ id: string }>();
  if (!marked.data) {
    throw new AppError("CRM_OAUTH_STATE_INVALID", {
      detail: { reason: "connect_link_used", provider },
    });
  }

  return {
    id: data.id,
    tenantId: data.tenant_id,
    provider: data.provider,
    expectedAccount: data.expected_account,
  };
}
