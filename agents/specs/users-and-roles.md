# Staff accounts and roles, the Users screen at a business

Status: pending riv. Decision: D-405.

This file is the written rule for the screen a business uses to see and change its own
people. The screen does not exist today. The client app has no Users page, no Roles page
and no way for an Owner to invite anybody, and the task list carries no task for it.
`agents/specs/admin-help.md` says the same: staff accounts and roles are not a screen, so
no help article was written for them.

The admin app has a Users panel on a client's **Actions** tab
(`components/admin/clients/admin-actions/UsersGroup.tsx`). It lists the people, changes a
role, suspends a person, removes a person and transfers ownership. That panel is pr-axis's
tool and not this screen. This file covers the client screen only, and it takes the rule
the admin panel already follows: one Owner per business, promote first and demote second,
and never a business with no Owner.

The role model is in `lib/auth/roles.ts`. The membership is one row in `tenant_members`
(`user_id`, `tenant_id`, `role`, `suspended_at`, `created_at`). The login and its email are
in `profiles` and in Supabase Auth. An invite is one row in `tenant_invites`, and a live
invite is unique per business and email.

## 0. The words

- An **Owner** is a person whose role is `client_admin`. A business has one Owner.
- A **Member** is a person whose role is `client_user`. This is the client word for the
  screen. The admin panel says **Staff user** for the same role.
- The **people list** is the table on this screen.
- An **invite** is a link to join a business that no one has accepted yet.
- **Removed** means the person has no membership at this business anymore.

## 1. Who opens the screen

1. **UR1.** The screen is `/settings/users`. Its title is **Users**. Its description is
   "The people who sign in for this business, and what each one may do." Settings carries
   one link to it, marked **Users**, and the link shows for the Owner only.
2. **UR2.** Only the Owner opens the screen. The check is the one the archive page uses,
   `can(role, "settings.write")`, on the server, before any read. A Member who types the
   address gets a 404. A Member never gets a screen that says no; the page is not there.
   Staff see only their own row on the screen; all management stays Owner-only.
3. **UR3.** A Member sees no link to this screen in Settings, in the rail or in a menu, and
   no line anywhere names a screen the Member cannot open.
4. **UR4.** A Member reads no other person's name, email, role, join date, sign-in state or
   access state. This is the rule the database holds today: the `tenant_members` policy
   `tenant_members_self_read` lets a person read only their own membership row.
5. **UR5.** The Owner reads the people of their own business only. Every read carries the
   `tenant_id` from the session, and `npm run check:tenant-scope` passes on it.
6. **UR6.** A pr-axis admin does not use this screen. The admin panel on the client's
   **Actions** tab stays the pr-axis tool.

## 2. The people list

1. **UR7.** The table has six columns, in this order: **Name**, **Email**, **Role**,
   **Joined**, **Last signed in**, **Access**.
2. **UR8.** **Name** is `profiles.full_name`, and the email when the name is empty.
3. **UR9.** **Email** is plain text, not a link, so a reader never leaves the screen by
   accident. D-405 is the rule that an Owner sees it and a Member does not.
4. **UR10.** **Role** reads **Owner** or **Member**. The word in the code, **Staff**, is not
   shown to a client. `roleLabel` returns it today, so a build changes that call or the
   word it returns for this page only.
5. **UR11.** **Joined** is the date of `tenant_members.created_at`, in the business's time
   zone. A missing value reads **Not recorded**.
6. **UR12.** **Last signed in** is the date and time of the person's last sign-in, in the
   business's time zone, or **Never**. The app has no read of another person's last sign-in
   today: `profiles` holds no such column and only the admin panel reads it through the
   Auth admin API. A build must add one read and name it, and it must not expose a token.
7. **UR13.** **Access** reads **Active**, **Suspended** or **Invited**. A suspended person
   reads **Suspended** even when they have never signed in. `tenantUserStatus` decides this
   today.
8. **UR14.** The Owner's row is first. The other rows follow by name. A business of one
   shows the Owner alone.
9. **UR15.** A search field filters the rows by name and email in the browser, through the
   shared search field. The empty search result reads "No one here matches that search."
10. **UR16.** A business with more than 50 people shows 50 rows and pages at 50, through the
    shared pagination. The count comes from the server.
11. **UR17.** A failed read shows the shared panel failure card with its code and this
    sentence: "The people could not be read. Reload the page. If it keeps failing, contact
    pr-axis." It never shows an empty table, because an empty table says the business has
    no people.

## 3. Invite a person

1. **UR18.** **Invite a person** sits at the top right of the screen and opens the shared
   modal. The modal asks for **Email** only. Every invite makes a **Member**; ownership
   moves with **Make Owner** on a person already in the list, so an invite can never demote
   the Owner by accident.
2. **UR19.** The press sends one email through the one invite path, `sendLoginInvite`, which
   calls Supabase Auth. It also writes one row in `tenant_invites` with the email, the role,
   the inviter and an expiry. No second mail path and no second invite writer.
3. **UR20.** No second live invite: an email that already has an open invite gets "An invite
   is already open for this email. Send it again, or wait." The unique index
   `tenant_invites_one_live_idx` is the backstop for two presses at once.
4. **UR21.** An email that is already a person at this business gets "This person is already
   in your team." The press writes nothing and sends no mail.
5. **UR22.** The invitee gets one mail with one link. The link opens the set-password page.
   When the password is set, the person lands in the business as a Member. The mail itself
   comes from the Supabase Auth template today, so its words are not this spec's copy.
6. **UR23.** The link works for 7 days, which is the default `expires_at`. A link used after
   7 days shows "This invite has expired. Ask the Owner for a new one."
7. **UR24.** An invite that is not accepted shows in a **Waiting to join** line under the
   list, with the email, the sent date and **Send again** and **Cancel**.
8. **UR25.** **Send again** makes a new link and kills the old one, because there is one live
   invite per email. **Cancel** deletes the row, and the link stops working at once. The
   confirm reads "Cancel the invite to {email}? The link will stop working."
9. **UR26.** The success toast appears only after the server confirms: "Invite sent to
   {email}. It works for 7 days." A cancel reads "The invite to {email} was cancelled."
10. **UR27.** A failed send reads "The invite was not sent. Try again." with the code in the
    admin detail and one health event. No invite row is left behind that reads as sent.
11. **UR28.** No writer for `tenant_invites` exists in the app today. The table, its unique
    index and its read and delete paths exist, and only the admin panel uses the last two. A
    build adds the writer and proves UR20 with a real second press.

## 4. Change a role

1. **UR29.** A Member's row carries **Make Owner**. The confirm reads "Make {name} the
   Owner? You will become a Member, and {name} gets the account settings and the team." The
   press is destructive, because the Owner loses access to this screen.
2. **UR30.** The promotion writes the new Owner first and the demotion of the old Owner
   second, in that order, so the business never sits with no Owner. This is the order
   `setTenantUserRole` and `transferTenantOwnership` use today.
3. **UR31.** A role change applies on the person's next request, not on their next sign-in.
   The session reads the role from the membership on every request, so a demoted person
   loses this screen at their next page load and a promoted person gains it at theirs.
4. **UR32.** A no-op reads "That person already has this role." A failed change reads "The
   role was not changed. Try again." When the promotion worked and the demotion failed, it
   reads "The new Owner was set, but the old Owner was not demoted. Reload the page and check
   the team." That last state is a defect and it is named, not hidden.
5. **UR33.** The change writes one audit row, `team.role_changed`, with the actor, the email,
   the old role and the new role. The audit log shows it under the person.
6. **UR34.** The success toast appears only after the server confirms: "{name} is now the
   Owner." A demotion says "{name} is now a Member." The toast carries no action button.
7. **UR35.** The demoted person reads no error. Their next request simply finds the screen
   gone and the settings reads locked, which is the same state as any Member.

## 5. Remove a person

1. **UR36.** **Remove** is on a Member's row only. The confirm asks the Owner to type the
   person's name, and reads "Remove {name} from {business}? They lose access at their next
   page load. Their work stays."
2. **UR37.** The membership row is deleted. The login is deleted only when this was the
   person's last business, so a person who belongs to two businesses keeps their login and
   their other business. This is what `removeTenantUser` does today.
3. **UR38.** Their work stays. Their contacts, companies, deals, notes, messages and tickets
   keep every row. No row is reassigned, and no row is deleted.
4. **UR39.** Their name on old items stays as it was recorded. A note or an audit row keeps
   the name and the id it holds today, and a person who no longer exists reads as a plain
   name, the rule DA33 of `agents/specs/deal-archive.md` already sets for the archive.
5. **UR40.** The audit trail keeps every row that names them. An audit row is never deleted,
   never edited and never rewritten to a different person.
6. **UR41.** A person removed while signed in loses access on their next request. They get
   the business chooser without this business, or the sign-in page when it was their only
   business. A page already open shows the shared failure with "You no longer have access to
   this business. Ask the Owner if you need it back." That sentence is new copy and it waits
   for riv.
7. **UR42.** A failed remove reads "The person was not removed. Try again." and writes one
   health event. A remove that deleted the membership but not the login reads "The person
   was removed, but their login was not deleted. Contact pr-axis." and is a defect.
8. **UR43.** The success toast appears only after the server confirms: "{name} was removed
   from {business}. Their work stays." There is no Undo, because a removal is not reversible
   from this screen.

## 6. The last Owner rule

1. **UR44.** A business always has one Owner. The screen never offers a press that would
   leave none.
2. **UR45.** The Owner's own row carries no **Remove**, no **Make Member** and no
   **Suspend**. Each press is off, with the reason under the row: "A business always needs
   one Owner. Make someone else the Owner first."
3. **UR46.** A stale page that still offers a press gets the same sentence in a toast, and
   the server refuses the write. The codes are `CRM_CANNOT_REMOVE_OWNER`,
   `CRM_CANNOT_DEMOTE_LAST_ADMIN` and `CRM_CANNOT_SUSPEND_OWNER` today.
4. **UR47.** The database does not hold the rule as a constraint today. One Owner is a rule
   of the write path, not of the schema. A build may add a check in one function and must
   name it, and the two-write order stays either way.

## 7. What a Member never sees

1. **UR48.** A Member never sees this screen, a link to it, the people count, an invite, a
   role word for another person, or another person's email. UR4 is the database side of
   this rule, and UR3 is the screen side.
2. **UR49.** A Member reads their own role in one place only, the account area: "You are a
   Member of {business}." The app has no such line today, and this copy is new.
3. **UR50.** No sentence in the app tells a Member that a team screen exists, so a Member
   never asks for a press that cannot work for them.

## 8. The business limit and a business of one

1. **UR51.** A business of one shows, under the list, the heading **You are the only person
   here** and the line "Invite someone when you need a second pair of hands. They get their
   own sign-in and they cannot see your settings."
2. **UR52.** People count against the seat count of the plan. No seat count exists in the
   code today: `lib/plans.ts` names the two plans and holds no number of people. A build
   adds the count in one place and reads it here.
3. **UR53.** An open invite counts against the seat count, so a full team cannot hold extra
   invites.
4. **UR54.** At the limit, **Invite a person** is off, with the line "Your plan covers {n}
   people. Remove someone, or ask pr-axis to raise the plan." A toast is not enough, because
   the press is off before the press.
5. **UR55.** When the seat count cannot be read, the press is off with "We could not check
   your plan. Reload the page." A failed read never opens the door.

## 9. What is not built today

1. No route. There is no `app/(client)/settings/users` page, no link in Settings and no
   entry in the rail.
2. No owner read of the people. `tenant_members` lets a person read their own row only, so
   the Owner cannot list the team even if the page existed. A read for the Owner, scoped by
   the session's `tenant_id`, is the first build step.
3. No client invite path. Nothing in the client app writes `tenant_invites`, and
   `sendLoginInvite` is reached only from the admin app today.
4. No client role change, suspend, unsuspend or remove. Only the admin panel writes those
   today, and it refuses the Owner with the codes in UR46.
5. No last sign-in read for the people list. The admin panel reads it through the Auth admin
   API, and the client app has no such read.
6. No seat count and no plan limit on people.
7. No copy for a person removed while signed in, and no such line in the failure set.
8. No help article. The client help has no article for the team screen, and
   `agents/specs/admin-help.md` records the same gap for the admin side.

## 10. The proof a build must give

1. A browser check as a Member: `/settings/users` answers 404, and no Users link shows.
2. A browser check as the Owner: the list shows the Owner alone for a business of one, with
   the empty line of UR51.
3. An invite to a fresh address on a dev business: one mail, one `tenant_invites` row, and a
   second press to the same address shows UR20 and writes nothing.
4. A promotion on a two-person dev business: the new Owner reaches the screen on the next
   request, the old Owner gets 404 on the next request, and one audit row names both.
5. A removal on a two-person dev business: the removed person gets the chooser or the sign-in
   page, every contact and note of theirs still reads, and the audit log keeps their rows.
6. The last Owner presses in UR45 are off, and a fixed button name proves the server still
   refuses each one.
7. `npm run check:help`, `npm run check:decisions`, `npm run check:tenant-scope` and
   `npm run typecheck` exit 0.
