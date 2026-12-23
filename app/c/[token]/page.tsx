import type { Metadata } from "next";
import {
  ClientPageUnavailable,
  ClientPageView,
} from "@/components/client-page/ClientPageView";
import { CLIENT_PAGE } from "@/lib/client-page";
import { getClientPageByToken } from "@/lib/db/client-page";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: CLIENT_PAGE.title };

/**
 * The customer's one page: what they have been quoted, what they were billed,
 * what is still open, and what is still owed. The token in the path is the
 * whole permission, so the page reads no session and one contact's rows only.
 * A bad, turned-off or unknown token shows the same plain line.
 */
export default async function ClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams?: Promise<{ page?: string | string[] }>;
}) {
  const [{ token }, query] = await Promise.all([
    params,
    searchParams ?? Promise.resolve<{ page?: string | string[] }>({}),
  ]);
  const admin = getAdminSupabase();
  const requestedPage = Array.isArray(query.page) ? query.page[0] : query.page;
  const page = admin
    ? await getClientPageByToken(admin, token, { page: requestedPage })
    : null;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl items-start px-4 py-8 sm:px-6">
      <div className="w-full rounded-card border border-hairline bg-raised px-4 py-5 text-sm text-ink sm:px-6 sm:py-6">
        {page?.ok && page.data ? <ClientPageView page={page.data} /> : <ClientPageUnavailable />}
      </div>
    </main>
  );
}
