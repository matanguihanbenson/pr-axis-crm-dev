import { z } from "zod";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { downloadCustomerInvoiceFile } from "@/lib/db/customer-invoice-files";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

function notFound(): Response {
  return new Response("Not found", {
    status: 404,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function contentDisposition(name: string): string {
  const fallback = name
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_")
    .slice(0, 180);
  const encoded = encodeURIComponent(name)
    .replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${fallback || "file"}"; filename*=UTF-8''${encoded}`;
}

/**
 * Private invoice file download. The address is not a key: the signed-in
 * business must own the row, and a file id from another business reads as 404.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ fileId: string }> },
): Promise<Response> {
  const session = await getClientSession();
  if (!session.ok || !isClientRole(session.data.role)) return notFound();

  const { fileId } = await params;
  if (!z.uuid().safeParse(fileId).success) return notFound();

  const supabase = await getServerSupabase();
  const admin = getAdminSupabase();
  if (!supabase || !admin) return notFound();

  const result = await downloadCustomerInvoiceFile(
    supabase,
    admin,
    session.data.tenant.id,
    fileId,
  );
  if (!result.ok || !result.data) return notFound();

  const { file, bytes } = result.data;
  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": contentDisposition(file.name),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
