import type { Metadata } from "next";
import { WebsiteForm } from "@/components/website-form/WebsiteForm";
import { BusinessLogo } from "@/components/shared/BusinessLogo";
import { getTurnstileView } from "@/lib/auth/turnstile";
import { getWebsiteFormBusiness } from "@/lib/db/website-form";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { WEBSITE_FORM } from "@/lib/website-form";

export const metadata: Metadata = { title: WEBSITE_FORM.title };

/**
 * The business's own contact form, put on their website. The token is the whole
 * permission, so the page reads no session and one business's name and logo. A
 * bad or turned-off token shows the same plain line.
 */
export default async function WebsiteFormPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = getAdminSupabase();
  const business = admin ? await getWebsiteFormBusiness(admin, token) : null;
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
            <p className="mt-1 mb-4 text-muted">
              {WEBSITE_FORM.intro} {business.data.businessName}.
            </p>
            <WebsiteForm token={token} siteKey={view.siteKey} />
          </>
        ) : (
          <p className="text-muted">{WEBSITE_FORM.unavailable}</p>
        )}
      </div>
    </main>
  );
}
