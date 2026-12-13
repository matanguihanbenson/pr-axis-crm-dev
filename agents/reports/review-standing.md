# Standing review notes

Read this file first. It records what this review chat checks on every run.
Last update: 2026-12-11.

## Help coverage

A change can be wrong in a second way: the code works, and the help page is now
false. Every review report gets a section titled "Help coverage" at the end,
after the code findings. Keep it separate. A help gap is at least medium.

Check these on every review:

1. Renamed names. If a diff renames a button, a tab, a column, a step or a
   setting, search the help text for the old name. A hit that was not updated
   is a finding.
2. New surface. A new page, a new module, a field a client must fill or a
   notice a client sees needs an article, or a line in an existing one. A new
   feature with no help is a finding.
3. Removed surface. If a screen, a button or a flow is removed, its article
   must be removed or rewritten in the same batch. A stale article is a finding.
4. Money and limits. A change to a price, a plan limit or a billing rule must
   match the help text exactly. A difference is a finding.

Each help finding gives: severity, the article slug (or the file and line), what
is wrong, and the fix in one sentence.

## Where the help text lives

- Table `guides` (slug, title, category, excerpt, body, status, order), from
  `supabase/migrations/20261128000200_help_centre.sql`.
- No article text is in the repo. The rows exist only in the database.
- Client pages: `/support/guides` (list and search), `/support/guides/[slug]`
  (article). Code in `app/(client)/support/guides/`, `lib/db/guides.ts` and
  `lib/guides.ts`.
- `searchGuides` matches title, excerpt and body, case-insensitive.

## How to read the help text (read only)

Write a small script in the repo root, run it with node, delete it after:
read `.env.local`, call `createClient(NEXT_PUBLIC_SUPABASE_URL,
SUPABASE_SERVICE_ROLE_KEY)`, then select `slug,title,category,status,body` from
`guides`. Never write to that table.

## State on 2026-12-11

- `npm run check:help` does not exist in `package.json`. Say so once, then stop
  mentioning it.
- The dev database has 0 rows in `guides`. The owner's articles are not applied
  here, or they exist only in production. Until rows exist, name every new
  surface as needing an article. Do not claim coverage.

## Checks on every review

`npm run typecheck`, `npm run build`, `npm run test:rls`,
`npm run check:decisions`, the lead test scripts, and `npm run check:help` when
it exists.
