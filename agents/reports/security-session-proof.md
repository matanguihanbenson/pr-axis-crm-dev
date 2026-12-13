# Session and retry proof, bb87c8b

Read of `bb87c8b`, then a hostile pass. Written 13 Dec 2026. Tests are new files
under `tests/` and run with `node --test` directly. No npm script was added.

## The four claims and the verdict

| Claim from `bb87c8b` | Verdict | Proof |
| --- | --- | --- |
| A revoked session stops on the next request | Holds for a page, was missing for a server action and a route handler | `tests/session-revoke-coverage.test.mjs`, `tests/session-claims.test.mjs`, and the existing database test |
| The cookie lasts 12 hours | Holds | `tests/session-claims.test.mjs` |
| A sign-in lock counts the email and the address together | Held only for the email's case, not for the address's form | `tests/address-key.test.mjs` |
| Every public route has one guard | Held per exported method only; a POST to a GET route skipped it | `tests/guarded-method.test.mjs` |
| A retry cannot send twice | Held for the n8n write-back, not for the trigger | `tests/trigger-run-id.test.mjs` |

## How each test was made to fail on purpose

1. `tests/session-claims.test.mjs`: changed `SESSION_MAX_AGE_SECONDS` from
   `12 * 60 * 60` to `400 * 24 * 60 * 60` in `lib/auth/session-claims.ts`. The
   cookie test failed on the max age. Restored.
2. `tests/session-revoke-coverage.test.mjs`: deleted the first
   `if (await sessionIsRevoked(supabase)) redirect("/login");` line from
   `lib/auth/session.ts`. The loader test failed on the missing check. Restored.
3. `tests/address-key.test.mjs`: made the IPv4-mapped branch unreachable
   (`if (false && mapped?.[1])`). The "one IPv4 key" test failed because
   `::ffff:203.0.113.5` kept its own key. Restored.
4. `tests/guarded-method.test.mjs`: changed `requestNeedsDeclaredSize` to return
   `false` for a method the route does not export, the old behaviour. The page
   route test failed because the POST body was not checked. Restored.
5. `tests/trigger-run-id.test.mjs`: added `Math.random()` to the run key. The
   determinism test failed. Restored.

After each restore the file was run again: 17 of 17 pass.

## The attacks, one line each

| Attack | What happened | What I changed |
| --- | --- | --- |
| A revoked session reaches a server action or an API route, not only a page | The proxy refused it, but `getClientSession` and `getAdminSession` read only the JWT with `getUser()`, so a request that reaches them without the proxy (a new route, a changed matcher, a direct action call) still passed | `lib/auth/session.ts` now asks the database on every session load: `sessionIsRevoked` reads the `session_id` claim and calls `session_is_active`. A revoked session redirects to `/login` before any profile or tenant read |
| A cookie outlives a revoke because the page trusts it | The page had no reason to look at the cookie, so a 12-hour cookie would keep a revoked member reading until its JWT expired | The same server-side check is the answer. The proxy still deletes every `sb-` cookie on refusal, and `tests/session-revoke-coverage.test.mjs` asserts both |
| The lock lets the attacker alternate the email's case or the address's form to double the attempts | The email was already lowercased. The address was not: `203.0.113.5`, `203.0.113.005`, `203.0.113.5:443`, `::ffff:203.0.113.5`, `2001:DB8::1` and `2001:0db8::0:0:0:0:0:1` were six keys, so five failures in each form doubled and tripled the pair count. The route budget had the same hole | New `lib/http/address.ts` collapses every form to one canonical key. `resolveClientIp`, `resolveTrustedAddress` and the sign-in `normalize` all use it, so the lock and the route budget share one key |
| A guarded route is reached by a method the guard does not cover, such as a POST to a page route | `guardedRouteFor(pathname, method)` returned null when the method was not listed, so a POST to `/client-preview/<slug>`, or any non-POST method to a GET route, skipped the size cap and the budget | The table moved to `lib/http/guarded-routes.ts`. A path now matches whatever the method is, and `requestNeedsDeclaredSize` makes any method outside GET, HEAD and OPTIONS declare a size. The budget is spent on every method. The pure `checkDeclaredSize` is tested, and `route-guard.ts` uses it |
| A retry sends the same message twice when the first answer is slow | The trigger minted a fresh random run id on every call. A 5-second n8n timeout then a retry opened a second run and POSTed a second send. The write-back was safe; the trigger was not | New `lib/n8n/run-id.ts` derives a UUID v5 from tenant, module, event, subject and a 10-minute bucket. `dispatch` passes it to `postTrigger`. A duplicate `run_id` is read back: open or done returns delivered without a POST, and only a `failed` run is reopened, once, by the retry that wins the status update |

## Fixes, file by file

- `lib/auth/session-claims.ts`: pure cookie life, flags and session claim.
- `lib/auth/session-security.ts`: re-exports the claims and takes an injected
  client, so the check is provable without a live database.
- `lib/auth/session.ts`: `sessionIsRevoked` on the client loader, the business
  choice and the admin loader.
- `lib/http/address.ts`, `client-address.ts`, `lib/auth/client-ip.ts`,
  `lib/auth/login-attempts.ts`: one canonical address key for the lock and the
  route budget.
- `lib/http/guarded-routes.ts`, `lib/http/route-guard.ts`: a guarded path is
  guarded for every method.
- `lib/n8n/run-id.ts`, `lib/n8n/client.ts`, `lib/n8n/triggers.ts`: one run per
  business event, so a slow first answer cannot send twice.
- `tests/session-claims.test.mjs`, `tests/session-revoke-coverage.test.mjs`,
  `tests/address-key.test.mjs`, `tests/guarded-method.test.mjs`,
  `tests/trigger-run-id.test.mjs`: one test per claim, plus the source checks
  that the wiring cannot quietly drop the fix.

## Checks

- `node --test` on the five new files: 17 of 17 pass.
- `npm run typecheck`: exit 0.
- `npm run test:rls`: `RESULT PASS`.
- `npm run check:prohibited`: exit 0, 50 copy files, 0 findings.

## Risk not closed in this hour

- A trigger still cannot prove that n8n sent nothing when the first POST reached
  n8n and only the answer was slow. The retry now reuses the same `runId`, so
  n8n can drop the duplicate if its workflow keys on `runId`; the app cannot
  enforce that from here. A short note in the n8n workflow contract is the
  follow-up.
- `isSessionActive` fails open on a store error on purpose, so a database fault
  does not sign every member out. An attacker who can make that one RPC fail
  keeps a revoked session alive until the fault clears.
- Rows already in `login_attempts` keep the address form they were written with.
  They age out of the 15-minute window, and every new row is canonical.
