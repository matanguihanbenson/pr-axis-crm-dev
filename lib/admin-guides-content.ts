/**
 * The admin help content. It is a separate file from the client help on
 * purpose: a client address must never reach an admin article, and the other
 * way round. The types are shared, the articles are not.
 *
 * The rule in every article that touches a tenant's records: an admin reads one
 * client at a time, and never opens a client's private records as that client.
 * A data problem is a call to support.
 */

import type {
  HelpArticle,
  HelpShot,
  HelpStep,
  HelpTreeArticle,
  HelpTreeSection,
  HelpTreeTopic,
  HelpTopic,
  NotBuiltExemption,
} from "./guides-content";
import type { HelpSearchEntry } from "@/features/help/search";

export type AdminHelpArticle = HelpArticle;
export type AdminHelpTopic = HelpTopic;

export const ADMIN_INTENTIONAL_NOT_BUILT: NotBuiltExemption[] = [];

export const ADMIN_TOPICS: readonly HelpTopic[] = [
  {
    id: "clients",
    title: "Clients",
    summary: "The tenant list, one client and its tabs, the audit log, and deleted records.",
  },
  {
    id: "onboarding",
    title: "Onboarding",
    summary: "Add a client, then review what the client sent.",
  },
  {
    id: "reports",
    title: "Reports",
    summary: "Platform totals for money, recurring revenue, plan changes, churn, failed payments, and slots.",
  },
  {
    id: "system",
    title: "System",
    summary: "The modules, the run charts, and the provider setup.",
  },
  {
    id: "account",
    title: "Your account",
    summary: "The admin inbox, unmatched replies, your profile and password, and the second step.",
  },
] as const;

export const ADMIN_ARTICLES: readonly AdminHelpArticle[] = [
  {
    topic: "clients",
    slug: "the-client-list",
    section: "Every day",
    title: "The Clients list",
    answer:
      "The Clients page lists every client business on the platform. You read one client at a time, and you never open a client's private records as that client. For a data problem, call pr-axis support.",
    steps: [
      {
        text: "Open **Clients**. The two tabs at the top count the list: **Clients** and **Offboarded**.",
        see: "A count beside each tab, then four totals: **Total clients**, **Active**, **Paused**, and **Needs attention**.",
      },
      {
        text: "Type a business name in **Search clients** to narrow the list, or pick a value in **Status**, **Plan**, **Provider**, **Health**, **A2P**, or **Module**.",
        see: "The list changes as you pick, and the heading above it names the filter in use.",
      },
      {
        text: "Press **Export** to download the list as it stands, with the same filters.",
      },
      {
        text: "Press **Add client** when a new business signs. The form is the next article.",
      },
    ],
    ifThisDoesNotWork: [
      "A client you expect is not in the list. Clear the six filters, because one of them can hide it.",
      "The list is empty. The page says so in one line; call pr-axis support with the business name.",
      "For a data problem, call pr-axis support. Do not open the client's records to answer it yourself.",
    ],
    whatHappensNext:
      "Pick a client row to open that client. The detail page holds eight tabs, and the next article reads them.",
    related: ["clients/one-client", "onboarding/add-a-client"],
    shots: [
      {
        step: 1,
        width: 1440,
        src: "/help/clients/the-client-list/step-1-1440.png",
        alt: "The Clients page: the two tabs, the four totals, the search field, and the six filters.",
      },
      {
        step: 1,
        width: 390,
        src: "/help/clients/the-client-list/step-1-390.png",
        alt: "The Clients page on a phone: the tabs, the totals, and the search field.",
      },
      {
        step: 2,
        width: 1440,
        src: "/help/clients/the-client-list/step-2-1440.png",
        alt: "The search field holding Admin bookings, with two matching rows and the button reading Export (2).",
      },
      {
        step: 2,
        width: 390,
        src: "/help/clients/the-client-list/step-2-390.png",
        alt: "The same search on a phone, with the two matching rows under it.",
      },
      {
        step: 3,
        width: 1440,
        src: "/help/clients/the-client-list/step-3-1440.png",
        alt: "The unfiltered list with Export (30) above the business rows and their staff columns.",
      },
      {
        step: 3,
        width: 390,
        src: "/help/clients/the-client-list/step-3-390.png",
        alt: "The unfiltered list on a phone, with Export above the rows.",
      },
      {
        step: 4,
        width: 1440,
        src: "/help/clients/the-client-list/step-4-1440.png",
        alt: "The Add client form: the business, contact, and plan sections.",
      },
      {
        step: 4,
        width: 390,
        src: "/help/clients/the-client-list/step-4-390.png",
        alt: "The Add client form on a phone, starting with the business fields.",
      },
    ],
    source: "agents/specs/admin-help.md, article 1; app/(admin)/admin/clients/page.tsx",
    labels: [
      "Clients",
      "Offboarded",
      "Total clients",
      "Active",
      "Paused",
      "Needs attention",
      "Search clients",
      "Status",
      "Plan",
      "Provider",
      "Health",
      "Module",
      "Export",
      "Add client",
    ],
    routes: ["/admin/clients"],
  },
  {
    topic: "clients",
    slug: "one-client",
    section: "Every day",
    title: "One client and its tabs",
    answer:
      "A client page holds eight tabs: Overview, Onboarding, Review, Modules, Bookings, Activity, Actions, and Danger zone. Each tab answers one question about that client. You read one client at a time.",
    steps: [
      {
        text: "Open **Overview**. It shows the **Health** card: the last heartbeat, the messages sent and failed in 24 hours, the run charts, and open errors.",
        see: "A run window picker with **Hourly**, **Daily**, **Weekly**, **Monthly**, and **Yearly**.",
      },
      {
        text: "Open **Onboarding** to see what the client filled in, and **Client details** for the company, contact, and the look of the client's app.",
      },
      {
        text: "Open **Modules** to see which parts are on for this client, and **Bookings** for this week's count of visits, by status. The counts show no customer and no appointment title.",
      },
      {
        text: "Open **Activity** for the recent work, and **Actions** for the support actions on the owner account and on sign-in. A client who wants their data asks on a support call, and you send it from the client's own account.",
        see: "On **Actions**, **Resend a failed message** opens the resend dialog. Resend goes once per failed message. If you press Resend twice, the second press says This message has already gone. and sends nothing. Read [[clients/resend-a-failed-message]] for the full steps.",
      },
      {
        text: "Open **Danger zone** only when the client must pause or leave. Press **Pause** on the header to stop the client's messages.",
      },
    ],
    ifThisDoesNotWork: [
      "A card says **No open errors** and the client still reports a problem. Ask the client for the reference on their screen and call pr-axis support with it.",
      "You cannot open the client's app. Press **Open the client's app** from the header; if it fails, call pr-axis support.",
      "For a data problem, call pr-axis support. Do not read the tenant's records on the client's behalf.",
    ],
    whatHappensNext:
      "When a client is ready to go live, open the **Review** tab. The next article covers the review, and the audit log follows it.",
    related: ["clients/the-review-tab", "clients/the-audit-log", "clients/resend-a-failed-message"],
    shots: [
      {
        step: 1,
        width: 1440,
        src: "/help/clients/one-client/step-1-1440.png",
        alt: "One client's page: the header, the eight tabs, and the Health card.",
      },
      {
        step: 1,
        width: 390,
        src: "/help/clients/one-client/step-1-390.png",
        alt: "The same client's page on a phone: the header, the tabs, and the Health card.",
      },
      {
        step: 2,
        width: 1440,
        src: "/help/clients/one-client/step-2-1440.png",
        alt: "The Onboarding tab: the status, the onboarding link, and the access code line.",
      },
      {
        step: 2,
        width: 390,
        src: "/help/clients/one-client/step-2-390.png",
        alt: "The Onboarding tab on a phone: the status and the onboarding link.",
      },
      {
        step: 3,
        width: 1440,
        src: "/help/clients/one-client/step-3-1440.png",
        alt: "The Modules tab: each module with its switch for this client.",
      },
      {
        step: 3,
        width: 390,
        src: "/help/clients/one-client/step-3-390.png",
        alt: "The Modules tab on a phone: the module rows and their switches.",
      },
      {
        step: 4,
        width: 1440,
        src: "/help/clients/one-client/step-4-1440.png",
        alt: "The Activity tab with its empty state.",
      },
      {
        step: 4,
        width: 390,
        src: "/help/clients/one-client/step-4-390.png",
        alt: "The Activity tab on a phone with its empty state.",
      },
      {
        step: 5,
        width: 1440,
        src: "/help/clients/one-client/step-5-1440.png",
        alt: "The Danger zone tab: the pause and removal actions.",
      },
      {
        step: 5,
        width: 390,
        src: "/help/clients/one-client/step-5-390.png",
        alt: "The Danger zone tab on a phone with its actions.",
      },
    ],
    source: "agents/specs/admin-help.md, article 2; app/(admin)/admin/clients/[tenantId]; components/admin/clients/admin-actions/AutomationsGroup.tsx; app/(admin)/admin/clients/actions.ts",
    labels: [
      "Resend a failed message",
      "Resend",
      "This message has already gone.",
      "Overview",
      "Onboarding",
      "Review",
      "Modules",
      "Bookings",
      "Activity",
      "Actions",
      "Danger zone",
      "Health",
      "Last heartbeat",
      "Open errors",
      "Hourly",
      "Daily",
      "Weekly",
      "Monthly",
      "Yearly",
      "Pause",
      "Client details",
    ],
    routes: ["/admin/clients"],
  },
  {
    topic: "clients",
    slug: "the-audit-log",
    section: "Every day",
    title: "A client's audit log",
    answer:
      "The audit log lists every action on one client, by an admin or by the client, newest first. You read it to answer what happened, and you do not change a client's data from it.",
    steps: [
      {
        text: "Open the client, then press **Audit log** in the header beside **Back to the client**.",
      },
      {
        text: "Narrow the list with **Action**, **Actor**, **From**, and **To**, then press **Clear** to remove the filters.",
        see: "One row for each entry, with the action, the actor, and the time.",
      },
      {
        text: "Read the page count under the list. **Page 1 of 1, 0 entries** means the filters match nothing.",
      },
    ],
    ifThisDoesNotWork: [
      "The list is empty. Clear the four filters first, because **Actor** can hide every entry.",
      "You need an entry older than the page. Move through the pages under the list.",
      "For a data problem, call pr-axis support with the entry and the time. Do not act on the client's records yourself.",
    ],
    whatHappensNext:
      "The platform-wide audit sits in **System**. The next article covers **Deleted records**, the other tab under a client.",
    related: ["clients/deleted-records", "system/the-system-page"],
    shots: [
      [1, "The audit log with two entries, each with the time, the action, the actor and the target."] as const,
      [2, "The Action filter holding record, with the two entries below it."] as const,
      [3, "The same list with the page count under it."] as const,
    ].flatMap(([step, alt]) => [
      { step, width: 1440, src: `/help/clients/the-audit-log/step-${step}-1440.png`, alt },
      { step, width: 390, src: `/help/clients/the-audit-log/step-${step}-390.png`, alt },
    ]),
    source: "agents/specs/admin-help.md, article 3; app/(admin)/admin/clients/[tenantId]/audit-log",
    labels: ["Audit log", "Back to the client", "Action", "Actor", "From", "To", "Clear"],
    routes: ["/admin/clients"],
  },
  {
    topic: "clients",
    slug: "deleted-records",
    section: "Every day",
    title: "Deleted records",
    answer:
      "Deleted records counts the records deleted for one client in the last 30 days, by type: contacts, notes, appointments and forms. It keeps no record content, so you never read a deleted row as the client. The client restores a record from its own Trash.",
    steps: [
      {
        text: "Open the client, then press **View deleted records** in the **Data** panel on the **Actions** tab.",
        see: "A card with the count for the last 30 days, by type, such as 2 contacts and 1 appointment.",
      },
      {
        text: "Read the count for each type. A type with no deletion is not listed, and the numbers hold no name, no note and no time.",
      },
      {
        text: "Tell the client to open **Trash** in their own account and restore the record there. The count drops when they restore it.",
      },
    ],
    ifThisDoesNotWork: [
      "The page says **No deleted records**. Nothing was deleted for this client in the last 30 days.",
      "The count is lower than the client expects. A restored record leaves the count, and so does a deletion older than 30 days.",
      "For a data problem, call pr-axis support. Do not read the deleted rows as the client.",
    ],
    whatHappensNext:
      "The **Data** panel holds the data actions for a client: import contacts, merge duplicate contacts, and delete a customer's data. Read [[clients/data-actions]] before you use one. The **Danger zone** tab holds the pause and the offboarding.",
    related: ["clients/the-audit-log", "clients/one-client", "clients/data-actions"],
    shots: [
      [1, "The Deleted records page for one client, with its count line under the page title."] as const,
      [2, "The count line: 2 contacts, 1 note and 1 appointment were deleted in the last 30 days."] as const,
      [3, "The second line of the card, which says the content is not kept for staff and the client restores from its own Trash."] as const,
    ].flatMap(([step, alt]) => [
      { step, width: 1440, src: `/help/clients/deleted-records/step-${step}-1440.png`, alt },
      { step, width: 390, src: `/help/clients/deleted-records/step-${step}-390.png`, alt },
    ]),
    source: "agents/specs/admin-help.md, article 4; app/(admin)/admin/clients/[tenantId]/deleted",
    labels: ["Deleted records", "View deleted records", "Appointment", "Danger zone", "Data"],
    routes: ["/admin/clients"],
  },
  {
    topic: "clients",
    slug: "data-actions",
    section: "Operations",
    title: "Data actions on a client",
    answer:
      "The **Data** panel on the **Actions** tab holds three actions on a client's records: **Import contacts**, **Merge duplicate contacts**, and **Delete a customer's data**. Staff cannot list, download, or read a client's customers. A data problem is a call to pr-axis support.",
    steps: [
      {
        text: "Open the client, then **Actions**. In the **Data** panel, read the line that says staff cannot download a client's data. Choose the action you need: **Import contacts**, **Merge duplicate contacts**, or **Delete a customer's data**.",
        see: "A dialog opens for the action. **View deleted records** opens the deleted count for the client, and **Duplicate setup** copies the client's setup to a new client.",
      },
      {
        text: "To import contacts, press **Import contacts**. In the first step, press **Download template** if you need the heading row, then choose a CSV file in **CSV file**.",
        see: "The file needs one heading row, then up to 500 contacts, and 2 MB maximum. A file over 2 MB says **The file is over 2 MB. Split it and import it in parts.** A file with no rows says **The file has no contact rows under its heading.**",
      },
      {
        text: "Map each column in **Maps to** to **Name**, **Email**, **Phone**, **Notes**, or **Do not import**. **Name** is required. Press **Preview**.",
        see: "The button reads **Checking** while the file is checked. The preview shows the row count, the count that will be imported, and the skipped rows by row number and plain reason. It never shows a name, email, phone, or company.",
      },
      {
        text: "Read **Skipped rows** if any, then press the **Import** button with the ready count, such as **Import 3 contacts**. Press **Back** to change the mapping.",
        see: "The button reads **Importing** while the rows are saved. A row is skipped when it has no name, an email that cannot be read, a duplicate email or phone in the file, or an email or phone already on another contact. A race match is skipped as already on the list.",
      },
      {
        text: "Read the result sentence and press **Done**. If rows were skipped, press **Download skipped rows** to get the row numbers and reasons as a CSV file.",
        see: "A sentence such as **3 rows imported. 2 skipped: 1 had no name, 1 had an email already on your list.** The toast reads **Contacts imported** and the imported and skipped counts. Each imported row becomes a lead with one card, like any intake. The audit log records **Contacts imported**.",
      },
      {
        text: "To merge duplicate contacts, press **Merge duplicate contacts**. Type the full email address or phone number in **Email address or phone number of the record to keep**, then press **Find**.",
        see: "The screen shows only the count of messages and appointments for that record. A miss says **No customer matches that email address or phone number.**",
      },
      {
        text: "Type the duplicate's full email address or phone number in **Email address or phone number of the record to merge in**, then press **Find**.",
        see: "The same count line appears. If both sides are the same record, the dialog says **Pick two different contacts.** and **Merge contacts** stays disabled.",
      },
      {
        text: "Press **Merge contacts**, then read the toast and the refreshed page.",
        see: "The toast reads **Contacts merged** and **The duplicate contact was merged into the one you kept.** The kept record takes the duplicate's messages, appointments, and form submissions. The duplicate is soft deleted and can be restored from deleted records, but a restore does not move the messages and appointments back. The audit log records the merge.",
      },
      {
        text: "To delete a customer's data, press **Delete a customer's data**. Type the full email address or phone number in **Customer email address or phone number**, then press **Delete customer data**.",
        see: "The dialog says **This deletes the customer and everything about them, including their messages, appointments, and form submissions. This cannot be undone.** The panel does not list or show any customer. A miss says **No customer matches that email address or phone number.**",
      },
      {
        text: "Read the toast and the refreshed page after the delete.",
        see: "The toast reads **Customer data deleted** and **The customer and their data were deleted.** The contact row, messages, appointments, and form submissions are hard deleted, including rows already soft deleted for that contact. This cannot be undone and the record cannot be restored from deleted records. The audit log records the delete.",
      },
    ],
    ifThisDoesNotWork: [
      "For import, check that the file has a heading row, at least one contact row, a column mapped to **Name**, no more than 500 rows, and a size of 2 MB or less.",
      "For merge or delete, check that you typed the full email address or phone number the customer gave. The panel never lists customers, so a partial value finds nothing.",
      "If an action refuses, read the line in the dialog. The dialog stays open, no rows change, and the toast names the action and the reason.",
      "For a data problem not covered by these actions, call pr-axis support. Do not open the client's records as the client.",
    ],
    whatHappensNext:
      "Every import, merge, and delete writes an entry to the client's audit log. Read [[clients/the-audit-log]] to check the entry. To read deleted counts or restore a soft-deleted record, the client uses Trash and you read [[clients/deleted-records]]. For a failed message, read [[clients/resend-a-failed-message]].",
    related: ["clients/deleted-records", "clients/the-audit-log", "clients/resend-a-failed-message"],
    source:
      "app/(admin)/admin/clients/actions.ts; components/admin/clients/admin-actions/DataGroup.tsx; components/admin/clients/admin-actions/ImportContactsDialog.tsx; components/admin/clients/admin-actions/MergeContactsDialog.tsx; components/admin/clients/admin-actions/DeleteCustomerDialog.tsx; lib/contact-import.ts; lib/db/admin-contacts.ts; supabase/migrations/20261128000400_admin_data_integrations.sql",
    labels: [
      "Actions",
      "Data",
      "Import, merge, or delete the client's records.",
      "Import contacts",
      "Merge duplicate contacts",
      "Delete a customer's data",
      "View deleted records",
      "Duplicate setup",
      "Download template",
      "CSV file",
      "Maps to",
      "Name",
      "Email",
      "Phone",
      "Notes",
      "Do not import",
      "Preview",
      "Checking",
      "Importing",
      "Back",
      "Done",
      "Download skipped rows",
      "Skipped rows",
      "The file is over 2 MB. Split it and import it in parts.",
      "The file has no contact rows under its heading.",
      "The file is checked by row number only. No name, email, phone or company is shown here.",
      "Contacts imported",
      "Keep this record",
      "Merge this record in",
      "Email address or phone number of the record to keep",
      "Email address or phone number of the record to merge in",
      "Find",
      "No customer matches that email address or phone number.",
      "Pick two different contacts.",
      "Cancel",
      "Merge contacts",
      "Merging",
      "Contacts merged",
      "The duplicate contact was merged into the one you kept.",
      "Customer email address or phone number",
      "Delete customer data",
      "Deleting",
      "This deletes the customer and everything about them, including their messages, appointments, and form submissions. This cannot be undone.",
      "Customer data deleted",
      "The customer and their data were deleted.",
    ],
    routes: ["/admin/clients"],
  },
  {
    topic: "clients",
    slug: "resend-a-failed-message",
    section: "Operations",
    title: "Resend a failed message",
    answer:
      "**Resend a failed message** sends the same text to the same lead on the same channel after a failed or bounced send. Open the **Automations** panel on the **Actions** tab, pick a failed message, and press **Resend**. The screen shows only the channel, the failed time, and the status, never the body or the recipient.",
    steps: [
      {
        text: "Open the client, then **Actions**. In the **Automations** panel, press **Resend a failed message**.",
        see: "The **Resend a failed message** dialog opens and lists failed sends from the last 7 days for this client, newest first. Each row shows the failed time, **SMS** or **Email**, and the last status.",
      },
      {
        text: "Pick a row. Press **Cancel** to close the dialog without sending.",
        see: "The first row is selected by default. The dialog names the channel and the failed time, and says **Resend the same message? The body and the recipient are not shown.**",
      },
      {
        text: "Press **Resend**.",
        see: "The dialog closes and the toast reads **Message resent** with the channel: **Sent by SMS.** or **Sent by Email.** The audit log records the resend. The client's Messages page gets a new row for the resend, and the original failed row stays in the client's records.",
      },
      {
        text: "Open the dialog again if you need to see whether another failed row can be resent.",
        see: "If the message cannot be sent, the dialog stays open and shows the reason. If the send fails at the provider, a new failed row is saved and the audit log records the failed resend.",
      },
    ],
    ifThisDoesNotWork: [
      "The dialog says **No failed messages in the last 7 days.** There is nothing to resend in that window. Sent and delivered messages cannot be resent from here.",
      "A second press on a message that was already resent reads **This message has already gone.** Nothing else is sent. Each failed message goes once.",
      "The dialog says **This lead has no phone number on file.** or **This lead has no email address on file.** Add the missing contact detail in the client's settings before you try again.",
      "The dialog says **This client has no sending number yet. Add one in their settings first.** or **This client has no sending email yet. Add one in their settings first.**, or the client has no saved provider credential. Fix the client's sending setup first.",
      "The dialog says **Only a failed or bounced message can be resent.** or **That message has no lead to send to.** Choose another row. A message with no lead, or one that was not failed, cannot be resent.",
    ],
    whatHappensNext:
      "Read the client's audit log to see the resend entry. For other operations on the client, read [[clients/one-client]]. For the Data panel on the same tab, read [[clients/data-actions]].",
    related: ["clients/one-client", "clients/data-actions", "clients/the-audit-log"],
    source:
      "app/(admin)/admin/clients/actions.ts; components/admin/clients/admin-actions/AutomationsGroup.tsx; lib/db/messages.ts; lib/db/mail-outbox.ts; lib/toast.ts",
    labels: [
      "Actions",
      "Automations",
      "Resend a failed message",
      "Loading failed messages.",
      "No failed messages in the last 7 days.",
      "SMS",
      "Email",
      "Failed",
      "Last status",
      "Cancel",
      "Resend",
      "Resend the same message? The body and the recipient are not shown.",
      "This message has already gone.",
      "Only a failed or bounced message can be resent.",
      "That message has no lead to send to.",
      "This lead has no phone number on file.",
      "This lead has no email address on file.",
      "This client has no sending number yet. Add one in their settings first.",
      "This client has no sending email yet. Add one in their settings first.",
      "This client has no Resend credential saved.",
      "Message resent",
    ],
    routes: ["/admin/clients"],
  },
  {
    topic: "clients",
    slug: "the-review-tab",
    section: "Onboarding",
    title: "The review tab",
    answer:
      "The Review tab is where you check a tenant and then approve it or send it back. It also holds the review link and the client preview link. Read one client at a time, and never open the client's records as the client.",
    steps: [
      {
        text: "Open the client, then **Review**. Read the sections the client filled in, from **Services** down.",
        see: "Two buttons on the card: **Approve** and **Request changes**.",
      },
      {
        text: "Copy the **Review link** and open it to see the tenant as it will look live. The link is for you only, and the client does not see it.",
      },
      {
        text: "Press **Approve** when the details are right. If a detail is wrong, press **Request changes** and say which one.",
        see: "The client's status moves, and the card names the new state.",
      },
      {
        text: "Use **Client preview** when you must show the app with sample data. It never shows real customer data.",
      },
    ],
    ifThisDoesNotWork: [
      "The page says **The client has not submitted onboarding yet**. Nothing is ready to review; ask the client to send it.",
      "**Request changes** does not reach the client. Check the client's contact email on **Client details**, then call pr-axis support.",
      "For a data problem, call pr-axis support. Do not answer by reading the tenant's records for the client.",
    ],
    whatHappensNext:
      "An approval writes an audit entry and moves the client towards live. Read the audit log after a review.",
    related: ["clients/the-audit-log", "onboarding/add-a-client"],
    shots: [
      [1, "The Review tab: the Review link card, the buttons, the Client preview card, and the Services card."] as const,
      [2, "The Review link card: the link, Copy link and Open, and the line that says the link is for you only."] as const,
      [3, "The two buttons: Approve Admin bookings QA a and Request changes."] as const,
      [4, "The Client preview card: the preview link switch, Regenerate link, and the sample data line."] as const,
    ].flatMap(([step, alt]) => [
      { step, width: 1440, src: `/help/clients/the-review-tab/step-${step}-1440.png`, alt },
      { step, width: 390, src: `/help/clients/the-review-tab/step-${step}-390.png`, alt },
    ]),
    source: "agents/specs/admin-help.md, article 5; app/(admin)/admin/clients/[tenantId]?tab=review",
    labels: [
      "Review",
      "Review link",
      "Copy link",
      "Approve",
      "Request changes",
      "Client preview",
      "Services",
    ],
    routes: ["/admin/clients"],
  },
  {
    topic: "onboarding",
    slug: "add-a-client",
    section: "Onboarding",
    title: "Add client",
    answer:
      "Add client creates a tenant and then sends the client their onboarding link. Fill the business, the contact, and the plan, then save. A new client is not live until the review passes.",
    steps: [
      {
        text: "Open **Clients**, then press **Add client**.",
      },
      {
        text: "Fill **Business name**, **Business address**, and **Timezone**. The address can be added later, and the time zone sets the client's clock.",
      },
      {
        text: "Fill **Contact name** and **Contact email**. Add **Contact phone** with its country code, because the client needs a way back in.",
      },
      {
        text: "Pick a **Plan**. The default modules are checked: **Contacts, pipeline, and dashboard** is always on, and the add-ons can wait.",
      },
      {
        text: "Save the form, then press **Cancel** only if you must leave without a client.",
        see: "The client opens on its own page, and the onboarding link sits on the header.",
      },
    ],
    ifThisDoesNotWork: [
      "The save refuses the email. Check the address for a typo; one email opens one client account.",
      "The time zone looks wrong. Pick the city the client works in, not your own.",
      "For a data problem, call pr-axis support. Do not fill the client's records for them.",
    ],
    whatHappensNext:
      "Send the onboarding link to the contact. The client fills it in, and the **Review** tab takes over.",
    related: ["clients/the-review-tab", "clients/the-client-list"],
    source: "agents/specs/admin-help.md, article 6; app/(admin)/admin/clients/new",
    labels: [
      "Add client",
      "Business name",
      "Business address",
      "Timezone",
      "Contact name",
      "Contact email",
      "Contact phone",
      "Plan",
      "Modules",
      "Cancel",
      "CRM System",
    ],
    routes: ["/admin/clients/new"],
  },
  {
    topic: "system",
    slug: "the-system-page",
    section: "Platform",
    title: "System and provider setup",
    answer:
      "System holds the platform itself: the modules, the platform audit log, the settings, the payment methods, and the provider setup. Use it to see whether a part is healthy and what it is doing for every client.",
    steps: [
      {
        text: "Open **System**. The tabs are **Modules**, **Audit log**, **Settings**, **Payments**, and **Providers**. Open **Payments** to manage payment methods and failed-payment grace.",
        see: "**Payment methods** shows **Polar** and **PayMongo**, one switch for each. A method that is off does not appear to clients. **PayMongo** stays off until live keys from a registered business are in place. The card **Checkout providers** says **Polar starts on. PayMongo starts off until live keys exist.** Under it, **Failed payment grace** lists accounts whose payment failed. Such an account keeps full access for 7 days, then drops to **Starter** rules. Its data stays readable. When no account failed, read **No accounts are in a failed-payment grace period.**",
      },
      {
        text: "On **Modules**, read one card per module: its features, its tenants, and its run chart. Pick a run window with **Hourly**, **Daily**, **Weekly**, **Monthly**, or **Yearly**.",
        see: "The chart refreshes every 15 seconds, and each bar counts **Successful**, **Failed**, and **Slow (60s+)** runs.",
      },
      {
        text: "Press a module card to open that module, where its switches and its run chart sit side by side.",
      },
      {
        text: "Open **Provider setup** for the steps that create the Google app, the Meta app, and the other provider apps. Paste each value into **System**, **Settings**, **Provider apps**.",
      },
      {
        text: "Read **Audit log** in System for actions across the platform, not for one client.",
      },
    ],
    ifThisDoesNotWork: [
      "A module shows **No runs**. The window is wider than the runs the module has; pick **Yearly**.",
      "A provider test fails. Recheck the redirect URI and the client secret in the provider console, then test again.",
      "For a data problem inside one client, call pr-axis support. Do not read that tenant's records for the client.",
    ],
    whatHappensNext:
      "When a module is off for a client, turn it on in that client's **Modules** tab. A platform switch here does not change one client on its own.",
    related: ["clients/one-client", "account/the-admin-inbox"],
    shots: [
      {
        step: 1,
        width: 1440,
        src: "/help/system/the-system-page/step-1-1440.png",
        alt: "The System page: the five tabs, the run window, and the module cards.",
      },
      {
        step: 1,
        width: 390,
        src: "/help/system/the-system-page/step-1-390.png",
        alt: "The System page on a phone: the tabs and the first module card.",
      },
      {
        step: 2,
        width: 1440,
        src: "/help/system/the-system-page/step-2-1440.png",
        alt: "A module card: its features, its tenants, and its run chart beside the switches.",
      },
      {
        step: 2,
        width: 390,
        src: "/help/system/the-system-page/step-2-390.png",
        alt: "The same module card on a phone with its run chart and switches.",
      },
      {
        step: 3,
        width: 1440,
        src: "/help/system/the-system-page/step-3-1440.png",
        alt: "One module's page: its switches and its run chart.",
      },
      {
        step: 3,
        width: 390,
        src: "/help/system/the-system-page/step-3-390.png",
        alt: "One module's page on a phone with its switches.",
      },
      {
        step: 4,
        width: 1440,
        src: "/help/system/the-system-page/step-4-1440.png",
        alt: "Provider setup: the Google steps and the redirect URI to copy.",
      },
      {
        step: 4,
        width: 390,
        src: "/help/system/the-system-page/step-4-390.png",
        alt: "Provider setup on a phone, starting with the Google app steps.",
      },
      {
        step: 5,
        width: 1440,
        src: "/help/system/the-system-page/step-5-1440.png",
        alt: "The System audit log: the platform actions with their actor and target.",
      },
      {
        step: 5,
        width: 390,
        src: "/help/system/the-system-page/step-5-390.png",
        alt: "The System audit log on a phone with its first entries.",
      },
    ],
    source: "agents/specs/admin-help.md, article 7; app/(admin)/admin/system",
    labels: [
      "System",
      "Modules",
      "Audit log",
      "Settings",
      "Payments",
      "Payment methods",
      "Checkout providers",
      "Polar",
      "PayMongo",
      "Polar starts on. PayMongo starts off until live keys exist.",
      "Failed payment grace",
      "Accounts in grace",
      "Starter",
      "No accounts are in a failed-payment grace period.",
      "Providers",
      "Provider setup",
      "Hourly",
      "Daily",
      "Weekly",
      "Monthly",
      "Yearly",
      "Successful",
      "Failed",
      "Search modules",
      "Always on",
    ],
    routes: ["/admin/system", "/admin/system/provider-setup"],
  },
  {
    topic: "account",
    slug: "the-admin-inbox",
    section: "Every day",
    title: "The admin inbox",
    answer:
      "The admin inbox holds the platform notices and the messages that need a staff decision. Each row opens one notice, and the list keeps its own state per account.",
    steps: [
      {
        text: "Press the bell in the header, or open **Notifications**.",
        see: "Four tabs: **All**, **Decisions**, **Email**, and **Notifications**.",
      },
      {
        text: "Narrow the list with **Snoozed**, **Done**, **Archived**, **Search notifications**, **Source**, and **Unread only**.",
      },
      {
        text: "Open a notice, such as **System issue: CRM_DATA_FAILED**. The detail names the code, the page, and the time.",
      },
      {
        text: "Press **Move to archive** when the notice is handled, so the next person sees only open work.",
      },
    ],
    ifThisDoesNotWork: [
      "A notice repeats. The same failure writes a new row each time; open the newest and read its detail.",
      "The list is empty. **Unread only** or a **Source** value can hide every row; clear both.",
      "For a data problem, call pr-axis support with the code and the time. Do not open the client's records yourself.",
    ],
    whatHappensNext:
      "A system issue sends you to the client or the module named in the detail. The audit log shows the action that came before it.",
    related: ["clients/the-audit-log", "system/the-system-page"],
    shots: [
      [1, "The admin inbox: the tabs, the filters, and the notices, newest first."] as const,
      [2, "The filter controls: Snoozed, Done, Archived, the search field, Source and Unread only."] as const,
      [3, "A notice opened: its detail on the right, with Open, Mark as unread, Snooze and Move to archive."] as const,
      [4, "The list with the read test notice shown lighter than the unread ones."] as const,
    ].flatMap(([step, alt]) => [
      { step, width: 1440, src: `/help/account/the-admin-inbox/step-${step}-1440.png`, alt },
      { step, width: 390, src: `/help/account/the-admin-inbox/step-${step}-390.png`, alt },
    ]),
    source: "agents/specs/admin-help.md, article 8; app/(admin)/admin/notifications",
    labels: [
      "Notifications",
      "All",
      "Decisions",
      "Email",
      "Snoozed",
      "Done",
      "Archived",
      "Search notifications",
      "Source",
      "Unread only",
    ],
    routes: ["/admin/notifications"],
  },
  {
    topic: "account",
    slug: "unmatched-replies",
    section: "Replies",
    title: "Unmatched replies",
    answer:
      "These are inbound email replies that could not be matched to a business, so no client can see them. The recipient address did not name a business, or the sender email was not a contact in that business. The reply body is plain text only and links in it are never run.",
    steps: [
      {
        text: "Open **Replies** in the admin menu.",
        see: "The **Replies** page with **Inbound email replies that could not be matched to a business.** under the title. When none is waiting, the page reads **No unmatched replies.**",
      },
      {
        text: "Read each card. It shows **This reply could not be matched to a business.**, the sender, the recipient, the subject, the reply text, and the time.",
        see: "The sender line names who sent the reply and the address it went to.",
      },
      {
        text: "Read the reply text as plain text. Links in the reply never run. No client can see this reply.",
        see: "Press **About unmatched replies** beside the title for the same explanation.",
      },
    ],
    ifThisDoesNotWork: [
      "If the page reads **No unmatched replies.**, no inbound reply is waiting to be matched.",
      "A reply that matches a business and a contact is not shown here. The business sees it on its replies page and contact timeline.",
    ],
    whatHappensNext:
      "Read [[account/the-admin-inbox]] to see platform notices, or [[clients/the-client-list]] to open a client.",
    related: ["account/the-admin-inbox", "clients/the-client-list"],
    source:
      "app/(admin)/admin/replies/page.tsx; lib/db/email-replies.ts; commit e3eba1e; owner request 18 Dec 2026",
    labels: [
      "Replies",
      "Inbound email replies that could not be matched to a business.",
      "This reply could not be matched to a business.",
      "No unmatched replies.",
      "About unmatched replies",
    ],
    routes: ["/admin/replies"],
  },
  {
    topic: "account",
    slug: "your-profile-and-password",
    section: "Your account",
    title: "Your profile and password",
    answer:
      "The profile page holds your name. Your email and your role are fixed, and pr-axis sets them. The password page changes your password without signing you out on this device.",
    steps: [
      {
        text: "Open the account menu, then **Profile**. Change **Name** and press **Save name**.",
        see: "The name in the header follows the save.",
      },
      {
        text: "Read **Email** and **Role**. **praxis_admin** is the staff role.",
      },
      {
        text: "Open **Change password** from the same menu. Type your **Current password**, then the **New password** twice.",
        see: "The field note says **At least 8 characters**.",
      },
      {
        text: "Press **Change password**. You stay signed in on this device.",
      },
    ],
    ifThisDoesNotWork: [
      "The current password is refused. Check the keyboard language, then try again once.",
      "You forgot the password. Sign out, then press **Forgot password** on the login screen.",
      "Your email or role is wrong. You cannot change either here; call pr-axis support.",
    ],
    whatHappensNext:
      "Turn on **Two-factor authentication** next, so a password alone does not open the admin app.",
    related: ["account/two-factor", "account/the-admin-inbox"],
    source: "agents/specs/admin-help.md, article 9; app/(admin)/admin/profile",
    labels: [
      "Profile",
      "Name",
      "Save name",
      "Email",
      "Role",
      "Change password",
      "Current password",
      "New password",
      "At least 8 characters",
      "Forgot password",
    ],
    routes: ["/admin/profile", "/admin/account/password"],
  },
  {
    topic: "account",
    slug: "two-factor",
    section: "Your account",
    title: "Two-factor",
    answer:
      "Two-factor adds a second step at sign-in, from an authenticator app. Turn it on for your own account, and read the status line before you sign out today.",
    steps: [
      {
        text: "Open the account menu, then **Two-factor authentication**.",
        see: "A **Status** card. **Off** and **Not set up** mean no second step yet.",
      },
      {
        text: "Press **Set up two-factor**, then scan the code with your authenticator app.",
      },
      {
        text: "Type the six digits from the app, then save. The status changes to on.",
      },
      {
        text: "To stop the second step, press the same control and confirm. The status returns to **Off**.",
      },
    ],
    ifThisDoesNotWork: [
      "The code is refused. Check the phone clock; a code from a clock one minute off fails.",
      "You lost the phone. Call pr-axis support before you try again, because the reset needs a staff check.",
      "The control is not on the page. Sign in again, because a stale tab drops the session.",
    ],
    whatHappensNext:
      "At the next sign-in the app asks for the six digits after the password. Keep the authenticator app on the phone you carry.",
    related: ["account/your-profile-and-password", "account/the-admin-inbox"],
    source: "agents/specs/admin-help.md, article 10; app/(admin)/admin/account/two-factor",
    labels: [
      "Two-factor authentication",
      "Status",
      "Off",
      "Not set up",
      "Set up two-factor",
    ],
    routes: ["/admin/account/two-factor"],
  },
  {
    topic: "reports",
    slug: "the-reports-page",
    section: "Every day",
    title: "The Reports page",
    answer:
      "Reports shows platform totals for money, recurring revenue, plan changes, churn, failed payments, and slots. It never shows a client's contacts, messages, notes or record content.",
    steps: [
      {
        text: "Open **Reports** in the admin menu. The range control at the top has **This month**, **Last month**, and **Last 6 months**.",
        see: "A plain line under the title says this page shows totals, not client content.",
      },
      {
        text: "Pick one range. Every section below uses that range, and the line beside the control names the period and the period it is compared with.",
      },
      {
        text: "Read **Money this month and last month** for money in by currency, payment fees, money kept, and the peso and dollar split.",
        see: "Money and fees. Payment fees and money kept use the saved fee rate for each currency. Each paid order pays a percent of its amount plus a fixed fee for that currency: 5% plus ₱15 for peso orders, and 5% plus $0.50 for dollar orders. Money kept is the paid amount minus those fees. A currency with no saved rate says \"Not tracked yet\". No currency is converted.",
      },
      {
        text: "Read **Recurring revenue** for active accounts on each plan and monthly recurring revenue. Prices come from system_settings, never from code.",
      },
      {
        text: "Read **Plans changing**, **Where they stop**, **Failed payments**, and **Slots and store**. A number that cannot be read from saved data says Not tracked yet.",
      },
      {
        text: "Read **Churn** for the month.",
        see: "Churn. Churn for a month is the paying accounts lost in that month divided by the paying accounts saved at the start of that month. A month that has not started yet, has no saved starting base, or had no paying accounts at its start shows a plain line instead of a percentage. The daily cleanup saves the starting base on the first day of each month in Manila. The six-month total adds the saved bases and lost accounts for those months; if any started month has no base row, no six-month total is shown. Months without a base are left off the churn line.",
      },
      {
        text: "Read the two lines at the bottom for six-month revenue and six-month churn. An empty section shows the shared empty state instead of a guessed line.",
      },
    ],
    ifThisDoesNotWork: [
      "The page refuses you. Only a platform admin can open Reports. A client or a tenant member cannot reach the page or its data.",
      "A currency's fee or money kept says **Not tracked yet**. That is expected when no fee rate is saved for that currency.",
      "A churn month shows a plain line instead of a percentage. The month has not started, has no saved starting base, or had no paying accounts at its start.",
      "A total looks quiet. Zeros are shown honestly for a quiet month, and the range line names the exact period.",
    ],
    whatHappensNext:
      "Use the range control to compare another month or the last six months. The page is read-only and never edits a client record.",
    related: ["system/the-system-page", "clients/the-client-list"],
    source:
      "app/(admin)/admin/reports/page.tsx; lib/reports/admin-reports.ts; lib/payments/fees.ts; supabase/migrations/20261218020000_fee_rates_churn_base.sql; commit cc8ce10",
    labels: [
      "Reports",
      "This month",
      "Last month",
      "Last 6 months",
      "Money in",
      "Money kept",
      "Payment fees we paid",
      "Recurring revenue",
      "Plans changing",
      "Churn",
      "Where they stop",
      "Failed payments",
      "Slots and store",
      "Not tracked yet",
      "No store purchase records yet",
    ],
    routes: ["/admin/reports"],
  },
] as const;

export type AdminHelpTreeTopic = HelpTreeTopic;

export function adminArticlePath(article: AdminHelpArticle): string {
  return `${article.topic}/${article.slug}`;
}

export function adminArticleHref(article: AdminHelpArticle): string {
  return `/admin/help/${adminArticlePath(article)}`;
}

export function getAdminTopic(topicId: string): AdminHelpTopic | undefined {
  return ADMIN_TOPICS.find((topic) => topic.id === topicId);
}

export function getAdminArticle(topicId: string, slug: string): AdminHelpArticle | undefined {
  return ADMIN_ARTICLES.find((article) => article.topic === topicId && article.slug === slug);
}

export function getAdminArticleByPath(path: string): AdminHelpArticle | undefined {
  const [topicId, slug] = path.split("/");
  if (!topicId || !slug) return undefined;
  return getAdminArticle(topicId, slug);
}

export function adminRelatedArticles(article: AdminHelpArticle): AdminHelpArticle[] {
  return article.related.flatMap((path) => {
    const found = getAdminArticleByPath(path);
    return found ? [found] : [];
  });
}

/** Topic order from ADMIN_TOPICS, then section and article order from the articles. */
export function buildAdminHelpTree(): AdminHelpTreeTopic[] {
  return ADMIN_TOPICS.map((topic) => {
    const sections: HelpTreeSection[] = [];
    for (const article of ADMIN_ARTICLES) {
      if (article.topic !== topic.id) continue;
      let section = sections.find((entry) => entry.title === article.section);
      if (!section) {
        section = { title: article.section, articles: [] as HelpTreeArticle[] };
        sections.push(section);
      }
      section.articles.push({ href: adminArticleHref(article), title: article.title });
    }
    return {
      id: topic.id,
      title: topic.title,
      comingSoon: Boolean(topic.comingSoon) && sections.length === 0,
      sections,
    };
  });
}

export function adminArticleOrder(): AdminHelpArticle[] {
  return buildAdminHelpTree().flatMap((topic) =>
    topic.sections.flatMap((section) =>
      section.articles.flatMap((entry) => {
        const article = getAdminArticleByPath(entry.href.replace("/admin/help/", ""));
        return article ? [article] : [];
      }),
    ),
  );
}

export function adminArticleNeighbours(article: AdminHelpArticle): {
  previous?: AdminHelpArticle;
  next?: AdminHelpArticle;
  position: number;
  total: number;
} {
  const order = adminArticleOrder().filter((entry) => entry.topic === article.topic);
  const at = order.findIndex(
    (entry) => entry.topic === article.topic && entry.slug === article.slug,
  );
  if (at < 0) return { position: 0, total: 0 };
  return {
    previous: at > 0 ? order[at - 1] : undefined,
    next: at < order.length - 1 ? order[at + 1] : undefined,
    position: at + 1,
    total: order.length,
  };
}

export function adminRecommendedTopics(article: AdminHelpArticle, limit = 3): AdminHelpTopic[] {
  const tree = buildAdminHelpTree().filter((topic) => topic.sections.length > 0);
  const ids = tree.map((topic) => topic.id);
  const picks: string[] = [];
  const add = (id: string | undefined) => {
    if (!id || picks.includes(id) || !ids.includes(id)) return;
    picks.push(id);
  };

  add(article.topic);
  for (const path of article.related) add(getAdminArticleByPath(path)?.topic);
  const at = ids.indexOf(article.topic);
  for (let step = 1; step <= ids.length && picks.length < limit; step += 1) {
    add(ids[(at + step) % ids.length]);
  }

  return picks.slice(0, limit).flatMap((id) => {
    const topic = ADMIN_TOPICS.find((entry) => entry.id === id);
    return topic ? [topic] : [];
  });
}

export function adminFirstArticleHref(topicId: string): string | null {
  const first = ADMIN_ARTICLES.find((article) => article.topic === topicId);
  return first ? adminArticleHref(first) : null;
}

/** The search index is built from the admin articles only. */
export function buildAdminSearchEntries(): HelpSearchEntry[] {
  return ADMIN_ARTICLES.map((article) => {
    const topic = ADMIN_TOPICS.find((entry) => entry.id === article.topic);
    const body = [
      article.answer,
      ...article.steps.map((step: HelpStep) => (step.see ? `${step.text} ${step.see}` : step.text)),
      ...article.ifThisDoesNotWork,
      article.whatHappensNext,
      article.notBuilt ?? "",
    ]
      .join(" ")
      .replace(/\*\*/g, "")
      .replace(/\[\[|\]\]/g, " ");
    const title = article.title;
    const topicTitle = topic?.title ?? article.topic;
    return {
      href: adminArticleHref(article),
      path: adminArticlePath(article),
      title,
      topicTitle,
      sectionTitle: article.section,
      body,
      words: `${title} ${topicTitle} ${article.section} ${body}`.toLowerCase().split(/[^a-z0-9$]+/).filter(Boolean),
    };
  });
}

export const ADMIN_SEARCH_ENTRIES: HelpSearchEntry[] = buildAdminSearchEntries();

export const ADMIN_SHOTS: HelpShot[] = [];
