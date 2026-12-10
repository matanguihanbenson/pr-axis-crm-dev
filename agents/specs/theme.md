# Theme, four families in light and dark

Phase: theme. Agent: `ui`. State today: done in code, migration
`20261127000003_theme.sql` not run yet.

## Goal

Each tenant can pick one of the four families in light or dark, the choice survives a reload
and a business switch, and it reaches the client shell, the admin client detail and the public
booking page.

## Steps

1. Run `20261127000003_theme.sql` on dev and confirm `tenants.theme` and `tenants.mode`.
2. Confirm `themeVariables()` sets every alias the app and Astryx read, so no surface falls
   back to the neutral palette.
3. Look at each family in both modes on a dev tenant: shell, a card, a table, a modal, a toast,
   a select menu and the booking page.
4. Measure the contrast pairs per family in both modes and record them.
5. Confirm the business switch reseeds the appearance provider (D-042).

## Files it touches

`lib/themes.ts`, `app/globals.css`, `supabase/migrations/20261127000003_theme.sql`,
`components/shared/AppearanceProvider.tsx`, `components/client/BusinessSwitcher.tsx`.

## Checks

- `npm run typecheck`
- `npm run build`
- The eight family and mode combinations looked at on dev, with contrast numbers.
- No flash of the default palette on first paint.

## Out of scope

- A fifth family, a custom brand colour engine, or a per-page theme.
- A theme change that alters layout.

## Open question, pending riv

README blocker 11 says the booking page does not exist, so the theme gate on it could not run.
The route is present now. Confirm the gate can run there.
