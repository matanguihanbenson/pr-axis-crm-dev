# Test account

Status: created in Supabase project `wrcclddbdwferrzwfdeb`, but sign-in is blocked until the browser key is corrected. The current `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local` returns `401 Invalid API key`. After benny sets the correct publishable key in `.env.local` and Vercel, sign in with these details.

- Email: `signup.proof.20261225@pr-axis.dev`
- Password: `SignupProof-2026!`
- Business name: `signup proof 20261225`
- Business slug: `signup-proof-20261225`
- Plan: Growth (`crm_system`)
- Sign in at: `https://dev-app.pr-axisdev.com/login`
- Local sign-in address: `http://localhost:3000/login`

Record state: the auth user, profile, owner row (`tenant_members.client_admin`) and `tenant.created` audit row exist. The business is in `onboarding` status. Email verification and the first setup steps were not reached because sign-up stopped when the session failed with `Invalid API key`.
