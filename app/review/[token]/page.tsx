import type { Metadata } from "next";
import { ReviewForm } from "@/components/review/ReviewForm";
import { REVIEW_FORM, getReviewInvite } from "@/lib/db/reviews";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Leave a review" };

const UNAVAILABLE = "The review page is not available right now.";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg items-start px-4 py-10">
      <div className="w-full rounded-card border border-hairline bg-raised px-5 py-6">
        {children}
      </div>
    </main>
  );
}

/**
 * The customer's page. The token is the only key it trusts: it reads one request
 * row, and that row names the business and the person. No sign-in, no other
 * business's data.
 */
export default async function PublicReviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = getAdminSupabase();
  if (!admin) {
    return (
      <Shell>
        <p className="text-sm text-muted">{UNAVAILABLE}</p>
      </Shell>
    );
  }

  const invite = await getReviewInvite(admin, token);
  if (!invite.ok) {
    return (
      <Shell>
        <p className="text-sm text-muted">{UNAVAILABLE}</p>
      </Shell>
    );
  }

  if (invite.data.state === "unknown") {
    return (
      <Shell>
        <p className="text-sm text-muted">{REVIEW_FORM.unknown}</p>
      </Shell>
    );
  }

  if (invite.data.state === "used") {
    return (
      <Shell>
        <p className="text-sm text-muted">{REVIEW_FORM.used}</p>
      </Shell>
    );
  }

  return (
    <Shell>
      <h1 className="break-words text-xl font-semibold text-ink">{invite.data.businessName}</h1>
      <p className="mt-1 text-sm text-muted">How was your visit, {invite.data.firstName}?</p>
      <div className="mt-5">
        <ReviewForm token={token} reviewerName={invite.data.reviewerName} />
      </div>
    </Shell>
  );
}
