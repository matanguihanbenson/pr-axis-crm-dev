"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getCompanyLogo, setCompanyLogo } from "@/lib/db/companies";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

const LOGO_TYPES = ["image/png", "image/jpeg"];
const LOGO_LIMIT = 2 * 1024 * 1024;
const LOGO_BUCKET = "tenant-logos";
const NOT_SAVED = "The logo did not save. Nothing changed. Try again.";

export type CompanyLogoResult = {
  error: string | null;
  value?: string | null;
  logoUrl?: string | null;
};

function storagePathFromUrl(url: string | null, tenantId: string): string | null {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${LOGO_BUCKET}/`;
  const index = url.indexOf(marker);
  if (index < 0) return null;
  const path = decodeURIComponent(url.slice(index + marker.length).split("?")[0] ?? "");
  if (!path || !path.startsWith(`${tenantId}/`) || path.includes("..")) return null;
  return path;
}

function refreshCompany(companyId: string) {
  revalidatePath("/companies");
  revalidatePath(`/companies/${companyId}`);
  revalidatePath("/pipeline");
}

export async function uploadCompanyLogoAction(
  companyId: string,
  formData: FormData,
): Promise<CompanyLogoResult> {
  const session = await getClientSession();
  if (!session.ok) return { error: "Your session ended. Sign in and try again." };
  if (!can(session.data.role, "contacts.write")) {
    return { error: "You do not have permission to change this company." };
  }
  if (!z.uuid().safeParse(companyId).success) return { error: NOT_SAVED };

  const supabase = await getServerSupabase();
  const admin = getAdminSupabase();
  if (!supabase || !admin) return { error: "The app is not configured. Contact pr-axis." };

  const tenantId = session.data.tenant.id;
  const existing = await getCompanyLogo(supabase, tenantId, companyId);
  if (!existing.ok || !existing.data) return { error: NOT_SAVED };

  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Choose a PNG or JPG image." };
  }
  if (!LOGO_TYPES.includes(file.type)) {
    return { error: "Choose a PNG or JPG image." };
  }
  if (file.size > LOGO_LIMIT) {
    return { error: "Choose an image of 2 MB or less." };
  }

  const extension = file.type === "image/png" ? "png" : "jpg";
  const path = `${tenantId}/companies/${companyId}/${crypto.randomUUID()}.${extension}`;
  const uploaded = await admin.storage
    .from(LOGO_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (uploaded.error) return { error: NOT_SAVED };

  const publicUrl = admin.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl;
  const saved = await setCompanyLogo(supabase, tenantId, companyId, publicUrl);
  if (!saved.ok) {
    await admin.storage.from(LOGO_BUCKET).remove([path]);
    return { error: NOT_SAVED };
  }

  const oldPath = storagePathFromUrl(existing.data.logo_url, tenantId);
  if (oldPath && oldPath !== path) {
    await admin.storage.from(LOGO_BUCKET).remove([oldPath]);
  }
  refreshCompany(companyId);
  return { error: null, value: publicUrl, logoUrl: publicUrl };
}

export async function removeCompanyLogoAction(companyId: string): Promise<CompanyLogoResult> {
  const session = await getClientSession();
  if (!session.ok) return { error: "Your session ended. Sign in and try again." };
  if (!can(session.data.role, "contacts.write")) {
    return { error: "You do not have permission to change this company." };
  }
  if (!z.uuid().safeParse(companyId).success) return { error: NOT_SAVED };

  const supabase = await getServerSupabase();
  const admin = getAdminSupabase();
  if (!supabase || !admin) return { error: "The app is not configured. Contact pr-axis." };

  const tenantId = session.data.tenant.id;
  const existing = await getCompanyLogo(supabase, tenantId, companyId);
  if (!existing.ok || !existing.data) return { error: NOT_SAVED };

  const saved = await setCompanyLogo(supabase, tenantId, companyId, null);
  if (!saved.ok) return { error: NOT_SAVED };

  const oldPath = storagePathFromUrl(existing.data.logo_url, tenantId);
  if (oldPath) {
    await admin.storage.from(LOGO_BUCKET).remove([oldPath]);
  }
  refreshCompany(companyId);
  return { error: null, value: null, logoUrl: null };
}
