import { createClient } from "@supabase/supabase-js";
import { backfillBookingLinks } from "@/lib/db/booking-link-backfill";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const origin = process.env.NEXT_PUBLIC_APP_URL;

if (!url || !serviceKey || !origin) {
  console.error(
    "Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_APP_URL before running this backfill.",
  );
  process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const result = await backfillBookingLinks(admin, origin);

console.log(
  `${result.updated} booking link(s) filled, ${result.skipped} tenant(s) already had one.`,
);
