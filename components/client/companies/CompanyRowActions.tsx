"use client";

import { useState } from "react";
import { CompanyEditDialog } from "@/components/client/CompanyEditDialog";
import { RowActions } from "@/components/shared/RowActions";
import type { CompanyListRow } from "@/lib/db/companies";
import type { FieldWithValue } from "@/lib/fields-words";

function externalWebsiteHref(value: string): string | null {
  const candidate = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

export function CompanyRowActions({
  company,
  fields,
  currency,
}: {
  company: CompanyListRow;
  fields?: FieldWithValue[];
  currency?: string | null;
}) {
  const [editOpen, setEditOpen] = useState(false);
  const website = company.website ? externalWebsiteHref(company.website) : null;

  return (
    <>
      <RowActions
        name={company.name}
        items={[
          { label: "Open company", icon: "company", href: `/companies/${company.id}` },
          company.phone ? { label: "Call company", icon: "phone", href: `tel:${company.phone}` } : null,
          company.email ? { label: "Email company", icon: "mail", href: `mailto:${company.email}` } : null,
          website
            ? { label: "Open website", icon: "external", href: website, target: "_blank", rel: "noopener noreferrer" }
            : null,
          { label: "Edit company", icon: "edit", onSelect: () => setEditOpen(true) },
        ]}
      />
      <CompanyEditDialog
        company={company}
        fields={fields}
        currency={currency}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
    </>
  );
}
