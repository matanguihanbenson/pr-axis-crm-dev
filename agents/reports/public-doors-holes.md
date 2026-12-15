# Public doors: holes left open

Read of the public doors on 15 Dec 2026. No hole from that read is open now. This file records the closed items so a closed hole is not left in the list.

## Closed

- Held mail can send after it was closed: closed in `f17f548`. A retry claims the row as sending before the provider call, so a close during a send refuses.
- Held mail body has no burst limit: closed in `f17f548`. `openHeldMailAction` has a 20/minute per-member guard.
- A draft quote with a token read and answered as open: closed in `723606a`. Quote link reads and answers live statuses only.
- Contact import and custom-field actions have no burst limit: closed by the import and field action guards in this change. `readColumnsAction`, `previewImportAction` and `importPeopleAction` share 20 presses a minute per member in scope `contacts-import`. `addFieldAction`, `retireFieldAction` and `restoreFieldAction` share 20 presses a minute per member in scope `settings-fields`. An over-limit press returns "Too many requests. Try again in a minute." and writes nothing.
- Booking leave-queue action has no own guard: closed in `e2ba4f7`. `leaveQueueAction` has a 10/minute per-address-and-slug guard, a 2 KiB cap, and a readable refusal.
- Proxy manage budget resets with a new token: closed in `e2ba4f7`. The manage branch uses the address-wide `public-manage` route budget, 60 reads a minute across all tokens.

## Invoices

No open hole was found in the invoice page at `/i/<token>`. The link is read-only, the token is random, wrong or void links read the same, and the request budget limits each address.
