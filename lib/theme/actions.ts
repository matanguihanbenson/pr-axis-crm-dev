"use server";

import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getAdminSession, getClientSession } from "@/lib/auth/session";
import { setAdminTheme, setTenantTheme } from "@/lib/db/theme";
import { AppError, describeError } from "@/lib/errors";
import { modeIds, themeIds, type ModeId, type ThemeId } from "@/lib/themes";
import { getServerSupabase } from "@/lib/supabase/server";

const appearanceSchema = z.object({
  scope: z.enum(["tenant", "admin"]),
  theme: z.enum(themeIds).optional(),
  mode: z.enum(modeIds).optional(),
});

export type AppearanceOutcome = {
  ok: boolean;
  error: string | null;
  theme?: ThemeId;
  mode?: ModeId;
};

function failure(error: AppError, audience: "admin" | "client"): AppearanceOutcome {
  if (audience === "admin") {
    return { ok: false, error: `The appearance was not saved. ${describeError(error)}` };
  }

  return {
    ok: false,
    error: "The appearance was not saved. Try again. If it keeps happening, contact pr-axis.",
  };
}

/**
 * One save path for both apps. The scope chooses which session is trusted, so
 * neither app can name another tenant or another admin.
 */
export async function setAppearanceAction(raw: unknown): Promise<AppearanceOutcome> {
  const parsed = appearanceSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "The appearance was not saved. Reload the page and choose the theme again.",
    };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return failure(
      new AppError("CRM_CONFIG_MISSING"),
      parsed.data.scope === "admin" ? "admin" : "client",
    );
  }

  if (parsed.data.scope === "admin") {
    const session = await getAdminSession();
    if (!session.ok) return failure(session.error, "admin");

    const result = await setAdminTheme(
      supabase,
      { id: session.data.userId, role: session.data.profile.role },
      parsed.data,
    );
    if (!result.ok) return failure(result.error, "admin");

    return { ok: true, error: null, theme: result.data.theme, mode: result.data.mode };
  }

  const session = await getClientSession();
  if (!session.ok) return failure(session.error, "client");

  if (!can(session.data.role, "settings.write")) {
    return {
      ok: false,
      error: "The appearance was not saved. Only the account admin can change the appearance.",
    };
  }

  const result = await setTenantTheme(supabase, session.data.tenant.id, parsed.data);
  if (!result.ok) return failure(result.error, "client");

  return { ok: true, error: null, theme: result.data.theme, mode: result.data.mode };
}
