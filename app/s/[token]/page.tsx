import type { Metadata } from "next";
import { ContactStatementView } from "@/components/statement/ContactStatementView";
import { CONTACT_STATEMENT } from "@/lib/contact-statement";
import { getContactStatementByToken } from "@/lib/db/contact-statements";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: CONTACT_STATEMENT.publicTitle };
export const dynamic = "force-dynamic";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl items-start px-4 py-8 sm:px-6">
      <div className="w-full rounded-card border border-hairline bg-raised px-4 py-5 text-sm text-ink sm:px-6 sm:py-6">
        {children}
      </div>
    </main>
  );
}

/**
 * The customer's statement page. The token is the only key it trusts. It shows
 * one contact's sent invoices with money still owed, in that contact's own
 * business, with no sign-in and no other customer's data.
 */
export default async function StatementLinkPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = getAdminSupabase();
  if (!admin) {
    return (
      <Shell>
        <p className="text-muted">{CONTACT_STATEMENT.unavailable}</p>
      </Shell>
    );
  }

  const statement = await getContactStatementByToken(admin, token);
  if (!statement.ok || !statement.data) {
    return (
      <Shell>
        <p className="text-muted">{CONTACT_STATEMENT.unavailable}</p>
      </Shell>
    );
  }

  return (
    <Shell>
      <ContactStatementView statement={statement.data} />
    </Shell>
  );
}
