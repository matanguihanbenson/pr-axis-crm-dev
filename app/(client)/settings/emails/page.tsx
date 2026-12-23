import type { Metadata } from "next";
import { Mail } from "lucide-react";
import { EmailIdentityCard } from "@/components/client/EmailIdentityCard";
import { WeeklyRecapCard } from "@/components/client/WeeklyRecapCard";
import { EmailTemplatesWorkspace } from "@/components/client/EmailTemplatesWorkspace";
import { EmailSettingsSections } from "@/components/client/email-templates/EmailSettingsSections";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { PageHeader } from "@/components/shared/PageHeader";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { listEmailTemplates } from "@/lib/db/email-templates";
import { readRecapEnabled } from "@/lib/db/weekly-recap";
import { AppError } from "@/lib/errors";
import { normalizeDomain } from "@/lib/mail/domain";
import { readSendingDomainView } from "@/lib/mail/domain-check";
import { emailBusinessFacts } from "@/lib/mail/email-template-facts";
import { platformFromAddress } from "@/lib/mail/test-message";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { defaultBrandColor } from "@/lib/themes";

export const metadata: Metadata = { title: "Email templates" };

export default async function EmailTemplatesPage() {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;

  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={new AppError("CRM_CONFIG_MISSING")} />;

  const admin = getAdminSupabase();
  const [templates, sendingDomain, recapEnabled] = await Promise.all([
    listEmailTemplates(supabase, session.data.tenant.id),
    admin ? readSendingDomainView(admin, session.data.tenant.id) : Promise.resolve(null),
    readRecapEnabled(supabase, session.data.tenant.id),
  ]);
  if (!templates.ok) return <ClientPageFailure error={templates.error} />;
  if (!recapEnabled.ok) return <ClientPageFailure error={recapEnabled.error} />;

  const businessDomainResult = normalizeDomain(
    session.data.tenant.contact_email ?? session.data.tenant.notify_email ?? "",
  );
  const businessDomain = businessDomainResult.ok ? businessDomainResult.domain : null;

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
            body="A template belongs to this business. Merge fields fill in saved facts when the email is sent. Drag a block from Blocks into the email to add it, drag blocks to reorder them, and press a block in the body or the preview to edit its words. Put the cursor in the subject or a field, then press Insert beside a merge field. The live preview uses sample details Maria Santos and Northline Studio at phone or desktop width. Press Duplicate template to copy the saved template as Copy of its name. A test email goes only to you. A Payment receipt template is used for the receipt after a confirmed payment; without one, a plain receipt with the amount, plan and date is sent."
          />
        }
      />

      <EmailSettingsSections
        sender={
          <EmailIdentityCard
            senderName={session.data.tenant.email_sender_name ?? ""}
            replyTo={session.data.tenant.email_reply_to ?? ""}
            signature={session.data.tenant.email_signature ?? ""}
            businessName={session.data.tenant.business_name}
            fromAddress={platformFromAddress() ?? "hello@example.com"}
            canWrite={can(session.data.role, "settings.write")}
          />
        }
        templates={
          <EmailTemplatesWorkspace
            templates={templates.data}
            canWrite={can(session.data.role, "settings.write")}
            business={emailBusinessFacts(session.data.tenant)}
            senderEmail={session.data.email}
            defaultAccentColor={session.data.tenant.brand_color ?? defaultBrandColor}
            sendingDomainVerified={sendingDomain?.canSend ?? false}
            businessDomain={businessDomain}
          />
        }
        recap={
          <WeeklyRecapCard
            enabled={recapEnabled.data}
            isOwner={session.data.role === "client_admin"}
          />
        }
      />
    </>
  );
}
