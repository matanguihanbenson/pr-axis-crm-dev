import { readFileSync } from "node:fs";
import { connectDatabase, databaseUrlFromEnv } from "../tests/support/database.mjs";

const db = connectDatabase(databaseUrlFromEnv());
await db.unsafe(
  readFileSync("supabase/migrations/20261201000200_booking_queue_review.sql", "utf8"),
);
await db.close();
console.log("applied");
