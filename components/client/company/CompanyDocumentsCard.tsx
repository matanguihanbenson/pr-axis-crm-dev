import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { COMPANY_MONEY } from "@/lib/company-money";
import type { CompanyDocument } from "@/lib/db/company-documents";

export function CompanyDocumentsCard({
  documents,
  title = COMPANY_MONEY.documentsTitle,
}: {
  documents: CompanyDocument[];
  title?: string;
}) {
  return (
    <Card>
      <CardHeader
        title={title}
        icon={<FileText className="size-4" aria-hidden />}
        description={COMPANY_MONEY.documentsDescription}
      />
      <CardBody className="border-t border-hairline">
        {documents.length === 0 ? (
          <p className="text-sm text-muted">{COMPANY_MONEY.documentsEmpty}</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {documents.map((document) => (
              <li key={`${document.kind}-${document.id}`}>
                <Link
                  href={document.href}
                  className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
                >
                  <span className="min-w-0">
                    <span className="block font-medium text-ink wrap-anywhere">
                      {document.number}
                    </span>
                    <span className="mt-0.5 block text-xs tabular-nums text-muted wrap-anywhere">
                      {document.dateLabel} · {document.amountWords} · {document.stateWords}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-muted">
                    {document.kind === "quote" ? "Quote" : "Invoice"}
                    <ArrowRight aria-hidden className="size-3.5" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
