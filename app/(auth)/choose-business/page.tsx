import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { ChooseBusiness } from "@/components/auth/ChooseBusiness";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { getBusinessChoice } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Choose a business" };

export default async function ChooseBusinessPage() {
  const choice = await getBusinessChoice();

  if (!choice.ok) {
    return (
      <AuthShell>
        <ErrorBox error={choice.error} />
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <ChooseBusiness
        businesses={choice.data.businesses}
        suspendedBusinessName={choice.data.suspendedBusinessName}
      />
    </AuthShell>
  );
}
