import { z } from "zod";
import { hourInZone } from "@/lib/booking";
import { getPublicBookingTenant } from "@/lib/db/booking";
import { leaveBookingQueue } from "@/lib/db/booking-queue";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";

const leaveSchema = z.object({
  slug: z.string().trim().min(1).max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start: z.string().datetime(),
  token: z.string().trim().min(16).max(64),
});

const refusalLog = refusalHealthLogger({ module: "booking", route: "/api/booking/queue" });

export async function POST(request: Request): Promise<Response> {
  const guarded = await guardRequest(request, {
    maxBytes: 4 * 1024,
    timeoutMs: 10_000,
    onRefuse: refusalLog,
  });
  if (!guarded.ok) {
    return new Response(
      JSON.stringify({ ok: false, code: guarded.refusal.code, message: guarded.refusal.message }),
      { status: guarded.refusal.status, headers: { "content-type": "application/json" } },
    );
  }

  const parsed = leaveSchema.safeParse(guarded.json);
  if (!parsed.success) return new Response(null, { status: 400 });

  const tenant = await getPublicBookingTenant(parsed.data.slug);
  if (!tenant.ok || !tenant.data) return new Response(null, { status: 404 });

  await leaveBookingQueue(
    tenant.data.id,
    parsed.data.date,
    hourInZone(new Date(parsed.data.start), tenant.data.timezone || "UTC"),
    parsed.data.token,
  );

  return new Response(null, { status: 204 });
}
