import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";

export const metadata = { title: "Guide not found" };

export default function GuideNotFound() {
  return (
    <Card className="max-w-3xl">
      <CardBody className="space-y-3">
        <h1 className="text-xl font-semibold text-ink">Guide not found.</h1>
        <div>
          <Button variant="secondary" href="/support/guides">
            Back to Help centre
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
