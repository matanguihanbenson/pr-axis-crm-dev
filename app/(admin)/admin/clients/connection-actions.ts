"use server";

import { revalidatePath } from "next/cache";
import { requireAdminContext } from "@/lib/auth/admin-context";
import { recordAuditOrThrow } from "@/lib/db/audit";
import { AppError, describeError } from "@/lib/errors";
import { createConnectLink } from "@/lib/oauth/connect-links";
import { getProvider } from "@/lib/providers/registry";

export type ConnectLinkState = {
  error: string | null;
  notice: string | null;
  url: string | null;
};

/**
 * The admin never holds the client's provider login, so this sends a
 * single-use link bound to the tenant and returns it for copying too.
 */
export async function sendConnectLink(
  tenantId: string,
  providerId: string,
  expectedAccount: string,
): Promise<ConnectLinkState> {
  try {
    const context = await requireAdminContext();
    const provider = await getProvider(providerId);
    if (!provider) {
      return { error: "Unknown integration.", notice: null, url: null };
    }

    const { data: tenant, error } = await context.supabase
      .from("tenants")
      .select("business_name")
      .eq("id", tenantId)
      .maybeSingle<{ business_name: string }>();
    if (error || !tenant) {
      return { error: "Client not found.", notice: null, url: null };
    }

    const link = await createConnectLink({
      tenantId,
      tenantName: tenant.business_name,
      provider: provider.id,
      providerName: provider.name,
      expectedAccount,
      actorId: context.session.userId,
    });

    await recordAuditOrThrow(context.supabase, {
      tenantId,
      actorId: context.session.userId,
      actorRole: context.session.profile.role,
      action: "provider_connect_link_sent",
      targetType: "provider_connection",
      detail: {
        provider: provider.id,
        emailedTo: link.emailedTo,
        expiresAt: link.expiresAt,
      },
    });

    revalidatePath(`/admin/clients/${tenantId}`);
    return {
      error: null,
      notice: link.emailedTo
        ? `Link sent to ${link.emailedTo}. It works once and expires in seven days.`
        : "Link created. This client has no contact email, so copy the link and send it yourself.",
      url: link.url,
    };
  } catch (cause) {
    if (cause instanceof AppError) {
      return {
        error: cause.code === "CRM_RESEND_NOT_CONFIGURED"
          ? "Platform email is not configured. The link was created."
          : describeError(cause),
        notice: null,
        url: null,
      };
    }
    return { error: "The link could not be created.", notice: null, url: null };
  }
}
