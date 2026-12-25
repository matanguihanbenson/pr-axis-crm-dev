# Test account

Status: the browser key in `.env.local` works now, so sign-in works locally and on the dev app.

## Sign-up test account

- Email: `signup.proof.20261225@pr-axis.dev`
- Password: `SignupProof-2026!`
- Business name: `signup proof 20261225`
- Business slug: `signup-proof-20261225`
- Plan: Growth (`crm_system`)
- Sign in at: `https://dev-app.pr-axisdev.com/login`
- Local sign-in address: `http://localhost:3000/login`

The auth user, profile, owner row (`tenant_members.client_admin`) and `tenant.created` audit row exist. The business is in `onboarding` status.

## Quote send test account

- Email: `quote.reason.20261225q@pr-axis.dev`
- Password: `QuoteReason-2026!`
- Business name: `Quote Reason 20261225q`
- Business slug: `quote-reason-20261225q`
- Plan: Starter
- Quote: `Q-001`, `Fix the kitchen sink`, 150.00, with one line of work
- Contact on the quote: `Ana Screen`, `ana.screen@example.com` (a test address that receives nothing)

Sign in with this account, open **Quotes**, then `Q-001`, and press **Send to customer**. The screen now names the mail cause in plain words. This business sends with the real mail provider, so keep the contact address at `example.com`.
