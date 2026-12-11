import { Button } from "@/components/ui/Button";

export default function GuideNotFound() {
  return (
    <div className="max-w-3xl">
      <h1 className="text-xl font-semibold text-ink">This article is not here.</h1>
      <p className="mt-2 text-sm text-muted">
        The address may be old, or the article may have a new name.
      </p>
      <div className="mt-4">
        <Button variant="primary" href="/support/guides">
          Open the Help centre
        </Button>
      </div>
    </div>
  );
}
