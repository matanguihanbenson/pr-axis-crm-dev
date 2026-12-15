# Public doors: holes left open

Read of the public doors on 15 Dec 2026. The fixed gaps are in commit `5fd5c39` and the sign-in address fix. This file lists only the holes that were found and not fixed. Do not fix these here. Give each block to the chat named in `Owner`.

## Held mail can send after it was closed

Owner: `held-mail` (mail forwarding and held mail)

- Files: `app/(client)/held-mail/actions.ts:56-109`, `app/(client)/held-mail/actions.ts:155-177`, `lib/db/held-mail.ts:224-246`, `lib/db/held-mail.ts:250`.
- What goes wrong: `retryHeldMailAction` reads a held row and calls `deliverForward`. At the same time, `closeHeldMailAction` can close the row. The send already left before `markHeldMailSent` sees that the row is closed. A message the business closed can still go out.
- Test it needs: Start a retry and a close at the same time with a test mail provider. Assert that the close wins and no mail is sent, or claim the row before sending so only one action can win.

## Held mail body has no burst limit

Owner: `held-mail` (mail forwarding and held mail)

- File: `app/(client)/held-mail/actions.ts:222`.
- What goes wrong: `openHeldMailAction` has a session check and a tenant filter, but no `guardAction` limit. A signed-in member can open held bodies as fast as the server answers. It is not a stranger door because a session is required.
- Test it needs: Call `openHeldMailAction` more than the chosen limit in one minute and assert that the next call is refused.

## A draft quote with a token would read and answer as open

Owner: `quotes`

- File: `lib/db/quote-links.ts:256`, `lib/db/quote-links.ts:292`, `lib/db/quote-links.ts:312`.
- What goes wrong: `getQuoteByToken` selects by token only and does not filter out a draft quote. `tokenView` maps any unanswered, unexpired row to `open`, and `answerQuoteByToken` can write to it. The normal send path only writes a token with status `sent`, so the app does not create this state today. A direct database write or a later bug could.
- Test it needs: Insert a draft quote with a token directly and assert that `getQuoteByToken` returns `unknown` and `answerQuoteByToken` writes nothing. The fix is to limit the read to live statuses.

## Contact import and custom-field actions have no burst limit

Owner: `contacts-fields` (contact import and custom fields)

- Files: `app/(client)/contacts/import/actions.ts:112`, `:154`, `:197`; `app/(client)/settings/fields/actions.ts:57`, `:87`, `:103`.
- What goes wrong: A signed-in member can call import, preview, read-columns, add-field, retire-field and restore-field actions without a `guardAction` limit. These need a session and the tenant filter is applied, so they are not stranger doors. A flood can still spend the server and database.
- Test it needs: Call one action more than the chosen limit in a minute and assert that the next call is refused. Apply the same limit to the sibling actions.

## Booking leave-queue action has no own guard

Owner: `booking` (booking page, manage link and proxy)

- File: `app/booking/[slug]/actions.ts:466-470`.
- What goes wrong: `leaveQueueAction` returns `queueCall` directly with no `guardAction` key, limit or size cap. The new `public-booking` route budget now limits POSTs per address at the edge, so this is a second layer rather than an open public door. A direct action call outside the proxy is not held by an action limit.
- Test it needs: Build a `leaveQueueAction` payload and call it more than the chosen limit with the same address. Assert that the next call is refused and no queue row is changed.

## Proxy manage budget resets with a new token

Owner: `booking` (booking page, manage link and proxy)

- File: `proxy.ts:130`.
- What goes wrong: The proxy budget for `/manage/<token>` is keyed on the first eight characters of the token. A new token gets a new 30-read budget there. The new `public-manage` route budget caps the whole address at 60/min, so rotating a token no longer gives unlimited fresh reads, but the proxy's own counter still resets.
- Test it needs: Request two different manage tokens from one address past the proxy limit and assert that the second token shares the first token's budget.

## Invoices

Owner: `invoices`

No open hole was found in the invoice page at `/i/<token>`. The link is read-only, the token is random, wrong or void links read the same, and the new request budget limits each address.
