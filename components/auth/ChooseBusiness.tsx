"use client";

import { useRouter } from "next/navigation";
import { BusinessSwitcher } from "@/components/client/BusinessSwitcher";
import type { Business } from "@/lib/db/membership";

export function ChooseBusiness({
  businesses,
  suspendedBusinessName,
}: {
  businesses: Business[];
  suspendedBusinessName: string | null;
}) {
  const router = useRouter();

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-xl font-semibold tracking-tight text-ink">Choose a business</h1>
        <p className="text-sm text-muted">
          {suspendedBusinessName
            ? `Your access to ${suspendedBusinessName} is suspended. Choose another business to continue.`
            : "Choose the business you want to work in."}
        </p>
      </div>

      <BusinessSwitcher businesses={businesses} onSwitched={() => router.replace("/dashboard")} />
    </div>
  );
}
