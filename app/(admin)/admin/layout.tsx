import type { CSSProperties, ReactNode } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { AppearanceProvider } from "@/components/shared/AppearanceProvider";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { getAdminSession } from "@/lib/auth/session";
import { getAdminTheme } from "@/lib/db/theme";
import { defaultMode, defaultTheme, themeVariables } from "@/lib/themes";
import { getServerSupabase } from "@/lib/supabase/server";

// Admin data is live metadata, never prerendered or cached.
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getAdminSession();

  if (!session.ok) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
        <ErrorBox error={session.error} showCode={session.error.code !== "CRM_UNAUTHORIZED"} />
      </main>
    );
  }

  const supabase = await getServerSupabase();
  const appearance = supabase ? await getAdminTheme(supabase, session.data.userId) : null;
  const theme = appearance?.ok ? appearance.data.theme : defaultTheme;
  const mode = appearance?.ok ? appearance.data.mode : defaultMode;

  return (
    <AppearanceProvider initialTheme={theme} initialMode={mode} canWrite scope="admin">
      <div
        data-appearance-root
        data-theme={theme}
        data-mode={mode}
        style={themeVariables(theme, mode) as CSSProperties}
        className="min-h-dvh bg-bg text-ink"
      >
        <AdminShell
          name={session.data.profile.full_name ?? undefined}
          email={session.data.email}
        >
          {children}
        </AdminShell>
      </div>
    </AppearanceProvider>
  );
}
