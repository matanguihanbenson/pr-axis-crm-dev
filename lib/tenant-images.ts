import type { SupabaseClient } from "@supabase/supabase-js";

/** Public tenant images, such as company logos and email pictures, stay at 2 MB or less. */
export const TENANT_IMAGE_MAX_BYTES = 2 * 1024 * 1024;

/** Pull the tenant-owned object path back out of a public Supabase storage URL. */
export function tenantImagePathFromUrl(
  url: string | null,
  bucket: string,
  tenantId: string,
): string | null {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${bucket}/`;
  const index = url.indexOf(marker);
  if (index < 0) return null;
  const path = decodeURIComponent(url.slice(index + marker.length).split("?")[0] ?? "");
  if (!path || !path.startsWith(`${tenantId}/`) || path.includes("..")) return null;
  return path;
}

/** Upload one public image with the service role and return its public address. */
export async function uploadTenantPublicImage(
  admin: SupabaseClient,
  input: {
    bucket: string;
    path: string;
    file: File;
    upsert?: boolean;
  },
): Promise<string | null> {
  const uploaded = await admin.storage.from(input.bucket).upload(input.path, input.file, {
    contentType: input.file.type,
    upsert: input.upsert ?? false,
  });
  if (uploaded.error) return null;
  return admin.storage.from(input.bucket).getPublicUrl(input.path).data.publicUrl;
}
