import { Button } from "@/components/ui/Button";

/**
 * The client app stays closed until approval. A self-serve owner who has not
 * been approved yet sees this instead of any client data, with the stepper as
 * the only way forward.
 */
export function PendingReview({ businessName }: { businessName: string }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[40rem] flex-col justify-center px-4 py-12 sm:px-6">
      <section className="rounded-card border border-hairline bg-surface p-6 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          {businessName} is waiting for review
        </h1>
        <p className="mt-3 text-sm text-muted">
          We&apos;ll review your onboarding and get you live shortly. You can open your onboarding
          to check or change what you sent.
        </p>
        <div className="mt-6">
          <Button href="/onboarding" variant="primary" size="lg">
            Go to onboarding
          </Button>
        </div>
      </section>
    </main>
  );
}
