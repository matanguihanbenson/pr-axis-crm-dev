import type { Metadata } from "next";
import { Mail } from "lucide-react";
import { EmailTemplatesWorkspace } from "@/components/client/EmailTemplatesWorkspace";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { listEmailTemplates } from "@/lib/db/email-templates";
import { AppError } from "@/lib/errors";
import { emailBusinessFacts } from "@/lib/mail/email-template-facts";
import { getServerSupabase } from "@/lib/supabase/server";
import { defaultBrandColor } from "@/lib/themes";

export const metadata: Metadata = { title: "Email templates" };

export default async function EmailTemplatesPage() {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={new AppError("CRM_CONFIG_MISSING")} />;

  const templates = await listEmailTemplates(supabase, session.data.tenant.id);
  if (!templates.ok) return <ClientPageFailure error={templates.error} />;

  return (
    <>
      <PageHeader
        title="Email templates"
        description="Write the emails your business sends, with your logo, colors and words."
        backHref="/settings"
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Email templates" }]}
        info={
          <InfoPopover
            title="Email templates"
            label="Email templates"
            body="A template belongs to this business. Tags fill in saved facts when the email is sent. A test email goes only to you. A Payment receipt template is used for the receipt after a confirmed payment; without one, a plain receipt with the amount, plan and date is sent."
          />
        }
      />

      <EmailTemplatesWorkspace
        templates={templates.data}
        canWrite={can(session.data.role, "settings.write")}
        business={emailBusinessFacts(session.data.tenant)}
        senderEmail={session.data.email}
        defaultAccentColor={session.data.tenant.brand_color ?? defaultBrandColor}
      />
    </>
  );
}
