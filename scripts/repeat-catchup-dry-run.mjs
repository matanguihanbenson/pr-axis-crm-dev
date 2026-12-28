/**
 * Dry run for the monthly expense repeat job. It prints, per business, what
 * `generate_due_expense_repeats` would create right now, and creates nothing.
 *
 * Run: bun --env-file=.env.local scripts/repeat-catchup-dry-run.mjs
 * It reads DATABASE_URL, so the same command on a production env shows the
 * production numbers before anyone runs the job.
 */
import { readFileSync } from "node:fs";
import { SQL } from "bun";

const line = readFileSync(".env.local", "utf8")
  .split(/\r?\n/)
  .find((entry) => entry.startsWith("DATABASE_URL="));
const url = (process.env.DATABASE_URL ?? line?.slice("DATABASE_URL=".length) ?? "")
  .trim()
  .replace(/^(['"])(.*)\1$/, "$2");
if (!url.includes("@")) throw new Error("DATABASE_URL is not set");

const sql = new SQL(url, { max: 1 });
const rows = await sql`
  with periods as (
    select
      e.id,
      e.tenant_id,
      public.expense_repeat_period(e.spent_on, g.i) as period
    from public.expenses e
    cross join generate_series(1, 240) as g(i)
    where e.repeat_monthly
      and e.repeat_source_id is null
  )
  select
    t.slug,
    t.business_name,
    count(*) filter (where p.period <= current_date and r.id is null)::int as would_create,
    count(*) filter (where p.period <= current_date)::int as due_periods
  from periods p
  join public.tenants t on t.id = p.tenant_id
  left join public.expense_repeat_runs r
    on r.expense_id = p.id and r.period_date = p.period
  group by t.slug, t.business_name
  order by would_create desc, t.slug
`;
if (rows.length === 0) {
  console.log("No monthly expense bill exists, so the job would create nothing.");
} else {
  for (const row of rows) {
    console.log(
      `${row.business_name} (${row.slug}): would create ${row.would_create} of ${row.due_periods} due period(s)`,
    );
  }
}
await sql.end();
