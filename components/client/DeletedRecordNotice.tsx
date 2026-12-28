import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { RECENTLY_DELETED_DELETE } from "@/lib/recently-deleted";

const KIND_WORD = { contact: "client", project: "project", invoice: "invoice", quote: "quote" } as const;

/** What a page shows when its record was deleted but can still come back. */
export function DeletedRecordNotice({
  kind,
  name,
  backHref,
}: {
  kind: keyof typeof KIND_WORD;
  name: string;
  backHref: string;
}) {
  return (
    <>
      <PageHeader
        title={RECENTLY_DELETED_DELETE.noticeTitle(KIND_WORD[kind])}
        description={name}
        backHref={backHref}
      />
      <Card>
        <CardBody className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-muted">{RECENTLY_DELETED_DELETE.noticeBody}</p>
          <Button href="/settings/recently-deleted" variant="secondary" size="sm" className="min-h-11">
            {RECENTLY_DELETED_DELETE.noticeLink}
          </Button>
        </CardBody>
      </Card>
    </>
  );
}
