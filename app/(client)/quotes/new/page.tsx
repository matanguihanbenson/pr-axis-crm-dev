import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { QuoteForm, type QuoteSeed } from "@/components/client/quotes/QuoteForm";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getLead } from "@/lib/db/leads";
import { listQuoteTemplates } from "@/lib/db/quote-templates";
import { templateSeed } from "@/lib/quote-templates";
import { listServiceChoices } from "@/lib/db/quotes";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { LEAD_QUOTE } from "@/lib/leads";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "New quote" };

const options = z.object({
  lead: z.uuid().optional().catch(undefined),
  template: z.uuid().optional().catch(undefined),
});

/** A lead's note fills one line, and the quote title takes the company or the name. */
function seedFromLead(lead: {
  id: string;
  name: string;
  company_name: string | null;
  notes: string | null;
}): QuoteSeed {
  return {
    title: (lead.company_name?.trim() || lead.name).slice(0, 200),
    person: { id: lead.id, label: lead.name },
    lines: [
      { description: (lead.notes ?? "").slice(0, 200), quantity: "1", price: "" },
    ],
  };
}

export default async function NewQuotePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "quotes" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "quotes");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "quotes",
        })}
      />
    );
  }

  const { lead: leadId, template: templateId } = options.parse(await searchParams);
  const lead = leadId ? await getLead(supabase, tenant.id, leadId) : null;
  if (lead && !lead.ok) {
    return (
      <PanelError
        failure={await logPageFailure(lead.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }

  const services = await listServiceChoices(supabase, tenant.id);
  if (!services.ok) {
    return (
      <PanelError
        failure={await logPageFailure(services.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }

  const record = lead?.data ?? null;
  const templates = templateId ? await listQuoteTemplates(supabase, tenant.id) : null;
  const template =
    templateId && templates?.ok ? (templates.data.find((row) => row.id === templateId) ?? null) : null;
  const templateValues = template ? templateSeed(template) : null;
  const seed = record
    ? seedFromLead(record)
    : templateValues
      ? { ...templateValues, person: null }
      : undefined;
  const header = (
    <PageHeader
      title="New quote"
      description="Pick the person, add the lines, and save it as a draft."
      backHref={record ? `/leads/${record.id}` : "/quotes"}
      breadcrumbs={
        record
          ? [
              { label: "Leads", href: "/leads" },
              { label: record.name, href: `/leads/${record.id}` },
              { label: "New quote" },
            ]
          : [{ label: "Quotes", href: "/quotes" }, { label: "New quote" }]
      }
    />
  );

  // A quote is sent by email, so a lead with no email is told before the form
  // opens, in the same plain way the lead's other actions refuse.
  if (record && !record.email) {
    return (
      <>
        {header}
        <p role="alert" className="text-sm text-muted">
          {LEAD_QUOTE.noEmailTitle} {LEAD_QUOTE.noEmailBody}
        </p>
      </>
    );
  }

  return (
    <>
      {header}
      <QuoteForm
        services={services.data}
        currency={tenant.currency_code ?? null}
        seed={seed}
      />
    </>
  );
}
