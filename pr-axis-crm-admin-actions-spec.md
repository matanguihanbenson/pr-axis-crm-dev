# pr-axis CRM Admin actions spec (coding-agent build spec)

DRAFT for riv's approval, NOT sent anywhere.

Repo: the pr-axis CRM platform repo (the same repo as the platform spec). This spec adds ONE new card to the Client Details page, the Admin actions card (§4.12), and extends the Danger zone (§4.9). It does not rebuild the details page, it does not change any existing section, and it does not change any existing data. It adds the actions an admin (pr-axis) needs to fix a client's account, data, automations, integrations, billing, and onboarding, so that when a client calls with a problem, the fix is on the page instead of in a database.

Stack: same as the platform spec §3.6 (Next.js 16.4.5, React 19.3.1, TypeScript, Tailwind CSS 4.3.5, Supabase, Vercel). Node.js 24.22.3 or 26.13.1, the newest patched LTS Vercel supports at build time, never Node 20 or 25.

Companion specs: the platform spec (pr-axis-crm-platform-spec.md, the full build spec, §5 has auth and roles, §8 has the admin app, §11 has the error taxonomy), the Clients page spec (pr-axis-crm-clients-page-spec.md), the Clients, Add Client, and Onboarding admin spec (pr-axis-crm-clients-onboarding-spec.md, the details page this spec extends, its §4.11 is the Account card and its §4.9 is the Danger zone), the onboarding subdomain spec (pr-axis-crm-onboarding-subdomain-spec.md), the admin sidebar refactor spec (pr-axis-crm-admin-sidebar-refactor-spec.md, its §6 is the Workflows page and its §7 is the Reports page, which has the invoices table), the theme spec (pr-axis-crm-theme-spec.md), the toast notification spec (pr-axis-crm-toast-notification-spec.md, every action in this spec shows a toast), rules.md (the full rule set), AGENTS.md (the short version, repo root). Read all of them before writing code. This spec is the authority for the admin actions. If it disagrees with the platform spec or the clients and onboarding spec on an admin action, this spec wins and the other spec must be corrected to match.

Research: the action list in this spec is drawn from the top 25 B2B SaaS support requests (Typewise, 2025, login and password reset failures are the number one ticket, about 40 percent of all help desk calls are passwords and resets per Gartner, 2FA lockout is number two, role and permission changes, invoice copies, payment method updates, API key rotation, webhook failures and retries, CSV import errors, data export and deletion requests, integration setup, email deliverability) and from multi-tenant admin panel patterns (impersonation with a reason, a banner, and auto-expiry, ban and unban a user, change member roles, view and revoke invitations, audit activity, change subscription plan). Only the requests that apply to this platform are included. SSO, sandbox access, and custom domains are not in v1 and are not in this spec.

## 0. How to read this spec (rules for the coding agent, read first)

This spec is the authority for the admin actions. If it disagrees with AGENTS.md, rules.md, the platform spec, or the clients and onboarding spec on an admin action, this spec wins and those files must be corrected to match.

Read AGENTS.md and rules.md in full before writing code in every build phase (§9). They contain the rules that apply to every file in this repo: version pinning, DRY, comments, security, structure, copy.

Do not invent a table, field, component, route, or endpoint that is not in this spec or the platform spec. If one is missing, flag it, do not create it.

No em-dashes in any user-facing copy. Use commas or periods. American English throughout.

Never invent copy. Every label, heading, button, dialog, and message comes from this spec, the platform spec, or a source riv approved. If copy is missing, flag it, do not write your own.

Every feature covers the full lifecycle and has loading, empty, and error states where it applies.

Use Astryx components for all standard UI. Inventory them via the CLI first and use only confirmed components and props. Pin the version. Record it in the README.

DRY (rules.md §3): before writing a new function, component, or route, search the codebase for one that already does it. If it exists, reuse it. If two methods do the same thing, delete one and update all callers. When you fix a bug, search for the same logic elsewhere and eliminate the duplicate first, then fix it once. There is ONE implementation per admin action. No page builds its own password reset, its own export, or its own invite revoke.

Comments (rules.md §1 and §2): a comment explains WHY, not WHAT. Never restate the code. No file-header summaries, no commented-out code, no TODO without an owner and a condition. A comment must be updated or deleted in the same change as the code it describes. Find the root cause first. A timing workaround (setTimeout(..., 0), a forced re-render, an artificial delay) is allowed only when the cause is in a third-party library or a browser quirk, and its comment must state the root cause, why this workaround was chosen, what the proper fix would be, and when to revisit it. Never copy a workaround to another component.

Commit and push each batch as `agents/rules/commits.md` says: no attribution footer, and the author `mark.up1109@gmail.com`. Deploying stays with riv; he deploys `main` by hand. Do not touch the private app repo, the company site repo, DNS, Cloudflare, Name.com, or any Vercel setting outside this platform's own project. Do not touch the onboarding repo.

Report progress at the end of each build phase (§9): what was built, what was tested, what failed. Report QA as pass/fail per gate (§10). If any gate fails, say which one and why, and do not claim the work is done.

## 1. What this is

A new card on the Client Details page, the Admin actions card (§4.12), plus an extension to the Danger zone (§4.9). The card holds every action an admin needs to fix a client's account, data, automations, integrations, billing, and onboarding, grouped by the situation that causes it. When a client calls and says "I can't log in", "my automations are sending the wrong thing", "I have duplicate contacts", "I need my data", or "my payment failed", the fix is a button on this page, not a database query and not a support ticket that waits for a developer.

The actions are the ones clients actually ask support for, drawn from the top 25 B2B SaaS support requests and from multi-tenant admin panel patterns. Login and password problems are the number one support ticket in B2B SaaS, about 40 percent of all help desk calls, so the Access group is first. 2FA lockout is number two. Role and permission changes, invoice copies, payment method updates, credential rotation, webhook and workflow retries, CSV import errors, data export and deletion requests, and integration setup are all in the top 25, and all have an action here.

Every action in this spec is admin-only (praxis_admin), server-side, audit logged, and shows a toast (per the toast notification spec). A destructive action asks for confirmation first, and the most destructive ones ask the admin to type the business name. No action in this spec shows a secret value, a password, a credential, or a token. Labels only, never values.

This spec does NOT build a support ticket system. A ticket system (where a client submits a ticket and the admin tracks it) is a whole feature, for a later version. In v1, the support trail is the Admin notes card (§4.8), the "Message the client" action (§4.12.5), and the audit log (§4.12.6). That is enough to track an issue from the first call to the fix.

## 2. Decisions locked (riv, 28 Nov 2026)

The Admin actions card is a NEW card on the Client Details page, §4.12, after the Account card (§4.11) and before the Danger zone (§4.9 moves after it, so the order on the page is: Overview, Onboarding, Review, Modules, Services, Credentials, Health, Recent activity, Admin notes, Account, Admin actions, Danger zone). The card is a full card, not a modal, not a drawer. The actions are grouped inside it by Access, Users, Automations, Data, Integrations, Billing, and Support. Each group has a heading and its actions as buttons. The card has an info popover (per the platform spec §10) explaining it in plain language.

Every action is admin-only. A client never sees this card, never sees these buttons, and never sees the result of one, except where the action itself sends them something (a reset link, a message, an invoice copy). The server checks is_praxis_admin() on every action, not just the page.

Every action writes one row to the audit log, with the actor (the admin), the action, the tenant, the target (which user, which contact, which invoice), and the timestamp. The audit log is the record of what the admin did, for security and for the client if they ever ask.

Every action shows a toast on success and on failure, per the toast notification spec. The toast copy for each action is in §4. If an action is not in §4, the rule is: title is what happened, message is the detail, type is success on success and error on failure.

A destructive action asks for confirmation first. The confirmation dialog states exactly what will happen, in plain language, and the admin confirms by clicking the confirm button. The most destructive actions (reset all client data, delete a customer's data, remove a user, offboard) also ask the admin to type the business name or the contact's name to confirm. There is no undo for a destructive action except where §4 says there is one (the toast Undo for a deleted note or contact, per the toast spec).

No action in this spec shows a secret value. A password reset sends a link, it never shows or sets a password. A credential replace takes a new value, it never shows the old one. A session view shows the browser and operating system, the IP address, and the last active time, never a device name, never a location, never a token. An integration reset clears a token, it never shows it.

The "Open tenant account" action is strengthened in this spec (see §4.1.7): the admin gives a reason, the tenant app shows a banner while the admin is inside it, the session auto-expires after 60 minutes, and the impersonation is audit logged with the reason.

"Unlock account" is NOT on the card, removed 28 Nov 2026. The platform has no lockout mechanism (no failed-login counter, no lock column), and Supabase Auth only rate-limits failed sign-ins automatically and temporarily, so there is no locked state for an admin to unlock. If a real lockout is ever wanted (lock an account after N failed attempts, with an admin unlock), that is a separate feature with its own spec, and the unlock action is added then. Do not build an unlock button that does nothing, and do not build a lockout mechanism as part of this spec.

"Force sign out everywhere" revokes all refresh tokens for that user through the service-role function revoke_all_user_sessions (the service-role door to auth.sessions, created in the Phase 0 migration). The SDK's supabase.auth.admin.signOut takes that user's access token, not their id, so the function performs the same revoke. The user is signed out on every device on their next token refresh, within an hour. It is a real sign-out, not a suspend. Suspending (banning) blocks a user from logging in at all, which is a different action (the Suspend action in the Users group), and must never be used as a substitute for signing out.

"View active sessions" reads the auth.sessions table through service-role SQL functions (list_user_sessions and revoke_user_session, created in the Phase 0 migration). Each session shows the browser and operating system (parsed from the user agent), the IP address, and the last active time. There is no friendly device name and no location, because auth.sessions does not store them. Revoking deletes that session's row from auth.sessions.

The billing actions in this spec (view invoices, send an invoice copy, send the billing portal link, mark an invoice as paid, change plan) use the invoices table from the sidebar refactor spec §7. The fee model is still open (platform spec §19), so no action in this spec charges a client, creates an invoice for a real tenant, retries a failed payment, issues a refund, or applies a discount. Those are later, once the fee model is decided. The "Mark an invoice as paid" action only marks an existing invoice as paid, it never creates one.

The CSV import (§4.4.1) is capped at 500 rows per import in v1. The import is validated before it writes anything, and the admin sees a preview and a report (how many imported, how many skipped, and why) before and after the import.

## 3. Where it lives

The Admin actions card, §4.12, on the Client Details page (/admin/clients/[tenantId]). A full card, after the Account card (§4.11) and before the Danger zone (§4.9). The card has a heading "Admin actions", an info popover with the copy in §4.12, and seven groups inside it: Access, Users, Automations, Data, Integrations, Billing, Support. Each group has a heading and its actions as buttons, in the order listed in §4. A button that opens a dialog says so in its label where it is not obvious. A button that is not available for this tenant (for example, "Send the billing portal link" when Stripe is not connected, or "Turn off 2FA" when the user does not have 2FA on) is shown disabled, with a note explaining why.

The Danger zone, §4.9, extended. The existing Offboard action stays. The "Reset all client data" action (§4.4.5) is added here, not in the Admin actions card, because it is destructive and belongs with the other destructive action. The Danger zone keeps its red styling and its confirm dialogs.

The tenant's full audit log, §4.12.6. A view, reached from the Admin actions card ("View full audit log"), showing every audit_log row for the tenant. It is a full page (/admin/clients/[tenantId]/audit-log), not a modal, with filters (action, date range) and pagination (20 per page). The Recent activity card (§4.7) stays as the short summary on the details page.

No new top-level page, no new sidebar link. The Admin actions card lives on the details page only. The audit log view is reached from the card. The CSV import flow (§4.4.1) and the merge flow (§4.4.2) are dialogs on the details page, not separate pages.

## 4. The actions

Each action below states: what it does, the flow (the steps the admin takes), the confirm dialog (if any), the server function (in lib/db/ or lib/auth/, per the platform spec §3.5), the toast copy, and the audit log entry. The server functions use the Supabase Admin API with the service role key, server-side only, never the anon key, never in the browser. The admin never enters a password, a credential value is never shown, and a card number is never entered or shown.

### 4.1 Access and login (the "I can't get in" fixes)

#### 4.1.1 Reset password (send a reset link)

What it does: sends a password reset link to the client_admin's email, so they can set a new password themselves. The admin never sees or sets the password.

Flow: the admin picks the user (the client_admin, or a client_user, from a dropdown of the tenant's users), clicks "Reset password". A confirm dialog says: "Send a password reset link to [email]? They will set their own new password. The link expires in 1 hour." The admin confirms. The server calls the Supabase Admin API (generateLink, type recovery) and sends the email. The link goes to the user's email, not to the admin.

Server function: resetClientPassword(tenantId, userId).

Toast: success, title "Reset link sent", message "Sent to [email]. The link expires in 1 hour." Icon: KeyRound. No action button.

Audit log: "Password reset link sent to [email] by [admin]".

#### 4.1.2 Force sign out everywhere

What it does: signs a user out of every session, on every device. Used when an account is compromised, or a device is lost.

How it works: the server deletes every session row for that user through the service-role function revoke_all_user_sessions, which is the same rows supabase.auth.admin.signOut(global) revokes. The SDK's signOut takes that user's access token rather than their id, so the function is the door to auth.sessions here. All refresh tokens are revoked, so the user is signed out on every device on their next token refresh, within an hour (when their access token expires). It is not instant, and the confirm dialog and the toast say so honestly. This is a real sign-out, not a suspend. Suspending (banning) a user blocks them from logging in at all, which is a different action (the Suspend action in the Users group), and must never be used as a substitute for signing out.

Flow: the admin picks the user, clicks "Sign out everywhere". A confirm dialog says: "Sign [email] out everywhere? They will be signed out on every device within an hour, and will need to sign in again." The admin confirms. The server calls revoke_all_user_sessions(userId).

Server function: forceSignOutClient(tenantId, userId).

Toast: success, title "Signed out everywhere", message "[email] will be signed out on every device within an hour." Icon: LogOut. No action button.

Audit log: "Forced sign out everywhere for [email] by [admin]".

#### 4.1.3 Resend login invite

What it does: resends the login invite to a user who never got it, or whose invite expired. The invite is a single-use link.

Flow: the admin picks the user (from the tenant's users, or from pending team invites), clicks "Resend invite". A confirm dialog says: "Resend the login invite to [email]? The old invite will no longer work." The admin confirms. The server sends a new invite (Supabase Admin API, invite by email).

Server function: resendClientInvite(tenantId, userId).

Toast: success, title "Invite resent", message "Sent to [email]." Icon: Send. No action button.

Audit log: "Login invite resent to [email] by [admin]".

#### 4.1.4 Turn off 2FA for a client

What it does: turns off two-factor authentication for a user who lost their authenticator app, so they can sign in with just their password and re-enroll 2FA after.

Flow: the admin picks the user (only users who have 2FA on are listed), clicks "Turn off 2FA". A confirm dialog says: "Turn off two-factor authentication for [email]? They will sign in with just their password, and should turn 2FA back on after they sign in." The admin confirms. The server removes the user's MFA factors (Supabase Admin API, delete factor).

Server function: disableClient2FA(tenantId, userId).

Toast: success, title "Two-factor authentication off", message "Turned off for [email]. They should turn it back on after they sign in." Icon: ShieldOff. No action button.

Audit log: "Two-factor authentication turned off for [email] by [admin]".

#### 4.1.5 Change the client's email

What it does: changes a user's email address, when they lost access to the old one. The new email must be verified.

Flow: the admin picks the user, clicks "Change email". A dialog asks for the new email, with a note: "The new email must be verified. A verification link will be sent to it." The admin enters the new email and confirms. The server updates the auth user email (Supabase Admin API, update by id) and the profiles row and the tenants contact email (if the user is the client_admin). A verification link is sent to the new email.

Server function: changeClientEmail(tenantId, userId, newEmail).

Toast: success, title "Email changed", message "Changed to [new email]. A verification link was sent to it." Icon: Mail. No action button.

Audit log: "Email changed for [user] to [new email] by [admin]". The old email is recorded in the audit log, the new email is recorded, no password is recorded.

#### 4.1.6 View active sessions, revoke one

What it does: shows where a user is signed in, and lets the admin revoke one session (sign that device out) without signing out everywhere.

What data is shown: the sessions come from the auth.sessions table (Supabase Auth's internal session table), read through a service-role SQL function. Each session shows the browser and operating system (parsed from the user agent string, for example "Chrome on Windows" or "Safari on iPhone"), the IP address, and the last active time (the last refresh, updated_at). There is NO friendly device name ("iPhone 15", "John's laptop") and NO location (no city or country), because auth.sessions does not store them. The dialog says so plainly, so the admin is not surprised. It never shows a token.

How it works: a Postgres function (service role only, named list_user_sessions, taking a user id, returning the session id, user agent, IP, created_at, and updated_at for that user) reads auth.sessions. Revoking a session deletes that session's row from auth.sessions (through a second service-role function, revoke_user_session, taking a session id). The device is signed out on its next token refresh. The agent creates both functions in the Phase 0 migration, and states their names in the build report.

Flow: the admin picks the user, clicks "View sessions". A dialog lists the active sessions (browser and OS, IP address, last active). Each session has a "Revoke" button. Revoking asks: "Sign out this session? The device will need to sign in again." The server deletes that session.

Server function: listClientSessions(tenantId, userId), revokeClientSession(tenantId, userId, sessionId).

Toast: success, title "Session revoked", message "That device was signed out." Icon: MonitorOff. No action button.

Audit log: "Session revoked for [email] by [admin]".

#### 4.1.7 Open tenant account (strengthened)

What it does: opens the tenant's client app as the tenant's client_admin, so the admin can see exactly what the client sees and fix what is wrong. This action already exists in the clients and onboarding spec (§4, "Open tenant account"). This spec strengthens it with a reason, a banner, auto-expiry, and audit.

Flow: the admin clicks "Open tenant account". A dialog asks for a reason (a short text field, required, for example "Client reported the booking page is blank"), with the note: "The reason is recorded in the audit log." The admin enters the reason and confirms. The tenant app opens in a new tab, signed in as the tenant's client_admin, with a banner at the top: "pr-axis support is viewing this account. Reason: [reason]." The banner has an "Exit" button that returns the admin to the admin app. The session auto-expires after 60 minutes, and the admin is signed out of the tenant app. Every action the admin takes inside the tenant app is attributed to the admin in the audit log, not to the client.

Server function: openTenantAccount(tenantId, reason).

Toast: success, title "Tenant account opened", message "Opened in a new tab. The session expires in 60 minutes." Icon: Eye. No action button.

Audit log: "Tenant account opened by [admin]. Reason: [reason]." And a second row when the session ends: "Tenant account session ended for [admin]."

### 4.2 Users (the team)

The tenant's users are listed in a small table inside the Users group: name, email, role (client_admin or client_user), status (Active, Suspended, Invited), last sign-in. Each row has the actions below. The client_admin is marked "Owner".

#### 4.2.1 Change a tenant user's role

What it does: promotes a client_user to client_admin, or demotes a client_admin to client_user. There is always exactly one client_admin per tenant in v1 (platform spec §5), so promoting a user demotes the current client_admin to client_user, and demoting the client_admin requires promoting another user first.

Flow: the admin picks the user, clicks "Change role". A dialog shows the current role and a dropdown for the new role, with a note if promoting: "Promoting [name] will demote [current owner] to a staff user." The admin confirms. The server updates the profiles row.

Server function: setTenantUserRole(tenantId, userId, role).

Toast: success, title "Role changed", message "[name] is now [client_admin/client_user]." Icon: UserCog. No action button.

Audit log: "Role changed for [name] to [role] by [admin]".

#### 4.2.2 Suspend and unsuspend a tenant user

What it does: suspends a staff user (they cannot sign in, their data is kept), or unsuspends them. Used when a staff member leaves, or is misbehaving, without deleting them.

Flow: the admin picks the user, clicks "Suspend" (or "Unsuspend" if already suspended). A confirm dialog says: "Suspend [name]? They will not be able to sign in. Their data is kept." The admin confirms. The server sets a ban on the auth user (Supabase Admin API, ban duration) and marks the profiles row as suspended.

Server function: suspendTenantUser(tenantId, userId), unsuspendTenantUser(tenantId, userId).

Toast: success, title "User suspended" (or "User unsuspended"), message "[name] cannot sign in." (or "[name] can sign in again.") Icon: UserX (or UserCheck). No action button.

Audit log: "User suspended: [name] by [admin]" (or "User unsuspended").

#### 4.2.3 Remove a user from a tenant

What it does: permanently removes a staff user from the tenant (their login is deleted, their profiles row is deleted). Their data (messages they sent, appointments they handled) is kept, attributed to the tenant, not to them.

Flow: the admin picks the user (never the client_admin, the client_admin can only be removed by transferring ownership first, §4.2.5), clicks "Remove user". A confirm dialog says: "Remove [name] from [Business name]? Their login will be deleted. Their work stays in the account." The admin types the user's name to confirm, then confirms. The server deletes the auth user and the profiles row.

Server function: removeTenantUser(tenantId, userId).

Toast: success, title "User removed", message "[name] was removed from [Business name]." Icon: UserMinus. No action button. No Undo, the removal is permanent.

Audit log: "User removed: [name] from [Business name] by [admin]".

#### 4.2.4 View and revoke pending team invites

What it does: shows the pending team invites for the tenant (email, role, invited by, sent date, expires date), and lets the admin revoke one (the invite link stops working).

Flow: the pending invites are listed in the Users group, under the users table. Each invite has a "Revoke" button. Revoking asks: "Revoke the invite to [email]? The link will no longer work." The admin confirms. The server deletes the invite row.

Server function: listTenantInvites(tenantId), revokeTenantInvite(tenantId, inviteId).

Toast: success, title "Invite revoked", message "The invite to [email] no longer works." Icon: MailX. No action button.

Audit log: "Team invite revoked for [email] by [admin]".

#### 4.2.5 Transfer ownership

What it does: transfers the client_admin role (the business owner) to a different person, when the business changes hands, or the contact person changes. The old owner becomes a staff user (client_user), the new owner becomes the client_admin.

Flow: the admin clicks "Transfer ownership". A dialog asks for the new owner: either pick an existing staff user, or enter a new email (which sends them a login invite). A note says: "The current owner, [name], will become a staff user. The new owner will have full access to the account." The admin confirms, and types the business name to confirm. The server updates both profiles rows (or creates the new user and invite).

Server function: transferTenantOwnership(tenantId, newOwnerUserIdOrEmail).

Toast: success, title "Ownership transferred", message "[new owner] is now the owner of [Business name]." Icon: Crown. No action button.

Audit log: "Ownership transferred from [old owner] to [new owner] by [admin]".

### 4.3 Automations (the "something is going wrong" kill switch)

#### 4.3.1 Pause all workflows and resume all

What it does: stops every automation for the tenant with one switch (no n8n webhook is triggered for this tenant), or resumes them. The kill switch, for when the automations are sending the wrong thing.

Flow: the Admin actions card shows the current state ("Workflows running" or "Workflows paused"). The admin clicks "Pause all workflows" (or "Resume all workflows"). A confirm dialog says: "Pause all workflows for [Business name]? No automation will run until you resume them. Missed calls, replies, reminders, and follow-ups will all stop." The admin confirms. The server sets tenants.workflows_paused to true (or false). The tenant detail shows a banner "Workflows paused" while it is true, and the Health card notes it.

Server function: setTenantWorkflowsPaused(tenantId, paused).

Toast: success, title "Workflows paused" (or "Workflows resumed"), message "All automations are off for [Business name]." (or "All automations are running again for [Business name].") Icon: Pause (or Play). No action button.

Audit log: "Workflows paused for [Business name] by [admin]" (or "Workflows resumed").

#### 4.3.2 Resend a failed message

What it does: re-sends a message that failed to send (an SMS or an email from a workflow), to the same lead, with the same text.

Flow: the admin finds the failed message (from the Health card's open errors, or from the Messages list in the client app, or from the Workflows page's failed runs). On the details page, the Admin actions card has a "Resend a failed message" button that opens a dialog: the admin picks the failed message (a list of the tenant's failed messages from the last 7 days, each with the lead name, the channel, the time, and the last delivery status), sees the message text and the last delivery attempt, and clicks "Resend". The server re-sends it via the provider (Plivo for SMS, Resend for email), with the same text, to the same lead. A new messages row is created, linked to the original.

Server function: resendFailedMessage(tenantId, messageId).

Toast: success, title "Message resent", message "Sent to [lead name] by [SMS/Email]." Icon: Send. No action button.

Audit log: "Message resent to [lead name] by [admin]".

#### 4.3.3 Send a test message

What it does: sends a test SMS and a test email to the client's own number and email, to verify the provider works.

Flow: the admin clicks "Send a test message". A dialog shows the test text: "This is a test message from pr-axis for [Business name]. Your messaging is working." The admin confirms. The server sends the test SMS to the client's business phone and the test email to the client's contact email, via the provider. The test is logged as a message with a "test" flag, so it does not count in the reports.

Server function: sendTestMessage(tenantId).

Toast: success, title "Test message sent", message "Sent to [Business name]'s number and email." Icon: FlaskConical. No action button.

Audit log: "Test message sent for [Business name] by [admin]".

#### 4.3.4 Retry a failed workflow run

Already in the sidebar refactor spec §6 (Workflows page, Retry button). Listed here for completeness, so the admin knows it exists. The retry re-sends the original payload to the n8n webhook, creates a new workflow_runs row linked via retried_from, and writes to the audit log. It is not built twice. The Admin actions card does not duplicate it, it links to the Workflows page.

#### 4.3.5 Test the booking page

What it does: opens the tenant's public booking page in preview mode, so the admin can test it end to end, without creating a real appointment.

Flow: the admin clicks "Test booking page". The booking page opens in a new tab with a ?test=1 parameter and a banner "Test mode. This booking will not create a real appointment." The admin submits a test booking. It creates an appointment flagged as a test, which appears in the Calendar with a "Test" badge, and the admin deletes it after. The test appointment does not trigger any workflow, does not send a confirmation to the lead, and does not count in the reports.

Server function: none new, the booking page handles the ?test=1 parameter (per the platform spec §7, the booking page), and the appointment is created with a test flag.

Toast: success, title "Booking page opened", message "Opened in test mode in a new tab." Icon: CalendarCheck. No action button.

Audit log: "Booking page tested for [Business name] by [admin]".

### 4.4 Data (the "fix my records" fixes)

#### 4.4.1 Import contacts (CSV)

What it does: imports a list of contacts for the client from a CSV file, for when the client has an existing list (from a spreadsheet, or from another CRM). This is one of the top support requests in B2B SaaS.

Flow: the admin clicks "Import contacts". A dialog opens with four steps. Step 1, Upload: the admin uploads a CSV file (max 500 rows in v1, max 2 MB), and downloads the template ("Download template", a CSV with the headers name, email, phone, notes). Step 2, Map columns: the system shows the CSV headers, and the admin maps each one to a contact field (name, email, phone, notes, or "Do not import"). Name is required, email and phone are optional. Step 3, Preview: the system shows the first 5 rows as they will be imported, the total row count, how many will be imported, how many will be skipped (with the reason: missing name, invalid email, duplicate phone or email inside the file, duplicate phone or email against an existing contact), and the duplicates are listed. The admin confirms. Step 4, Import: the server inserts the contacts (tenant_id set, pipeline stage set to the default "New" stage), and shows a report: "N contacts imported, M skipped." The skipped rows are listed with the reason, and the admin can download the skipped rows as a CSV to fix and re-import.

Server function: importTenantContacts(tenantId, rows) (validates, then inserts, in a single transaction, so a failure imports nothing).

Toast: success, title "Contacts imported", message "[N] contacts imported, [M] skipped." Icon: Upload. No action button.

Audit log: "Contacts imported for [Business name]: [N] imported, [M] skipped, by [admin]".

#### 4.4.2 Merge duplicate contacts

What it does: merges two duplicate contacts into one, keeping the primary, moving the other's messages and appointments to the primary, and deleting the other.

Flow: the admin picks the two contacts (a search box for the first, the one to keep, the primary, and a search box for the second, the one to merge in). The dialog shows both contacts (name, email, phone, created date, how many messages and appointments each has) so the admin can confirm they are the same person. The admin picks which one to keep, and confirms. The server moves the second contact's messages and appointments to the primary, then soft-deletes the second contact (sets its deleted_at, per §5, so it can be restored if the merge was wrong, but restoring it does not move the messages and appointments back). The merge is in a single transaction.

Server function: mergeTenantContacts(tenantId, primaryContactId, duplicateContactId).

Toast: success, title "Contacts merged", message "[duplicate name] was merged into [primary name]." Icon: GitMerge. No action button.

Audit log: "Contacts merged: [duplicate] into [primary] for [Business name] by [admin]".

#### 4.4.3 Export client data (full backup)

What it does: exports all of the tenant's data as a file, for the client, or as a backup before a big change.

Flow: the admin clicks "Export client data". A dialog asks for the format: "Contacts (CSV)" or "Full backup (JSON)". The full backup includes contacts, messages, appointments, forms, form submissions, and workflow runs (counts and metadata, not message bodies for workflow runs). The server generates the file and the admin downloads it. The export never includes credentials, tokens, or passwords.

Server function: exportTenantData(tenantId, format).

Toast: success, title "Export ready", message "[filename] downloaded." Icon: Download. No action button.

Audit log: "Client data exported for [Business name] ([format]) by [admin]".

#### 4.4.4 Export a single customer's data

What it does: exports one contact's data (the contact, their messages, their appointments, their form submissions) as JSON, for when a lead asks for their own data.

Flow: the admin picks the contact (a search box), clicks "Export customer data". A confirm dialog says: "Export [contact name]'s data? This includes their messages and appointments." The admin confirms. The server generates a JSON file and the admin downloads it.

Server function: exportCustomerData(tenantId, contactId).

Toast: success, title "Customer data exported", message "[contact name]'s data downloaded." Icon: Download. No action button.

Audit log: "Customer data exported for [contact name] by [admin]".

#### 4.4.5 Delete a customer's data (privacy request)

What it does: permanently deletes one contact and everything about them (their messages, their appointments, their form submissions), for when a lead asks to be forgotten (GDPR, PH Data Privacy Act). This is a hard delete, not a soft delete: the rows are removed entirely, because the law requires the data to be gone. It cannot be restored.

Flow: the admin picks the contact (a search box), clicks "Delete customer data". A confirm dialog says: "Delete [contact name] and everything about them? This includes their messages, appointments, and form submissions. This cannot be undone." The admin types the contact's name to confirm, then confirms. The server deletes the contact and all their related rows, in a single transaction, including any soft-deleted rows for that contact.

Server function: deleteCustomerData(tenantId, contactId).

Toast: success, title "Customer data deleted", message "[contact name] and their data were deleted." Icon: Trash2. No action button. No Undo, the deletion is permanent.

Audit log: "Customer data deleted for [contact name] by [admin]".

#### 4.4.6 Reset all client data (Danger zone)

What it does: clears all of the tenant's business data (contacts, messages, appointments, forms, form submissions, workflow runs), for a fresh start. The tenant, the users, the settings, the modules, the credentials, and the onboarding data are kept. This is a hard delete, not a soft delete: the rows are removed entirely, including soft-deleted rows, because a reset is a deliberate wipe. It cannot be restored.

Flow: this action lives in the Danger zone (§4.9), not in the Admin actions card. The admin clicks "Reset all client data". A confirm dialog says: "Reset all data for [Business name]? This deletes every contact, message, appointment, form, and workflow run. The account, the users, the settings, and the modules stay. This cannot be undone." The admin types the business name to confirm, then confirms. The server deletes the rows, in a single transaction, and shows a report: how many of each were deleted.

Server function: resetTenantData(tenantId).

Toast: success, title "Client data reset", message "All contacts, messages, and appointments for [Business name] were deleted." Icon: Trash2. No action button. No Undo.

Audit log: "Client data reset for [Business name] by [admin]".

#### 4.4.7 Duplicate tenant setup

What it does: creates a new tenant with the same setup as this one (same modules, same message copy, same business hours, same theme, mode, and brand colour), but no contacts, messages, appointments, forms, or credentials, for when a similar business signs up and the setup is already proven.

Flow: the admin clicks "Duplicate setup". A dialog says: "Create a new tenant with [Business name]'s setup? The new tenant will have the same modules, message copy, business hours, and theme. No contacts, messages, or credentials are copied. The new tenant will go through onboarding." The admin confirms. The server creates a new tenant in Onboarding, with the copied settings, and generates its onboarding link and code. The confirmation screen shows the new tenant's onboarding link and code (the same confirmation as the Add Client page, §3 of the clients and onboarding spec).

Server function: duplicateTenantSetup(tenantId).

Toast: success, title "Setup duplicated", message "A new tenant was created with [Business name]'s setup. Send them the onboarding link." Icon: Copy. Action button: View (opens the new client details page).

Audit log: "Tenant setup duplicated from [Business name] to [new tenant] by [admin]".

#### 4.4.8 Restore a deleted record

What it does: brings back a record that was soft-deleted (a contact, a note, an appointment, a form, a form submission), when the delete was a mistake. The record comes back with all its data, because a soft delete never removed the row.

Flow: the Admin actions card has a "View deleted records" button in the Data group. It opens a view (a page, /admin/clients/[tenantId]/deleted, not a modal) listing the tenant's soft-deleted records: the type (Contact, Note, Appointment, Form, Form submission), the name or title, the deleted date, and who deleted it. Each row has a "Restore" button. Restoring asks: "Restore [name]? It will appear again in the account." The admin confirms. The server clears the record's deleted_at to null. A record deleted by a merge (§4.4.2) can be restored, but restoring it does not move its messages and appointments back (they stay with the primary contact). A record deleted by the privacy delete (§4.4.5) or the reset all (§4.4.6) cannot be restored, because those are hard deletes and the row is gone, so they never appear in this view.

Server function: listDeletedTenantRecords(tenantId), restoreDeletedTenantRecord(tenantId, recordType, recordId).

Toast: success, title "Record restored", message "[name] is back in the account." Icon: Undo2. No action button.

Audit log: "Record restored: [type] [name] for [Business name] by [admin]".

The client app's own delete actions (a contact deleted in the client app, a note deleted, an appointment deleted) are also soft deletes in v1, so the admin can restore them from this view when the client asks. The client app does not have a deleted records view in v1, the admin restores on request.

### 4.5 Integrations (the connections)

#### 4.5.1 Reset an integration connection

What it does: disconnects an integration (Facebook, Instagram, WhatsApp, Google Calendar, Stripe) so the client can reconnect it, when the connection is broken, or the token expired, or the client changed their password on that service.

Flow: the Admin actions card shows the tenant's integrations (each with its status: Connected, Disconnected, Error). For a connected or errored integration, the admin clicks "Reset". A confirm dialog says: "Reset the [Facebook/Instagram/WhatsApp/Google Calendar/Stripe] connection for [Business name]? The client will need to reconnect it. We will do it together on a call." The admin confirms. The server deletes the stored token and marks the integration as disconnected. The client reconnects via OAuth on the next call (per the onboarding spec, integrations are done together on a call, never by the admin alone, and never with the client's password).

Server function: resetTenantIntegration(tenantId, integration).

Toast: success, title "Integration reset", message "[Integration] was disconnected for [Business name]. The client will reconnect it on the next call." Icon: PlugZap. No action button.

Audit log: "Integration reset: [Integration] for [Business name] by [admin]".

#### 4.5.2 Replace a tenant credential

What it does: replaces a provider credential value (for example, a new Plivo auth token, a new Resend API key) when the old one is broken, expired, or rotated. The old value is never shown.

Flow: the Credentials card (§4.5 of the clients and onboarding spec) shows the credential labels. The admin clicks "Replace" next to a credential. A dialog asks for the new value (a password field, with a note: "The old value is never shown. Enter the new value."), and the admin confirms. The server encrypts the new value (AES-256-GCM, service-role only, per the platform spec §13) and replaces the old one. The old value is overwritten, not kept.

Server function: replaceTenantCredential(tenantId, credentialId, newValue).

Toast: success, title "Credential replaced", message "[Label] was replaced." Icon: KeyRound. No action button.

Audit log: "Credential replaced: [Label] for [Business name] by [admin]". The value is never in the audit log.

### 4.6 Billing (the money)

The invoices table is from the sidebar refactor spec §7 (invoices: id, tenant_id, amount, currency, status paid/unpaid/overdue, due_date, paid_at, created_at, admin-only RLS). The fee model is still open (platform spec §19), so no action in this group charges a client, creates an invoice, retries a payment, issues a refund, or applies a discount. Those are later.

#### 4.6.1 View invoices and payment history

What it does: shows the tenant's invoices (amount, status, due date, paid date) and payment history, in a list on the details page (inside the Billing group), or as a small table.

Flow: the Billing group lists the tenant's invoices, most recent first, with a status badge (Paid, Unpaid, Overdue). An empty state says: "No invoices yet." Clicking an invoice shows its detail (amount, due date, paid date, payment method, and the actions in §4.6.2 to §4.6.4).

Server function: listTenantInvoices(tenantId).

Toast: none, this is a view, not an action. Reading data never shows a toast.

Audit log: none, reading data is not audit logged.

#### 4.6.2 Send an invoice copy

What it does: emails a copy of an invoice (as a PDF) to the client's contact email.

Flow: the admin picks the invoice, clicks "Send copy". A confirm dialog says: "Send a copy of invoice [number] to [email]?" The admin confirms. The server generates the PDF from the invoice row and sends it via Resend.

Server function: sendInvoiceCopy(tenantId, invoiceId).

Toast: success, title "Invoice copy sent", message "Sent to [email]." Icon: Send. No action button.

Audit log: "Invoice copy sent: [invoice] to [email] by [admin]".

#### 4.6.3 Send the billing portal link

What it does: sends the client a link to the billing portal, so they can update their own payment method. The admin never sees or enters card details.

Flow: the admin clicks "Send billing portal link". A confirm dialog says: "Send the billing portal link to [email]? They can update their own payment method there. We never see their card details." The admin confirms. The server generates a Stripe billing portal link (or the payment update link, per the provider) and sends it to the client's contact email. The button is disabled, with a note, when Stripe is not connected for the tenant.

Server function: sendBillingPortalLink(tenantId).

Toast: success, title "Billing portal link sent", message "Sent to [email]." Icon: CreditCard. No action button.

Audit log: "Billing portal link sent to [email] by [admin]".

#### 4.6.4 Mark an invoice as paid

What it does: marks an existing invoice as paid, when the client paid outside Stripe (for example, bank transfer). It never creates an invoice.

Flow: the admin picks the invoice (status Unpaid or Overdue), clicks "Mark as paid". A dialog asks for the payment method (a dropdown: Bank transfer, Cash, Other) and an optional note. The admin confirms. The server sets the invoice status to paid, sets paid_at to now, and records the method and note.

Server function: markInvoicePaid(tenantId, invoiceId, method, note).

Toast: success, title "Invoice marked as paid", message "Invoice [number] was marked as paid." Icon: Check. No action button.

Audit log: "Invoice marked as paid: [invoice] by [admin], method [method]".

#### 4.6.5 Change plan

What it does: changes the tenant's plan (upgrade or downgrade), and updates the modules to match the new plan's defaults.

Flow: the admin clicks "Change plan". A dialog shows the current plan and a dropdown for the new plan (the plans are the service packages: Launch Website, CRM System, Full Automate, or the plan names from the services). The dialog shows which modules will turn on and which will turn off with the new plan. The admin confirms. The server updates tenants.plan and tenant_modules to the new plan's defaults. The billing (the fee) updates when the fee model is decided, and the admin is told so in the dialog: "The fee will update once the platform fee is decided."

Server function: changeTenantPlan(tenantId, newPlan).

Toast: success, title "Plan changed", message "[Business name] is now on [new plan]." Icon: Layers. No action button.

Audit log: "Plan changed for [Business name] to [new plan] by [admin]".

### 4.7 Support (talking to the client)

#### 4.7.1 Message the client

What it does: sends a message to the client (the business owner) by email, SMS, or WhatsApp, for support, for example to tell them their A2P registration needs attention, or that a fix is done.

Flow: the admin clicks "Message the client". A dialog asks for the channel (Email, SMS, or WhatsApp, one channel per send, the same channel picker as "Send onboarding link" in the clients and onboarding spec §14 decision 4), the subject (email only), and the message. The admin writes the message and clicks "Send". The server sends it via Resend (email), the telephony provider (SMS), or the WhatsApp Business Platform (WhatsApp), to the client's contact email or phone. If the phone provider is not set up yet, SMS and WhatsApp are shown disabled with a note.

Server function: messageTenantClient(tenantId, channel, subject, message).

Toast: success, title "Message sent", message "Sent to [contact] by [Email/SMS/WhatsApp]." Icon: Send. No action button.

Audit log: "Message sent to [contact] by [Email/SMS/WhatsApp] by [admin]". The message body is not in the audit log, only that a message was sent and the channel.

#### 4.7.2 Reset onboarding

What it does: lets the client start the onboarding form over, when their answers are wrong, or they got stuck.

Flow: the admin clicks "Reset onboarding". A confirm dialog says: "Reset onboarding for [Business name]? Their onboarding answers will be cleared, and they will get a new link and code to start over." The admin confirms. The server sets the tenant status back to Onboarding, clears onboarding_progress, invalidates the old invite, and generates a new code and link.

Server function: resetTenantOnboarding(tenantId).

Toast: success, title "Onboarding reset", message "[Business name] can start onboarding over. Send them the new link." Icon: RefreshCw. No action button.

Audit log: "Onboarding reset for [Business name] by [admin]".

#### 4.7.3 Complete onboarding for the client

What it does: fills in the onboarding form on the client's behalf, when the client is stuck, or cannot do it themselves.

Flow: the admin clicks "Complete onboarding for client". A form opens (the same 4 steps as the onboarding subdomain, pre-filled with what the client already answered: business details, branding, contact info, services and message copy). The admin fills in the missing pieces and submits. The tenant goes to Ready for review, the same as if the client had submitted it. The admin is told: "The client will be told you completed this for them."

Server function: completeOnboardingForTenant(tenantId, data).

Toast: success, title "Onboarding completed", message "[Business name] is now Ready for review." Icon: Check. No action button.

Audit log: "Onboarding completed for [Business name] by [admin] on the client's behalf".

#### 4.7.4 View the tenant's full audit log

What it does: shows every audit_log row for the tenant (actor, action, target, timestamp, details), so the admin can see everything that happened to this tenant, by anyone.

Flow: the admin clicks "View full audit log" in the Support group. A full page opens (/admin/clients/[tenantId]/audit-log), with filters (action, actor, date range) and pagination (20 per page). The page is read-only. The Recent activity card (§4.7 of the clients and onboarding spec) stays as the short summary on the details page.

Server function: listTenantAuditLog(tenantId, filters).

Toast: none, this is a view, not an action.

Audit log: none, reading the audit log is not audit logged (or it would log itself forever).

### 4.8 The Admin actions card (§4.12)

The card heading is "Admin actions". The info popover copy is: "The actions you can take for this client, when they need help. Every action is recorded in the audit log."

The groups, in order, with their actions in order:

Access: Reset password, Force sign out everywhere, Resend login invite, Turn off 2FA, Change email, View sessions, Open tenant account.

Users: the users table (name, email, role, status, last sign-in), with Change role, Suspend/Unsuspend, Remove, and the pending invites list with Revoke, and Transfer ownership.

Automations: Pause all workflows / Resume all, Resend a failed message, Send a test message, Test the booking page. (Retry a failed workflow run is on the Workflows page, linked from here.)

Data: Import contacts, Merge duplicate contacts, Export client data, Export a single customer's data, Delete a customer's data, Duplicate tenant setup, View deleted records (restore). (Reset all client data is in the Danger zone.)

Integrations: the integrations list (each with its status), with Reset per integration, and Replace per credential (in the Credentials card, linked from here).

Billing: the invoices list, with Send an invoice copy, Send the billing portal link, Mark an invoice as paid, Change plan.

Support: Message the client, Reset onboarding, Complete onboarding for the client, View the tenant's full audit log.

A button that is not available for this tenant is shown disabled, with a note explaining why (for example, "Send the billing portal link" when Stripe is not connected, "Turn off 2FA" when the user does not have 2FA on).

The card is visible only to praxis_admin. A client never sees it.

### 4.9 The Danger zone (§4.9, extended)

The existing Offboard action stays, with its confirm dialog.

The "Reset all client data" action (§4.4.6) is added here.

The Danger zone keeps its red styling. Each action has its own confirm dialog, and the most destructive ones ask the admin to type the business name.

## 5. Data

tenants gains workflows_paused (boolean, not null, default false). When true, the platform does not trigger any n8n webhook for that tenant, and the tenant detail shows a banner "Workflows paused".

New table tenant_invites (id uuid primary key, tenant_id uuid not null references tenants, email text not null, role text not null check (role in ('client_admin','client_user')), invited_by uuid not null (the praxis_admin or the client_admin who invited them), token_hash text not null (the invite token, hashed, never plain text), expires_at timestamptz not null (creation + 7 days), accepted_at timestamptz null, created_at timestamptz not null default now()). RLS enabled, admin-only policy (is_praxis_admin()), plus a policy for the tenant's own client_admin to read their own tenant's invites. One active invite per email per tenant.

The profiles table already has role (client_admin, client_user, praxis_admin) and tenant_id (platform spec §4). No change, except the server functions in §4 update it (role changes, suspension via the auth user ban, removal via auth user delete).

The audit_log table already exists (platform spec §4). Every action in §4 writes one row to it, with the actor, the action, the tenant_id, the target, and the details. No new table.

The invoices table is from the sidebar refactor spec §7 (id, tenant_id, amount, currency, status paid/unpaid/overdue, due_date, paid_at, created_at, admin-only RLS). No change.

The tenant_credentials table already exists (platform spec §4, encrypted, service-role only). The "Replace a tenant credential" action updates it. No change.

The onboarding_invites and onboarding_progress tables are from the clients and onboarding spec §7. The "Reset onboarding" and "Complete onboarding for the client" actions use them. No change.

The contacts, messages, appointments, forms, form_submissions, and tenant_notes tables gain a deleted_at timestamptz null column (soft delete, resolved by riv 28 Nov 2026). A single record delete (a contact deleted in the client app, a note deleted, an appointment deleted) sets deleted_at to now, it does not remove the row. The record is hidden everywhere (every query and every RLS policy filters deleted_at is null, unless the query is the Deleted records view, §4.4.8). A restore clears deleted_at to null, bringing the record back with all its data. The privacy delete ("Delete a customer's data", §4.4.5) and the reset all (§4.4.6) are hard deletes: they remove the row entirely, including soft-deleted rows, because the law requires the data to be gone, and because a reset is a deliberate wipe. The workflow_runs table does not get soft delete (it is a log, it is never restored, it is only cleared by the reset all, which hard-deletes it). The tenants table does not get soft delete (a tenant is offboarded, not deleted, and deleting a tenant entirely is not in v1).

Server functions, in lib/db/ (per the platform spec §3.5), one per action in §4, named as listed there. The auth actions use the Supabase Admin API with the service role key, server-side only. The import, merge, export, and delete actions run in a single transaction, so a failure writes nothing.

## 6. Design

Astryx components for all standard UI (buttons, dialogs, inputs, tables, badges). Inventory via the CLI first, use only confirmed components and props. Pin the version. Record it in the README.

Palette (platform spec §9, and the theme spec §4): the card uses the theme variables (--bg, --surface, --raised, --hairline, --text, --muted, --accent), never a hardcoded colour. The Danger zone keeps its red styling (the error colour).

Type: Inter (self-hosted). Group headings are 14px, semibold. Buttons are the standard Astryx button. Destructive buttons are in the error colour.

The card layout: a full card, with the groups stacked vertically, each group with a heading and its actions as buttons in a row (wrapping on mobile). The users table and the invoices list are small tables inside their groups. The pending invites list is under the users table.

Dialogs: every confirm dialog states exactly what will happen, in plain language, and the confirm button says what it does ("Send reset link", "Sign out everywhere", "Delete customer data", "Reset all data"). A dialog that asks the admin to type a name says so, with the input and the instruction "Type [name] to confirm."

Icons: Lucide, in currentColor, 16px. No emoji as icons, ever.

No AI-slop markers: no gradients, no glow, no stock photos, no fake stats, no lorem ipsum, no placeholder text that ships.

Responsive: desktop-first, but it must not break at 768px or at 390px. On mobile, the buttons stack vertically, the tables become stacked cards.

Reduced motion: respect prefers-reduced-motion.

## 7. Errors

Per the platform spec §11 and the toast notification spec §9. A vague error is a bug. Every error has a code, a cause, and a fix. The string "Something went wrong" never appears anywhere, including in a toast.

New error codes for this spec: CRM_USER_NOT_FOUND (the user does not exist in this tenant), CRM_USER_ALREADY_HAS_ROLE (the user already has that role), CRM_CANNOT_REMOVE_OWNER (the client_admin cannot be removed, transfer ownership first), CRM_CANNOT_DEMOTE_LAST_ADMIN (demoting the client_admin requires promoting another user first), CRM_2FA_NOT_ENABLED (the user does not have 2FA on), CRM_INTEGRATION_NOT_CONNECTED (the integration is not connected, there is nothing to reset), CRM_INVOICE_NOT_FOUND, CRM_INVOICE_ALREADY_PAID, CRM_IMPORT_TOO_LARGE (more than 500 rows), CRM_IMPORT_INVALID (the CSV is missing the name column, or is not a CSV), CRM_MERGE_SAME_CONTACT (the two contacts are the same one), CRM_SESSION_NOT_FOUND.

If an action fails, the toast shows the detailed error (per the toast spec §6, "Could not [action]" with the detailed message), the page state does not change, and the failure is audit logged as a failed attempt (so a pattern of failures is visible).

If the Supabase Admin API fails (for example, the auth user does not exist), the error is surfaced with its code and message, not hidden.

## 8. Security

Every action in this spec is admin-only. The server checks is_praxis_admin() on every action, not just the page. A client calling the endpoint directly gets CRM_UNAUTHORIZED.

Every action writes one row to the audit log (actor, action, tenant, target, timestamp). The audit log is the record. The "Open tenant account" action records the reason, and every action inside the tenant app during that session is attributed to the admin.

No action shows a secret value. A password reset sends a link, it never shows or sets a password. A credential replace takes a new value, it never shows the old one. A session view shows the browser and operating system, the IP address, and the last active time, it never shows a device name, a location, or a token. An integration reset clears a token, it never shows it. An invoice copy is sent to the client's email, it is never shown to another tenant.

The "Open tenant account" session auto-expires after 60 minutes, shows a banner in the tenant app, and is audit logged with the reason. The admin never sees the client's password, and never acts as the client without the banner and the audit row.

A destructive action asks for confirmation, and the most destructive ones ask the admin to type the business name or the contact's name. There is no bulk delete, no "delete all tenants", and no action in this spec deletes a tenant. Offboarding a tenant (in the Danger zone) keeps the data. Deleting a tenant entirely is not in this spec, and not in v1.

The CSV import is capped at 500 rows, validated before it writes anything, and runs in a single transaction. A failed import writes nothing.

The admin never enters card details, and never sees them. The billing portal link is sent to the client, who updates their own payment method.

RLS on every table, no exceptions. The new tenant_invites table has RLS enabled, admin-only, plus a policy for the tenant's own client_admin to read their own tenant's invites.

## 9. Build order, step by step for the coding agent

Build in this order. Do not skip a phase. Report progress at the end of each phase (what was built, what was tested, what failed). Read AGENTS.md and rules.md in full before starting each phase.

Phase 0, Data. Add tenants.workflows_paused (boolean, default false) via migration. Add a deleted_at timestamptz null column to contacts, messages, appointments, forms, form_submissions, and tenant_notes (soft delete, per §5). Create the tenant_invites table (per §5) with RLS. Create the three service-role SQL functions for sessions (list_user_sessions, revoke_user_session, and revoke_all_user_sessions, per §2 and §4.1.6, reading and deleting rows in auth.sessions). Done when: the column exists on all six tables, the workflows_paused column exists, the table exists, RLS is on, all three session functions exist, and the migration is recorded.

Phase 1, The card and the Access group. Build the Admin actions card (§4.12) with its seven groups, and the seven Access actions (§4.1.1 to §4.1.7, including the strengthened "Open tenant account" with reason, banner, 60-minute expiry, and audit). Done when: the card renders on the details page, each Access action works with its confirm dialog, its toast, and its audit row, and a client cannot see the card.

Phase 2, Users and Automations. Build the Users group (§4.2.1 to §4.2.5, the users table, the pending invites list, transfer ownership) and the Automations group (§4.3.1 to §4.3.3, §4.3.5, and the link to the Workflows page for §4.3.4). Done when: each action works with its confirm dialog, its toast, and its audit row, and the "Workflows paused" banner shows on the details page when paused.

Phase 3, Data and Integrations. Build the Data group (§4.4.1 to §4.4.5, §4.4.7, §4.4.8, the CSV import flow with template, mapping, preview, and report, the merge flow, the exports, the delete, the duplicate, the deleted records view with restore) and the Integrations group (§4.5.1, §4.5.2). Done when: each action works with its confirm dialog, its toast, and its audit row, the import validates before writing and reports imported and skipped, the merge moves messages and appointments in a single transaction, a soft-deleted record is hidden everywhere and can be restored from the deleted records view, and a hard-deleted record (privacy delete, reset all) is gone and never appears in that view.

Phase 4, Billing, Support, and the Danger zone. Build the Billing group (§4.6.1 to §4.6.5, the invoices list, the send copy, the portal link, the mark as paid, the change plan), the Support group (§4.7.1 to §4.7.4, the message dialog, the reset onboarding, the complete onboarding, the full audit log page), and the Danger zone extension (§4.4.6, Reset all client data). Done when: each action works with its confirm dialog, its toast, and its audit row, the audit log page filters and paginates, and the Reset all client data asks the admin to type the business name.

Phase 5, QA. Run all QA gates (§10) in dev and report pass/fail per gate. Fix what fails. Do not report done until every gate passes.

## 10. QA gates (all must pass in dev before the agent reports done)

All gates run in the dev environment, on test tenants, never on prod. Prod is never used for testing.

The Admin actions card renders on the Client Details page, after the Account card and before the Danger zone, with all seven groups and all actions in §4, in order. A client (client_admin, client_user) cannot see the card.

Access: each of the seven Access actions works on a test user, with its confirm dialog, its toast with the exact copy in §4, and its audit row. The password reset sends a link to the user's email, never shows a password. The force sign out calls revoke_all_user_sessions(userId) and the toast says the user will be signed out within an hour. The session view shows the browser and operating system, the IP address, and the last active time (no device name, no location), and revoking a session signs that device out. The 2FA turn-off works only for a user who has 2FA on. The "Open tenant account" asks for a reason, shows the banner in the tenant app, auto-expires after 60 minutes, and audit logs the reason. There is no "Unlock account" action on the card.

Users: changing a role works, and promoting a user demotes the current owner. Suspending a user blocks their sign-in, unsuspending restores it. Removing a user deletes their login and profiles row, keeps their work, and refuses to remove the client_admin (with CRM_CANNOT_REMOVE_OWNER). Revoking a pending invite makes the link stop working. Transferring ownership makes the new owner the client_admin and the old owner a staff user.

Automations: pausing all workflows stops n8n webhooks for the tenant, and the "Workflows paused" banner shows on the details page. Resuming restarts them. Resending a failed message sends the same text to the same lead and creates a new messages row linked to the original. Sending a test message sends the test SMS and email to the client's number and email, flagged as a test. Testing the booking page opens it in preview mode with a test banner.

Data: the CSV import validates before writing (missing name, invalid email, duplicate in the file, duplicate against existing contacts), shows a preview with the counts, imports in a single transaction, reports imported and skipped with reasons, and refuses more than 500 rows. Merging two contacts moves the messages and appointments to the primary and soft-deletes the duplicate, in a single transaction. Exporting the full backup downloads a file with no credentials in it. Exporting a single customer's data downloads only that contact's data. Deleting a customer's data hard-deletes the contact and all their rows, asks the admin to type the contact's name, and the record never appears in the deleted records view.

Soft delete and restore: deleting a single contact, note, appointment, form, or form submission sets its deleted_at (it does not remove the row), the record is hidden everywhere (the lists, the search, the counts), and the deleted records view lists it with its type, name, deleted date, and who deleted it. Restoring it clears deleted_at and brings it back with all its data. Restoring a contact deleted by a merge brings the contact back but does not move its messages and appointments back. A record deleted by the privacy delete or the reset all is gone and never appears in the deleted records view. The toast Undo for a deleted note or contact restores it (clears deleted_at), it does not re-create it.

Integrations: resetting an integration disconnects it and marks it disconnected, and the client can reconnect it. Replacing a credential replaces the value, never shows the old one, and audit logs the label only.

Billing: the invoices list shows the tenant's invoices with status badges. Sending an invoice copy emails the PDF to the client's email. Sending the billing portal link sends the link to the client's email, and is disabled with a note when Stripe is not connected. Marking an invoice as paid sets the status and paid_at. Changing the plan updates the plan and the modules, and shows which modules turn on and off.

Support: messaging the client sends by the chosen channel (Email, SMS, or WhatsApp) to the contact email or phone, and SMS/WhatsApp are disabled with a note when the phone provider is not set up. Resetting onboarding clears the answers and generates a new code and link. Completing onboarding for the client fills in the form and moves the tenant to Ready for review. The full audit log page filters by action, actor, and date, and paginates at 20 per page.

Danger zone: resetting all client data asks the admin to type the business name, deletes contacts, messages, appointments, forms, form submissions, and workflow runs, keeps the tenant, the users, the settings, and the modules, and reports how many of each were deleted.

Every action shows a toast on success and on failure, with the exact copy in §4, per the toast notification spec. Every action writes one audit log row. A failed action shows the detailed error, does not change page state, and is audit logged as a failed attempt.

Security: every action checks is_praxis_admin() server-side, not just the page. A client calling an action endpoint directly gets CRM_UNAUTHORIZED. No action shows a secret value, a password, a credential, or a token. RLS is on the new tenant_invites table.

No regressions to the rest of the details page (Overview, Onboarding, Review, Modules, Services, Credentials, Health, Recent activity, Admin notes, Account, Danger zone all still work as specced). DRY and structure: one implementation per action, no page builds its own password reset or export, AGENTS.md and rules.md were read before each phase (the build report states this). Mobile 768px and 390px: the card stacks, the buttons stack vertically, the tables become stacked cards, console clean. Report the QA results as a list with pass/fail per gate. If any gate fails, say which one and why, and do not claim the work is done.

## 11. What NOT to do, and what to do instead

Do not build a support ticket system in this spec. Do NOT add a tickets page, a ticket queue, or a ticket status. Do this instead: the support trail in v1 is the Admin notes card, the "Message the client" action, and the audit log.

Do not charge a client, create an invoice, retry a payment, issue a refund, or apply a discount. Do NOT build billing actions that need the fee model. Do this instead: the billing actions in §4.6 only view, send, mark as paid, and change the plan. The fee model is decided later.

Do not show a secret value. Do NOT show a password, a credential, a token, or a card number anywhere in this card. Do this instead: labels only, a reset sends a link, a replace takes a new value, a session view shows the browser and operating system, the IP address, and the last active time.

Do not let the admin act as the client without a trace. Do NOT open the tenant account without a reason, a banner, and an audit row. Do this instead: the "Open tenant account" action asks for a reason, shows the banner, auto-expires after 60 minutes, and audit logs the reason.

Do not delete a tenant in this spec. Do NOT add a "Delete tenant" button. Do this instead: offboarding (in the Danger zone) keeps the data, and resetting all client data (in the Danger zone) clears the business data but keeps the tenant.

Do not build a second copy of an action that already exists. Do NOT rebuild "Retry a failed workflow run" (it is on the Workflows page), "Approve" or "Request changes" (they are in the Review card), or "Pause/Resume/Offboard/Restore" (they are on the details page). Do this instead: link to the existing action from the Admin actions card where it is listed for completeness.

Do not import without validating first. Do NOT write a CSV import that inserts rows before checking them. Do this instead: validate, preview with the counts and the skipped rows, then import in a single transaction, then report.

Do not add an action button to a toast that §4 does not list one for. Do this instead: only the "Duplicate tenant setup" toast has a View button, per §4.4.7. No other toast in this spec has an action button.

Commit and push each batch as `agents/rules/commits.md` says: no attribution footer, and the author `mark.up1109@gmail.com`. Deploying stays with riv; he deploys `main` by hand.

## 12. Open decisions for riv (not the agent's)

No open decisions remain. Both were resolved by riv on 28 Nov 2026.

A support ticket system, resolved, yes. Riv said to build a comprehensive and detailed support ticketing system. It is a separate spec, pr-axis-crm-support-ticketing-spec.md (a Support page in the client app, a Support page with a queue in the admin app, a Support tickets section on the Client Details page, ticket numbers PR-1000 and up, statuses Open, In progress, Waiting on client, Resolved, Closed, priorities Low, Normal, High, Urgent, eight categories, internal notes, attachments, assignment, auto-close after 7 days with no reply, and two new admin notification types). In v1, the support trail was the Admin notes card, the "Message the client" action, and the audit log. With the ticketing system built, the ticket thread is the support trail, and the Admin notes card stays for private admin notes about the tenant (not about a ticket).

Soft delete, resolved, yes. A single record delete (a contact, a note, an appointment, a form) is a soft delete in v1: it sets a deleted_at timestamp, the record is hidden, and it can be restored. The privacy delete ("Delete a customer's data", §4.4.5) and the reset all (§4.4.6) are hard deletes, because the law requires the data to be gone, and because a reset is a deliberate wipe. The soft-delete design is in §5 (the deleted_at columns) and the restore action is §4.4.8. The toast Undo for a deleted note or contact now works by clearing deleted_at (restoring the record), not by re-creating it.

## Change, 10 Dec 2026

Riv removed the "Open tenant account" action. This section wins over §4.1.7, the Access list in
§4.12, the access lines in §8, the build order in §9 and the gate wording in §10 that name it.

- §4.1.7 is withdrawn. No admin action signs in as a client, opens a read-only tenant view, or
  reads a tenant's contacts, messages or bookings.
- The admin face shows the tenant name, plan, status, usage counts, errors and health only. No
  client content.
- Support runs on a call with the client's consent.
- The Access group keeps its other six actions, so §4.12 and §9 read six Access actions, not
  seven, and the confirm, toast and audit row that §4.1.7 describes are dropped with it.
- Any QA gate line that names the reason field, the banner or the 60 minute expiry for that
  action is dropped.
- The reason is recorded as D-312 in `DECISIONS.md`.
- The control and the server action still exist in app code. Task T-018 removes them.
