import { Card, CardBody } from "@/components/ui/Card";

export function ClientPreviewInactive() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-4 py-10">
      <Card>
        <CardBody className="space-y-2">
          <h1 className="text-lg font-semibold text-ink">This preview is not active.</h1>
          <p className="text-sm text-muted">
            This preview has been turned off. Please contact pr-axis dev and we will switch it
            back on for you.
          </p>
        </CardBody>
      </Card>
    </main>
  );
}
