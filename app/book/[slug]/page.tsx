import type { Metadata } from "next";
import { BusinessLogo } from "@/components/shared/BusinessLogo";
import { WebsiteForm } from "@/components/website-form/WebsiteForm";
import { getTurnstileView } from "@/lib/auth/turnstile";
import { getWebsiteFormBusinessByPageName } from "@/lib/db/website-form";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { WEBSITE_FORM_PAGE } from "@/lib/website-form";

export const metadata: Metadata = { title: WEBSITE_FORM_PAGE.title };

/**
 * The public page Ana puts in her bio. The page name reads one business and its
 * form token, and nothing else: an unknown name and a turned-off page show the
 * same plain line, so no record is exposed.
 */
export default async function WebsiteFormPageBook({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const admin = getAdminSupabase();
  const business = admin ? await getWebsiteFormBusinessByPageName(admin, slug) : null;
  const view = await getTurnstileView();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg items-start px-4 py-10">
      <div className="w-full rounded-card border border-hairline bg-raised px-5 py-6 text-sm text-ink">
        {business?.ok && business.data ? (
          <>
            <BusinessLogo logoUrl={business.data.logoUrl} businessName={business.data.businessName} />
            <h1 className="break-words text-xl font-semibold text-ink">
              {business.data.businessName}
            </h1>
            <p className="mt-1 mb-4 text-muted">{WEBSITE_FORM_PAGE.intro}</p>
            <WebsiteForm token={business.data.token} siteKey={view.siteKey} via="page" />
          </>
        ) : (
          <p className="text-muted">{WEBSITE_FORM_PAGE.unavailable}</p>
        )}
      </div>
    </main>
  );
}
