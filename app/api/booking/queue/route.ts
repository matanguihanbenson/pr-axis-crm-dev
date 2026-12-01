import { z } from "zod";
import { resolveClientIp } from "@/lib/auth/client-ip";
import { hourInZone } from "@/lib/booking";
import { getPublicBookingTenant } from "@/lib/db/booking";
import { leaveBookingQueue } from "@/lib/db/booking-queue";
import { createRateLimiter } from "@/lib/utils/rate-limit";

const leaveSchema = z.object({
  slug: z.string().trim().min(1).max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start: z.string().datetime(),
  token: z.string().trim().min(16).max(64),
});

const rateLimited = createRateLimiter(20, 60_000);

export async function POST(request: Request): Promise<Response> {
  const address = resolveClientIp(request.headers);
  if (rateLimited(address)) return new Response(null, { status: 429 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 400 });
  }

  const parsed = leaveSchema.safeParse(body);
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
