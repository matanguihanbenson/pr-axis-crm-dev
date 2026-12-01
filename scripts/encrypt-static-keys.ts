import { createClient } from "@supabase/supabase-js";
import { encryptStaticSettings } from "@/lib/db/encrypt-static-settings";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey || !process.env.CREDENTIALS_ENCRYPTION_KEY) {
  console.error(
    "Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and CREDENTIALS_ENCRYPTION_KEY before running this backfill.",
  );
  process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const results = await encryptStaticSettings(admin);

for (const result of results) console.log(`${result.key}: ${result.outcome}`);
