import { Globe, Phone } from "lucide-react";
import { CompanyLogoControl } from "@/components/client/CompanyLogoControl";
import { FactList } from "@/components/shared/FactList";
import { Card, CardBody } from "@/components/ui/Card";
import { customerSinceWords, type CompanyHeaderFacts } from "@/lib/db/company-content";
import { formatDate } from "@/lib/utils/format";

function websiteHref(website: string): string {
  const trimmed = website.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function CompanyHeaderCard({
  company,
  facts,
  timeZone,
  canEditLogo,
}: {
  company: {
    id: string;
    name: string;
    logoUrl: string | null;
    phone: string | null;
    website: string | null;
    createdAt: string;
  };
  facts: CompanyHeaderFacts;
  timeZone: string;
  canEditLogo: boolean;
}) {
  const phone = company.phone?.trim() ?? "";
  const website = company.website?.trim() ?? "";

  return (
    <Card>
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-start gap-4">
          <CompanyLogoControl
            companyId={company.id}
            companyName={company.name}
            logoUrl={company.logoUrl}
            canEdit={canEditLogo}
          />
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-semibold wrap-anywhere text-ink">{company.name}</h1>
            <p className="mt-0.5 text-xs text-muted">
              {customerSinceWords(company.createdAt, timeZone)}
            </p>
            {phone || website ? (
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-sm">
                {phone ? (
                  <a
                    href={`tel:${phone}`}
                    className="inline-flex min-h-11 items-center gap-1.5 text-ink hover:text-accent"
                  >
                    <Phone className="size-4 shrink-0" aria-hidden />
                    <span className="break-all">{phone}</span>
                  </a>
                ) : null}
                {website ? (
                  <a
                    href={websiteHref(website)}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex min-h-11 items-center gap-1.5 break-all text-accent hover:underline"
                  >
                    <Globe className="size-4 shrink-0" aria-hidden />
                    <span className="break-all">{website}</span>
                  </a>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        <FactList
          rows={[
            ["Domain", facts.domain ?? "No domain"],
            ["Industry", facts.industry ?? "No industry"],
            ["Owner", facts.owner ?? "No owner"],
            ["Created", formatDate(company.createdAt, timeZone)],
          ]}
        />
      </CardBody>
    </Card>
  );
}
