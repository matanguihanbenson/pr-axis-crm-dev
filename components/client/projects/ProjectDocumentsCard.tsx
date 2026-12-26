import Link from "next/link";
import { FileText } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { ProjectDocuments } from "@/lib/db/project-documents";

export function ProjectDocumentsCard({
  documents,
  seeAllHref,
  title = "What is open here",
}: {
  documents: ProjectDocuments;
  seeAllHref: string;
  title?: string;
}) {
  const count = documents.invoiceCount + documents.quoteCount;
  return (
    <Card>
      <CardHeader
        title={title}
        icon={<FileText className="size-4" aria-hidden />}
        description="The newest quotes and invoices for this project's client, newest first."
      />
      <CardBody className="border-t border-hairline">
        <p className="text-sm text-muted">
          {count === 0
            ? "No quotes or invoices are linked to this project yet."
            : `${documents.invoiceCount} ${documents.invoiceCount === 1 ? "invoice" : "invoices"}, ${documents.quoteCount} ${documents.quoteCount === 1 ? "quote" : "quotes"}`}
        </p>
        {documents.rows.length > 0 ? (
          <ul className="mt-2 divide-y divide-hairline">
            {documents.rows.map((row) => (
              <li key={`${row.kind}-${row.id}`}>
                <Link
                  href={row.href}
                  className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm hover:text-accent"
                >
                  <span className="min-w-0">
                    <span className="block font-medium tabular-nums text-ink wrap-anywhere">
                      {row.number}
                    </span>
                    <span className="mt-0.5 block text-xs tabular-nums text-muted wrap-anywhere">
                      {row.dateLabel} · {row.amountWords} · {row.stateWords}
                      {row.overdueDays
                        ? ` · ${row.overdueDays === 1 ? "1 day late" : `${row.overdueDays} days late`}`
                        : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted">
                    {row.kind === "quote" ? "Quote" : "Invoice"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        {documents.invoiceCount > 5 ? (
          <Link
            href={seeAllHref}
            className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline"
          >
            See all invoices
          </Link>
        ) : null}
      </CardBody>
    </Card>
  );
}
