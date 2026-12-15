/**
 * The help page content. One file, so a change to a screen is one edit here.
 * The source line at the bottom of each article names the spec section it came
 * from, so the next change finds the article that must move.
 *
 * A reference to another article is written `[[topic/article]]`. The reader
 * sees the article title as a link.
 */

export type HelpStep = {
  text: string;
  /** What the reader sees after the step. */
  see?: string;
};

export type HelpArticle = {
  /** The topic id, and the first segment of the article address. */
  topic: string;
  /** The last segment of the article address. */
  slug: string;
  /** The second level of the tree. */
  section: string;
  title: string;
  /** The whole answer, in one or two sentences, before the steps. */
  answer: string;
  steps: HelpStep[];
  /** "Steps" unless the article answers with facts. */
  stepsTitle?: string;
  ifThisDoesNotWork: string[];
  whatHappensNext: string;
  /** Article paths, such as "start-here/the-words-we-use". */
  related: string[];
  /** One line for a part that is in no screen yet. An article that stops here may have no steps. */
  notBuilt?: string;
  source: string;
  /** Exact labels the article names. `npm run check:help` proves each one exists. */
  labels: string[];
  /** App routes the article names. `npm run check:help` proves each one exists. */
  routes: string[];
  /**
   * Real screenshots from the signed-in app, one set per width. `npm run
   * check:help` proves each named file exists and each step has a sentence.
   */
  shots?: HelpShot[];
};

export type HelpShot = {
  /** The number of the step in `steps`, from 1. */
  step: number;
  /** The width the picture was taken at, in pixels. */
  width: number;
  /** The file under `public`, such as "/help/leads/win-a-lead/step-1-1440.png". */
  src: string;
  alt: string;
};

/**
 * A "not built" sentence that stays because it is true. `article` is
 * "topic/slug", `match` is the part of the sentence that marks it, and
 * `reason` says why the sentence is right today.
 */
export type NotBuiltExemption = { article: string; match: string; reason: string };

export const INTENTIONAL_NOT_BUILT: NotBuiltExemption[] = [];

export type HelpTopic = {
  id: string;
  title: string;
  summary: string;
  /** No article is written for this topic yet. The tree says so. */
  comingSoon?: boolean;
};

export const TOPICS: readonly HelpTopic[] = [
  {
    id: "start-here",
    title: "Start here",
    summary: "What the app does, the words we use, and the first day.",
  },
  {
    id: "setup",
    title: "Setup",
    summary: "Your time zone, your reply address, and the first messages.",
  },
  {
    id: "businesses",
    title: "Businesses",
    summary: "One business or several, and what each one costs.",
  },
  {
    id: "leads",
    title: "Leads",
    summary: "Where a lead comes from, and the next step for each one.",
  },
  {
    id: "contacts-companies",
    title: "Contacts and companies",
    summary: "People who became customers, and the company behind each one.",
  },
  {
    id: "pipeline",
    title: "Pipeline",
    summary: "The columns, the cards, and what a won lead creates.",
  },
  {
    id: "calendar-reviews",
    title: "Calendar and reviews",
    summary: "The bookings you take, and the review you ask for after a job.",
  },
  {
    id: "inbox-messages",
    title: "Inbox and messages",
    summary: "What sends, when it sends, and what a customer sees.",
  },
  {
    id: "automations",
    title: "Automations",
    summary: "The eight recipes, the run log, and a failed run.",
    comingSoon: true,
  },
  {
    id: "booking",
    title: "Booking",
    summary: "The link, the page a customer sees, and paused businesses.",
    comingSoon: true,
  },
  {
    id: "account",
    title: "Your account",
    summary: "People and access, plan and bill, and signing in.",
    comingSoon: true,
  },
  {
    id: "if-something-is-wrong",
    title: "If something is wrong",
    summary: "The four failure reasons, and how to reach a person.",
    comingSoon: true,
  },
] as const;

export const ARTICLES: readonly HelpArticle[] = [
  {
    topic: "start-here",
    slug: "what-this-app-does",
    section: "The basics",
    title: "What this app does",
    answer:
      "pr-axis CRM keeps the people who contact your business, the next step for each one, and the messages you send to them in one place. The menu on the left holds every part of the app.",
    steps: [
      {
        text: "Open **Dashboard**. It shows four numbers for today: **New leads today**, **Replies waiting**, **Bookings today**, and **Jobs done this week**.",
        see: "Your business name and a greeting at the top of the page.",
      },
      {
        text: "Open **Leads**. This list holds every person who came in, with the **Next step** and the date it is due.",
        see: "A name, a source, a stage, the next step, an owner, and the last activity for each person.",
      },
      {
        text: "Open **Contacts**. This list holds the people who became your customers.",
        see: "The name, the company, the phone, the email, and the date the person became a contact.",
      },
      {
        text: "Open **Pipeline**. This board shows each open lead that has a card, in a column for its stage.",
        see: "One column for each stage your business uses.",
      },
      {
        text: "Open **Messages**. Texts, email, and team messages arrive here.",
      },
      {
        text: "Open **Calendar** to see your visits. Open **Booking and Appointments** to see the visits customers make themselves.",
      },
      {
        text: "Open **Reviews** to see who you asked for a review and who left one.",
      },
      {
        text: "Open **Settings** to change your business details, your alert addresses, and your links.",
        see: "Cards for **Business details**, **Notifications**, and **Links**.",
      },
    ],
    ifThisDoesNotWork: [
      "A menu item can be missing. pr-axis turns each part on or off for your business. Ask pr-axis to turn that part on.",
      "If a page does not load, it shows a short reference. Send the reference to pr-axis support.",
    ],
    whatHappensNext:
      "Start on the **Dashboard**. Then open **Leads** for the person you must contact today.",
    related: ["start-here/your-first-day", "setup/set-your-time-zone"],
    source: "pr-axis-crm-platform-spec.md section 7, the client app screens; lib/modules.ts",
    labels: [
      "Dashboard",
      "New leads today",
      "Replies waiting",
      "Bookings today",
      "Jobs done this week",
      "Leads",
      "Next step",
      "Contacts",
      "Pipeline",
      "Messages",
      "Calendar",
      "Booking and Appointments",
      "Reviews",
      "Settings",
      "Business details",
      "Notifications",
      "Links",
    ],
    routes: [
      "/dashboard",
      "/leads",
      "/contacts",
      "/pipeline",
      "/messages",
      "/calendar",
      "/booking",
      "/reviews",
      "/settings",
    ],
  },
  {
    topic: "start-here",
    slug: "the-words-we-use",
    section: "The words we use",
    title: "The words we use",
    answer:
      "A lead is a person who came in. A contact is a person who became a customer. The pipeline is the board that shows the stage of each lead.",
    steps: [
      {
        text: "A lead is one person who came in, from your form, your booking page, a call, a text, or a social message. The **Leads** page holds leads.",
      },
      {
        text: "A contact is a person who became a customer. The **Contacts** page holds contacts only.",
      },
      {
        text: "A stage is one column on the **Pipeline** board. Your business has its own stages, and a deal sits in one stage at a time. A lead with no card has no stage.",
      },
      {
        text: "A booking is a visit a customer picked on your booking page. Each booking goes to the **Calendar**.",
      },
      {
        text: "A message is a text or an email that the app sent for you, or one that a customer sent back. The **Messages** page holds messages.",
      },
      {
        text: "A business is one shop or company in your account. If you have more than one, the menu at the top of the left menu moves you between them.",
      },
      {
        text: "A recipe is one automatic message with a trigger, such as a text back after a missed call.",
      },
    ],
    ifThisDoesNotWork: [
      "If a word on a screen is new, press the small info button beside the title. It explains that part in plain words.",
      "If a page is not in the left menu, ask pr-axis to turn that part on for your business.",
    ],
    whatHappensNext: "Read [[start-here/your-first-day]] to see what to do first.",
    related: ["start-here/what-this-app-does", "start-here/your-first-day"],
    notBuilt:
      "The Automations page is not in the app yet. There is no screen to turn a recipe on or off, and no run log.",
    source: "agents/specs/businesses.md section 0, the words; agents/specs/leads-companies.md",
    labels: ["Leads", "Contacts", "Pipeline", "Calendar", "Messages"],
    routes: ["/leads", "/contacts", "/pipeline", "/calendar", "/messages"],
  },
  {
    topic: "start-here",
    slug: "your-first-day",
    section: "Your first day",
    title: "Your first day",
    answer:
      "On your first day, sign in, check the details of your business, and then work from the Dashboard and the Leads page. You can change every detail later.",
    steps: [
      {
        text: "Open your sign-in link and sign in with the email address and password you chose.",
        see: "The **Dashboard**, with the numbers for today.",
      },
      {
        text: "If you have more than one business, open the menu at the top of the left menu and pick the business you want.",
        see: "The business name on the left.",
      },
      {
        text: "Read the **Setup** card on the Dashboard. It lists the first jobs for a new account.",
        see: "Three rows with **Open** or **Done** at the right.",
      },
      {
        text: "Open **Settings** and check **Business name**, **Contact email**, and **Alert email**. Press **Save settings** after a change.",
        see: "A short confirmation when the save works.",
      },
      {
        text: "Open **Leads**. A lead arrives from your form, your booking page, a call, a text, or a social message. Read [[setup/what-happens-to-a-new-lead]] to set the reply.",
        see: "A name, a source, a stage, and a next step for each person.",
      },
      {
        text: "Open **Messages** to read the texts and email the app recorded.",
      },
    ],
    ifThisDoesNotWork: [
      "If the sign-in link does not work, choose **Forgot password?** on the sign-in page. A new link goes to your email.",
      "If a page shows an error, it gives a short reference. Send that reference to pr-axis support.",
    ],
    whatHappensNext:
      "Open **Leads** every morning. The person at the top of the list has the nearest due date.",
    related: ["setup/set-your-time-zone", "setup/what-happens-to-a-new-lead"],
    notBuilt:
      "The Automations page and the item to add another business are not in the app yet. Only pr-axis can switch those on today.",
    source:
      "agents/specs/phase-4-automations.md MU1 to MU4; app/(client)/dashboard/page.tsx; components/client/SetupChecklist.tsx",
    labels: [
      "Dashboard",
      "Setup",
      "Open",
      "Done",
      "Settings",
      "Business name",
      "Contact email",
      "Alert email",
      "Save settings",
      "Leads",
      "Messages",
      "Forgot password?",
    ],
    routes: ["/dashboard", "/settings", "/leads", "/messages", "/login"],
  },

  {
    topic: "setup",
    slug: "set-your-time-zone",
    section: "First steps",
    title: "Set your time zone",
    answer:
      "Your time zone sets the clock for your business hours, your due dates, and the time a booking shows. Set it in onboarding, in the step called Opening hours.",
    steps: [
      {
        text: "Open the onboarding page before you submit it.",
        see: "The heading **Business details** and **Step 1 of 5**.",
      },
      {
        text: "Press **Continue** until the heading reads **Opening hours**.",
        see: "A **Timezone** field and a row for each day of the week.",
      },
      {
        text: "Choose your zone in **Timezone**. The list starts with the United States zones, then the other zones.",
        see: "The zone you chose.",
      },
      {
        text: "Press **Continue** to save the step.",
        see: "The heading changes to **Contact info**.",
      },
    ],
    ifThisDoesNotWork: [
      "If you already submitted onboarding, you cannot open it again. Ask pr-axis to change the time zone.",
      "If the list has no zone for your area, choose the nearest city in the same zone. Ask pr-axis if you are not sure.",
    ],
    whatHappensNext:
      "The **Calendar** and every due date now use this zone.",
    related: ["setup/the-address-customers-answer", "setup/open-your-setup-again"],
    notBuilt:
      "The country field is not in the app yet. Only pr-axis can add it.",
    source:
      "components/onboarding/OnboardingStepper.tsx; agents/specs/phase-4-automations.md MU7",
    labels: ["Business details", "Opening hours", "Timezone", "Continue", "Contact info"],
    routes: ["/onboarding", "/calendar"],
  },
  {
    topic: "setup",
    slug: "the-address-customers-answer",
    section: "First steps",
    title: "The address customers answer",
    answer:
      "The reply email is the address a customer's answer goes to. Set it in onboarding, in the step called Contact info.",
    steps: [
      {
        text: "Open the onboarding page before you submit it.",
        see: "The first step you have not finished.",
      },
      {
        text: "Press **Continue** until the heading reads **Contact info**.",
        see: "Fields for **Business phone**, **Reply email**, and **Owner name**.",
      },
      {
        text: "Type the address in **Reply email**. Use an address you check every day.",
      },
      {
        text: "Press **Continue** to save the step.",
        see: "The heading changes to **Services**.",
      },
    ],
    ifThisDoesNotWork: [
      "After your business is approved you cannot open onboarding again. Ask pr-axis to change the reply email.",
      "If a customer says nobody answered, check this address and the **Alert email** in **Settings**.",
    ],
    whatHappensNext:
      "A customer who answers one of your messages reaches this address.",
    related: ["setup/send-a-test-message", "setup/what-happens-to-a-new-lead"],
    notBuilt:
      "The check that turns the address on is not in the app yet. Only pr-axis can turn it on today, so ask us to confirm the address.",
    source:
      "components/onboarding/OnboardingStepper.tsx; agents/specs/phase-4-automations.md MU9, the address customers answer",
    labels: ["Contact info", "Business phone", "Reply email", "Owner name", "Continue", "Services", "Settings", "Alert email"],
    routes: ["/onboarding", "/settings"],
  },
  {
    topic: "setup",
    slug: "send-a-test-message",
    section: "Messages",
    title: "Send a test message",
    answer:
      "A test message shows you what a customer sees before a real message goes out. Open **Settings**, press **Send a test message**, type your own address, and press **Send test message**.",
    steps: [
      {
        text: "Open **Settings** and find the **Send a test message** row.",
        see: "The row with the **Send a test message** button.",
      },
      {
        text: "Press **Send a test message**.",
        see: "The page with the **Test email** card and the **Email address** field.",
      },
      {
        text: "Type your own address in **Email address**.",
        see: "The address you typed. A test goes only to an address or a number you type here, never to a list.",
      },
      {
        text: "Press **Send test message**.",
        see: "The toast **Test message sent** and **Sent to your address. Your messaging is working.**",
      },
      {
        text: "Open the message in your inbox and check the business name and the words.",
        see: "One message, marked as a test. It never counts as a customer message and never appears on **Messages**.",
      },
    ],
    ifThisDoesNotWork: [
      "If the page reads **Sending is paused for this business**, pr-axis has paused sending. Nothing will send until pr-axis turns it back on.",
      "If the page reads **Your role cannot send a test message**, ask the owner of the business to send it or to change your role.",
      "If the toast reads **Test not sent**, read the line under the field. Check the address and press **Send test message** again.",
    ],
    whatHappensNext:
      "Read [[setup/the-address-customers-answer]] to set the address a customer answer goes to, or [[setup/what-happens-to-a-new-lead]] to set the reply.",
    related: ["setup/the-address-customers-answer", "setup/what-happens-to-a-new-lead"],
    source:
      "agents/specs/phase-4-automations.md MU9, your first test message; app/(client)/settings/test-message/page.tsx; components/client/TestMessageForm.tsx; lib/mail/test-message.ts",
    labels: [
      "Settings",
      "Send a test message",
      "Test email",
      "Email address",
      "Send test message",
      "Test message sent",
      "Sent to",
      "Sending is paused for this business.",
      "Your role cannot send a test message.",
      "Test not sent",
      "Messages",
    ],
    routes: ["/settings", "/settings/test-message", "/messages"],
  },
  {
    topic: "setup",
    slug: "what-happens-to-a-new-lead",
    section: "Messages",
    title: "What happens to a new lead",
    answer:
      "You can write the reply that a new lead gets in onboarding. Turning that reply on is not in the app yet.",
    steps: [
      {
        text: "Open the onboarding page before you submit it.",
        see: "The first step you have not finished.",
      },
      {
        text: "Press **Continue** until the heading reads **Services**.",
        see: "A list of services and two message fields.",
      },
      {
        text: "Edit **Instant reply message**. Keep the words inside the braces, such as the business name. They fill in on their own.",
      },
      {
        text: "Press **Continue** to save.",
        see: "The heading changes to **Brand and messages**.",
      },
    ],
    ifThisDoesNotWork: [
      "If the message field is empty, type the words you want. A short welcome works best.",
      "If you submitted onboarding, ask pr-axis to change the message.",
    ],
    whatHappensNext:
      "Ask pr-axis which replies are on for your business. You can read the words that go out on this page.",
    related: ["setup/send-a-test-message", "start-here/your-first-day"],
    notBuilt:
      "Turning the reply on and off is not in the app yet. No page shows a switch or a run log. Only pr-axis can turn it on today.",
    source:
      "components/onboarding/OnboardingStepper.tsx; agents/specs/phase-4-automations.md MU9",
    labels: ["Services", "Instant reply message", "Continue", "Brand and messages"],
    routes: ["/onboarding"],
  },
  {
    topic: "setup",
    slug: "open-your-setup-again",
    section: "The list",
    title: "Open your setup again",
    answer:
      "You can open onboarding and change a step until you submit it. After approval, the app has no page to open setup again.",
    steps: [
      {
        text: "Open the onboarding page. It shows the first step you have not finished.",
      },
      {
        text: "Press **Back** to reach an earlier step, or **Continue** to move forward.",
      },
      {
        text: "Press **Save and continue later** to keep a step and stop.",
        see: "Saved. You can close this page and come back any time.",
      },
    ],
    ifThisDoesNotWork: [
      "If the page sends you to the Dashboard, your business is already approved. Ask pr-axis to change a setup detail.",
    ],
    whatHappensNext:
      "Press **Submit onboarding** on the last step when every answer is right. pr-axis reviews the business before it opens.",
    related: ["setup/set-your-time-zone", "setup/the-address-customers-answer"],
    notBuilt:
      "Onboarding cannot be reopened after you submit it. The **Dashboard** shows the setup list, and only pr-axis can change a setup detail then.",
    source:
      "components/onboarding/OnboardingStepper.tsx; components/client/SetupChecklist.tsx; agents/specs/phase-4-automations.md MU1 to MU4",
    labels: ["Back", "Continue", "Save and continue later", "Submit onboarding"],
    routes: ["/onboarding"],
  },

  {
    topic: "businesses",
    slug: "add-a-second-business",
    section: "Add one",
    title: "Add a second business",
    answer:
      "A second business opens empty, with its own setup, and you do not sign up again. Adding a business is not switched on yet. When it is, this page shows the steps.",
    steps: [],
    ifThisDoesNotWork: [
      "Ask pr-axis to add the business for you today.",
    ],
    whatHappensNext:
      "The new business has its own leads, customers, messages, and booking page. Your other business never sees them.",
    related: ["businesses/how-many-businesses", "businesses/what-a-slot-costs"],
    notBuilt:
      "Adding a business is not switched on yet. When it is, this page shows the steps. Only pr-axis can add a business today. Ask us and we add it.",
    source:
      "billing-help-page.md, How do I add a second business?; agents/specs/businesses.md section 2; T-112 and T-113",
    labels: [],
    routes: [],
  },
  {
    topic: "businesses",
    slug: "how-many-businesses",
    section: "Add one",
    title: "How many businesses can I have?",
    answer:
      "Your plan includes a number of businesses: 1 on the entry plan, 3 on the next plan. If you need one more, you can add a slot in one press.",
    stepsTitle: "The details",
    steps: [
      { text: "Your plan includes a number of businesses: 1 on the entry plan, 3 on the next plan." },
      { text: "If you need one more, you can add a slot in one press." },
      { text: "No message, no waiting." },
    ],
    ifThisDoesNotWork: [
      "If you do not know your plan, ask pr-axis. The plan decides the number.",
    ],
    whatHappensNext: "Read [[businesses/what-a-slot-costs]] before you add a slot.",
    related: ["businesses/what-a-slot-costs", "businesses/add-a-second-business"],
    notBuilt:
      "Buying a slot is not switched on yet. The number for your plan is the one that counts today. Only pr-axis can sell a slot today.",
    source:
      "billing-help-page.md, Does my plan limit how many businesses I can have?; agents/specs/businesses.md section 3; D-384",
    labels: [],
    routes: [],
  },
  {
    topic: "businesses",
    slug: "what-a-slot-costs",
    section: "Add one",
    title: "What a slot costs",
    answer:
      "A slot costs $25 once and stays yours. While a business uses it, you pay $15 a month.",
    stepsTitle: "The details",
    steps: [
      { text: "A slot costs $25 once. It is yours to keep. It never expires." },
      { text: "While a business uses the slot, you pay $15 a month." },
      { text: "An empty slot costs nothing. You can hold it for as long as you like." },
    ],
    ifThisDoesNotWork: [
      "If a charge does not look right, ask pr-axis for the bill and the days it covers.",
    ],
    whatHappensNext:
      "The day the business is created. If you put a business into a slot you already own, the $15 starts again from that day.",
    related: ["businesses/how-many-businesses", "businesses/what-a-removal-costs"],
    notBuilt:
      "Buying a slot is not in the app yet. No card is charged for a slot today. Only pr-axis can sell a slot today.",
    source:
      "billing-help-page.md, What does a slot cost? and When does the monthly payment start?; agents/specs/businesses.md section 3; D-384",
    labels: [],
    routes: [],
  },
  {
    topic: "businesses",
    slug: "pause-a-business",
    section: "Pause or remove",
    title: "Can I pause a business instead of removing it?",
    answer:
      "A paused business keeps all its data, but nothing sends and your booking page says it is not taking bookings.",
    stepsTitle: "The details",
    steps: [
      { text: "A paused business keeps all its data: leads, customers, history." },
      {
        text: "While a business is paused, nothing sends and no recipe runs. Your booking page says \"not taking bookings right now\".",
      },
      { text: "A paused business still uses its slot. It still costs $15 a month." },
      { text: "To stop paying, remove the business." },
    ],
    ifThisDoesNotWork: [
      "If a booking page shows the paused message and you want bookings again, ask pr-axis to turn the pause off.",
    ],
    whatHappensNext: "Read [[businesses/remove-a-business]] if you want to stop the $15.",
    related: ["businesses/remove-a-business", "businesses/what-a-removal-costs"],
    notBuilt:
      "The pause control is not in the app yet. Only pr-axis can pause or unpause a business today. Ask us and we do it.",
    source:
      "billing-help-page.md, Can I pause a business instead of removing it?; agents/specs/businesses.md section 5",
    labels: [],
    routes: [],
  },
  {
    topic: "businesses",
    slug: "remove-a-business",
    section: "Pause or remove",
    title: "What happens when I remove a business?",
    answer:
      "A removal stops the monthly payment that day. The data stays for 30 days, and you can restore it in that time.",
    stepsTitle: "The details",
    steps: [
      { text: "The monthly payment stops on that day." },
      { text: "We keep the business's data for 30 days." },
      { text: "During those 30 days you can restore it at no charge. The slot is already yours." },
      { text: "After 30 days, the data is deleted. This cannot be undone." },
      {
        text: "If you remove the last business on a slot, the $15 stops. The slot stays yours. You can use it again at any time.",
      },
    ],
    ifThisDoesNotWork: [
      "You made a mistake: yes, within 30 days. Choose Restore, and the business comes back as it was, with its data. No charge for the restore. The $15 starts again for the days it is back on.",
      "If you cannot see Restore, ask pr-axis. The 30 days may be over.",
    ],
    whatHappensNext:
      "The slot stays yours with no business in it, and it costs nothing until a business uses it again.",
    related: ["businesses/what-a-removal-costs", "businesses/pause-a-business"],
    notBuilt:
      "Removing and restoring a business are not in the app yet. There is no delete button. Only pr-axis can remove or restore a business today.",
    source:
      "billing-help-page.md, What happens when I remove a business? and I made a mistake. Can I undo a removal?; agents/specs/businesses.md section 5; D-383",
    labels: [],
    routes: [],
  },
  {
    topic: "businesses",
    slug: "what-a-removal-costs",
    section: "Pause or remove",
    title: "What a removal costs in the middle of a month",
    answer:
      "You pay only for the days you used. The other days come off your next bill.",
    stepsTitle: "The details",
    steps: [
      {
        text: "Example: your billing day is the 1st. You remove the business on the 12th. You used 12 days. The other 18 days come off your next bill.",
      },
      {
        text: "The app shows the amount before you confirm: \"You will be credited $9.00 on your next bill.\"",
      },
      {
        text: "The credit goes on your next bill. No money goes back to your card, because no card was charged for days you will not use.",
      },
    ],
    ifThisDoesNotWork: [
      "If the credit is not on the next bill, ask pr-axis for the bill and the days it covers.",
    ],
    whatHappensNext: "Read [[businesses/remove-a-business]] for the 30 day window.",
    related: ["businesses/remove-a-business", "businesses/what-a-slot-costs"],
    notBuilt:
      "Removing a business is not in the app yet, so the app shows no credit line today. Only pr-axis can remove a business today.",
    source:
      "billing-help-page.md, What happens if I remove a business in the middle of a month?; D-384",
    labels: [],
    routes: [],
  },
  {
    topic: "businesses",
    slug: "who-can-see-a-business",
    section: "Who sees it",
    title: "Who can see or add a business?",
    answer:
      "A business never shows another business's leads, customers, texts or history. Only the owner can add a business.",
    stepsTitle: "The details",
    steps: [
      { text: "Each business is separate." },
      {
        text: "A business never shows the leads, customers, texts or history of another business, even when the same person owns both.",
      },
      { text: "When you add a person to one business, that person sees only that business." },
      { text: "Only the person who owns the account can add a business. Adding a business changes what you pay." },
    ],
    ifThisDoesNotWork: [
      "If a person can see a business they should not, ask pr-axis at once. That is a fault, not a setting.",
    ],
    whatHappensNext: "Read [[businesses/add-a-second-business]] to see where a second business starts.",
    related: ["businesses/add-a-second-business", "businesses/pause-a-business"],
    notBuilt:
      "Adding a person to a business and adding a business are not in the app yet. Only pr-axis can add either one today.",
    source:
      "billing-help-page.md, Can someone else see my other businesses? and Who can add a business?; agents/specs/businesses.md section 5",
    labels: [],
    routes: [],
  },

  {
    topic: "leads",
    slug: "what-the-leads-page-shows",
    section: "The list",
    title: "What the Leads page shows",
    answer:
      "The Leads page is the list of people who came in. A lead is one person who came in and is not yet agreed work. A contact is a person who became a customer. A card on the Pipeline is one deal linked to one person.",
    stepsTitle: "What each part shows",
    steps: [
      {
        text: "Every person who fills your form, books, calls, sends a message, or is added by hand appears here, on one row.",
        see: "The name, the **Source**, the **Stage**, the **Next step**, the **Owner**, the **Last activity**, and the date the person **Came in**.",
      },
      {
        text: "The tabs at the top split the list by state: **Open**, **Later**, **Won**, **Lost**, and **All**. A number after each tab is the count in that state.",
      },
      {
        text: "The **Open** tab groups the rows by due date: **Needs attention**, **No date**, **Later this week**, and **Later**.",
      },
      {
        text: "A person becomes a **contact** when the work is won. The **Contacts** page holds contacts only, so it never shows a lead.",
        see: "The name on the **Contacts** page, with the date the person became a contact.",
      },
      {
        text: "A card on the **Pipeline** is one deal linked to one person. The deal is not a second person, and the person is not a second deal.",
      },
    ],
    ifThisDoesNotWork: [
      "If a person you expect is not on the list, open **All**. A filter or another tab can hide the row.",
      "If the **Leads** page does not open at all, the page gives a short reference. Send that reference to pr-axis support.",
    ],
    whatHappensNext:
      "Read [[leads/add-a-lead-by-hand]] to put a person on the list yourself, and [[leads/tabs-filters-and-search]] to find one fast.",
    related: ["leads/add-a-lead-by-hand", "leads/tabs-filters-and-search"],
    source:
      "app/(client)/leads/page.tsx; lib/leads.ts; agents/specs/leads-companies.md section 0 and step 2",
    labels: [
      "Leads",
      "Open",
      "Later",
      "Won",
      "Lost",
      "All",
      "Needs attention",
      "No date",
      "Later this week",
      "Source",
      "Stage",
      "Next step",
      "Owner",
      "Last activity",
      "Came in",
      "Contacts",
      "Pipeline",
    ],
    routes: ["/leads", "/contacts", "/pipeline"],
  },

  {
    topic: "leads",
    slug: "add-a-lead-by-hand",
    section: "Add one",
    title: "Add a lead by hand",
    answer:
      "Use **Add lead** when a person calls, visits, or comes from a place the app cannot see. The new person appears on the **Leads** page, and on the **Pipeline** board in the first stage.",
    steps: [
      {
        text: "Open **Leads** and press **Add lead**.",
        see: "The panel **Add a lead**.",
      },
      {
        text: "Type the **Name** and the **Phone**. Both are required.",
        see: "A line under a field that needs a fix, with the words for that fix.",
      },
      {
        text: "Type the **Email**, the **Company**, and the **Notes** if you have them. These are optional.",
        see: "No line under a field that the app accepts.",
      },
      {
        text: "Choose the **Source**. The list starts with the sources your business uses.",
      },
      {
        text: "Press **Add lead**.",
        see: "The message **Lead added**, and the new name on the list.",
      },
    ],
    ifThisDoesNotWork: [
      "If the panel says **This person is already on your list**, the app found the same phone or email. Press **Open the record** to read the person, or **Close** and add a note on their record. The app does not make a second record.",
      "If the phone is refused, use digits only, with at least 7 digits.",
      "If the email is refused, use a full address, like name@example.com.",
      "If the panel says **Not saved**, the lead is not on the list. Read the line, fix the field, and press **Add lead** again.",
    ],
    whatHappensNext:
      "The person is on the **Leads** page with the next step **Review this lead** and no due date, so the row sits under **No date**. The card is in the first stage of the **Pipeline**. Read [[leads/what-happens-to-a-new-lead]].",
    related: ["leads/what-happens-to-a-new-lead", "leads/tabs-filters-and-search"],
    source:
      "components/client/AddLeadDialog.tsx; components/client/LeadFilters.tsx; app/(client)/leads/actions.ts; agents/specs/leads-companies.md step 1",
    labels: [
      "Add lead",
      "Add a lead",
      "Name",
      "Phone",
      "Email",
      "Company",
      "Notes",
      "Source",
      "Lead added",
      "This person is already on your list",
      "Open the record",
      "Close",
      "Not saved",
      "No date",
      "Leads",
      "Pipeline",
    ],
    routes: ["/leads", "/pipeline"],
  },

  {
    topic: "leads",
    slug: "tabs-filters-and-search",
    section: "The list",
    title: "The tabs, the filters and the search",
    answer:
      "A tab hides every person outside that state. A filter hides every person outside that value. The search looks at the name, the phone, the email, and the company.",
    stepsTitle: "What each one does",
    steps: [
      {
        text: "**Open**, **Later**, **Won**, **Lost**, and **All** are the tabs. Each tab keeps one state and hides the others.",
        see: "The count in brackets after each tab.",
      },
      {
        text: "Below a wide screen, press **Filters** to show the four menus. Press it again to hide them.",
      },
      {
        text: "**Source**, **Stage**, **Owner**, and **Due** are the filters. Each one starts at **Any source**, **Any stage**, **Any owner**, or **Any due date**.",
        see: "The list shrinks with each choice, and the page starts again at page 1.",
      },
      {
        text: "**Due today**, **Overdue**, and **No date** are the values in the **Due** filter.",
      },
      {
        text: "Type in **Search leads**, which takes a **Name, phone, email, or company**. A part of a name or a company finds the person.",
        see: "The rows that contain what you typed.",
      },
      {
        text: "The search does not read the notes or the source. Use the **Source** filter for the source, and the **Stage** filter for the stage.",
      },
    ],
    ifThisDoesNotWork: [
      "If the list is empty, read the words in the middle. **No leads in this view** means the tab or a filter hides the row, so press **All** or clear the filters.",
      "**No lead matches that search** means no name, phone, email or company holds what you typed. Try a shorter word.",
      "**No leads yet** means no person has come in. When someone fills your form or calls, the person appears here.",
      "**Nothing is set for later**, **No won leads yet**, and **No lost leads yet** mean the tab is empty, not the list.",
    ],
    whatHappensNext:
      "Clear a filter to bring the list back. The search keeps the words until you clear the box.",
    related: ["leads/what-the-leads-page-shows", "leads/add-a-lead-by-hand"],
    source:
      "components/client/LeadFilters.tsx; app/(client)/leads/page.tsx; lib/leads.ts; lib/db/leads.ts",
    labels: [
      "Search leads",
      "Name, phone, email, or company",
      "No lead matches that search. Try a name, a phone number, an email or a company.",
      "Filters",
      "Any source",
      "Any stage",
      "Any owner",
      "Any due date",
      "Due today",
      "Overdue",
      "No date",
      "No leads yet",
      "No leads in this view",
      "No lead matches that search",
      "Nothing is set for later",
      "No won leads yet",
      "No lost leads yet",
      "Source",
      "Stage",
      "Owner",
      "Due",
      "All",
    ],
    routes: ["/leads"],
  },

  {
    topic: "leads",
    slug: "import-leads-from-a-file",
    section: "Import",
    title: "Import leads from a file",
    answer:
      "You cannot import a file into the app yet. To move a list from a spreadsheet or another CRM, ask pr-axis to import it for you.",
    steps: [],
    ifThisDoesNotWork: [
      "A row is skipped when it has no name, when its email cannot be read, when the file holds the same email or phone as an earlier row, or when the person is already on your list.",
      "If a person you expected is missing, ask pr-axis for the skipped rows. A skipped row is not on your list.",
    ],
    whatHappensNext:
      "After an import, the summary is one sentence, for example: \"12 rows imported. 3 skipped: 2 had no name, 1 had a phone already on your list.\" The first number is the rows now on your list. The second number is the rows left out, and the reason for each group.",
    related: ["leads/what-happens-to-a-new-lead", "leads/add-a-lead-by-hand"],
    notBuilt:
      "Importing your own file is not in the app yet. Only pr-axis can import a list for you today, and only pr-axis can send you the skipped rows.",
    source:
      "lib/contact-import.ts; components/admin/clients/admin-actions/ImportContactsDialog.tsx; agents/specs/leads-companies.md; agents/specs/admin-actions.md section 4.4.1",
    labels: [],
    routes: [],
  },

  {
    topic: "leads",
    slug: "what-happens-to-a-new-lead",
    section: "After it arrives",
    title: "What happens to a new lead",
    answer:
      "A new lead is one record with two views: a row on **Leads** and a card on the **Pipeline**. The app checks the phone and the email first, so the same person is not recorded twice.",
    steps: [
      {
        text: "The person reaches you through your form, a booking, a call, a text, a social message, or an entry typed by hand.",
        see: "One new row on **Leads**, with the **Source** that carried the person.",
      },
      {
        text: "The app looks for the same phone or the same email on a lead or a contact you already have.",
        see: "When it finds one, the dialog **This person is already on your list**, with the name and the state. No second record is made.",
      },
      {
        text: "Read the new row on **Open**. It shows the next step **Review this lead** and no due date.",
        see: "The row under **No date**, so the row is easy to find and is not late on day one.",
      },
      {
        text: "Open the row to read the person and the deal. The **Source** is set when the lead arrives and does not change.",
        see: "The **Overview** tab with the person, the **Next step**, and the state.",
      },
    ],
    ifThisDoesNotWork: [
      "If no message went out when the lead arrived, the welcome recipe is off. Read the line below about **Reply to a new lead**.",
      "If the row shows **No next step**, the card has no step to do. Write one on the **Pipeline** card so the lead is not forgotten.",
    ],
    whatHappensNext:
      "The lead stays on **Open** until you work it. Read [[leads/tabs-filters-and-search]] to find the row again, [[leads/win-a-lead]] when the person says yes, and [[leads/add-a-lead-by-hand]] for a person who comes in by another way.",
    related: ["leads/tabs-filters-and-search", "leads/win-a-lead"],
    notBuilt:
      "**Reply to a new lead** is a recipe that sends a welcome message as soon as a lead comes in. The recipe and the **Automations** page are not in the app yet, and no message is sent when a lead arrives. Only pr-axis can turn the recipe on today.",
    source:
      "agents/specs/leads-companies.md step 1 and step 2; agents/specs/phase-4-automations.md, Reply to a new lead; lib/db/leads.ts",
    labels: [
      "Leads",
      "Pipeline",
      "Source",
      "Open",
      "No date",
      "This person is already on your list",
      "No next step",
      "Next step",
      "Overview",
    ],
    routes: ["/leads", "/pipeline"],
  },

  {
    topic: "leads",
    slug: "win-a-lead",
    section: "Win it",
    title: "Win a lead",
    answer:
      "Open the lead and press **Mark won**, then **Add to Contacts**. The person becomes a contact in the same step, and the **Won** tab keeps the day.",
    steps: [
      {
        text: "Open **Leads** and open the person.",
        see: "The action row with **Mark won**, **Mark lost**, **Set later** and **Edit**.",
      },
      {
        text: "Press **Mark won**.",
        see: "**Won. Add them to Contacts.** and **[Name] will move to Contacts.**",
      },
      {
        text: "Press **Add to Contacts**.",
        see: "The toast **Won** and **Name is now a contact.** When the person has a company, the toast adds that the company is in Companies.",
      },
      {
        text: "Open **Contacts** to read the new record.",
        see: "The person on **Contacts**, with the date they became a contact, under **Contact since**.",
      },
      {
        text: "Open the **Won** tab on **Leads**. The row reads **Won on Dec 11**.",
        see: "The day only while the date is in this year. The year appears when the date is in another year.",
      },
    ],
    ifThisDoesNotWork: [
      "If the press does nothing, the lead may already be won, lost or set for later. Those leads show **Reopen** and **Edit** only.",
      "If the person is not on **Contacts**, read the toast. A failed move says **Not saved** and offers **Retry**.",
    ],
    whatHappensNext:
      "Read [[contacts-companies/the-contact-page]] to change the details, or [[leads/what-happens-to-a-new-lead]] for the next person who comes in.",
    related: [
      "contacts-companies/how-a-person-gets-on-the-list",
      "contacts-companies/the-contact-page",
    ],
    shots: [
      {
        step: 1,
        width: 1440,
        src: "/help/leads/win-a-lead/step-1-1440.png",
        alt: "The lead page with the Mark won, Mark lost, Set later and Edit presses in the action row.",
      },
      {
        step: 1,
        width: 390,
        src: "/help/leads/win-a-lead/step-1-390.png",
        alt: "The lead page on a phone, with the action row under the lead name.",
      },
      {
        step: 2,
        width: 1440,
        src: "/help/leads/win-a-lead/step-2-1440.png",
        alt: "The dialog Won. Add them to Contacts. with Cancel and Add to Contacts.",
      },
      {
        step: 2,
        width: 390,
        src: "/help/leads/win-a-lead/step-2-390.png",
        alt: "The same dialog on a phone, with the two presses at the foot.",
      },
      {
        step: 3,
        width: 1440,
        src: "/help/leads/win-a-lead/step-3-1440.png",
        alt: "The toast Won with the sentence QA Round Three is now a contact.",
      },
      {
        step: 3,
        width: 390,
        src: "/help/leads/win-a-lead/step-3-390.png",
        alt: "The same toast at the foot of a phone screen.",
      },
      {
        step: 4,
        width: 1440,
        src: "/help/leads/win-a-lead/step-4-1440.png",
        alt: "The Contacts list after the win, with the person on it and the Contact since column.",
      },
      {
        step: 4,
        width: 390,
        src: "/help/leads/win-a-lead/step-4-390.png",
        alt: "The Contacts list on a phone.",
      },
      {
        step: 5,
        width: 1440,
        src: "/help/leads/win-a-lead/step-5-1440.png",
        alt: "The Won tab on Leads with a row that reads Won on Dec 11.",
      },
      {
        step: 5,
        width: 390,
        src: "/help/leads/win-a-lead/step-5-390.png",
        alt: "The Won tab on a phone with the won day on the row.",
      },
    ],
    source:
      "components/client/LeadActions.tsx; lib/leads.ts leadWonShort and leadWonLine; lib/toast.ts; agents/specs/leads-companies.md step 5",
    labels: [
      "Mark won",
      "Won. Add them to Contacts.",
      "Add to Contacts",
      "Won",
      "Contacts",
      "Won on",
      "Reopen",
      "Edit",
      "Not saved",
      "Retry",
    ],
    routes: ["/leads", "/contacts"],
  },

  {
    topic: "contacts-companies",
    slug: "what-a-contact-is",
    section: "The list",
    title: "What a contact is",
    answer:
      "A lead is a person who came in. A contact is that person after the work is won. An opportunity is one deal on the **Pipeline**, linked to one person, and it never replaces the person.",
    stepsTitle: "The three words",
    steps: [
      {
        text: "A **lead** is a person who came in: from your form, a booking, a call, a message, or a hand entry.",
        see: "The row on **Leads**.",
      },
      {
        text: "A **contact** is the same person after the work is won. The **Won** and **Lost** tabs on **Leads** still name the people who are no longer open leads, so one person can read on both pages.",
        see: "The row on **Contacts**, with the date the person became a contact.",
      },
      {
        text: "An **opportunity** is one deal on the **Pipeline**, linked to a person. The deal shows the stage, the value and the next step.",
      },
      {
        text: "One person has one record. **Contacts** lists only the people who won, and the **Won** and **Lost** tabs on **Leads** keep the closed rows.",
      },
    ],
    ifThisDoesNotWork: [
      "A person who won appears on **Contacts** and under **Won** on **Leads**. That is one record, read on two pages; no second record was made.",
    ],
    whatHappensNext:
      "Read [[contacts-companies/the-contact-page]] to see every block on the person's record.",
    related: ["contacts-companies/the-contact-page", "contacts-companies/how-a-person-gets-on-the-list"],
    notBuilt:
      "Moving a card to **Won** on the board changes the stage only and creates no contact. The lead's **Mark won** press is the one that moves the person to **Contacts**.",
    source:
      "agents/specs/leads-companies.md section 0; app/(client)/contacts/page.tsx; app/(client)/leads/page.tsx; components/client/PipelineView.tsx",
    labels: ["Leads", "Contacts", "Pipeline", "Contact", "Won"],
    routes: ["/leads", "/contacts", "/pipeline"],
  },

  {
    topic: "contacts-companies",
    slug: "the-contacts-page",
    section: "The list",
    title: "The Contacts page",
    answer:
      "**Contacts** lists the people who won, each with the company behind them and the day they became a customer. Use it to find a customer, filter the list by company or tag, or add a person by hand.",
    steps: [
      {
        text: "Open **Contacts**. The description reads **The people you work with, and the company behind each one.**",
        see: "**Search contacts**, the **Company** and **Tag** filters, **Show deleted**, **Add person**, and one row for each customer.",
      },
      {
        text: "Read a row: the **Name**, the **Company**, the **Phone**, the **Email**, the **Last activity**, and the **Contact since** date.",
        see: "**No company** when the person has none, and **None** when the phone or the email is empty.",
      },
      {
        text: "Type in **Search contacts** to find a person by name, phone or email, or pick a company in **Company** and a tag in **Tag**.",
        see: "The list narrows as you type or pick, and the line under it counts the rows, such as **Showing 1 to 4 of 4**.",
      },
      {
        text: "Press **Show deleted** to read the people removed in the last 30 days. Each deleted name carries a **Deleted** mark.",
      },
      {
        text: "Press **Add person** when a customer came in by hand. Type the **Name**, the **Phone** or the **Email**, and the **Company**, then press **Add person**.",
        see: "**A phone number or an email is enough. One of the two.** and the toast **Person added**.",
      },
    ],
    ifThisDoesNotWork: [
      "An empty list reads **No contacts yet**, with **Go to the Pipeline**. Win a lead on **Pipeline**, or press **Add person**.",
      "A customer you expect is missing. Clear the **Company** and **Tag** filters, and read **Show deleted**.",
      "If the panel reads **This person is already on your list**, press **Open the record** to read the person. Do not make a second record.",
    ],
    whatHappensNext:
      "Read [[contacts-companies/the-contact-page]] to see every block on one person's record, or [[contacts-companies/the-companies-page]] to read the company behind them.",
    related: [
      "contacts-companies/what-a-contact-is",
      "contacts-companies/the-contact-page",
      "contacts-companies/the-companies-page",
    ],
    source:
      "app/(client)/contacts/page.tsx; components/client/ContactFilters.tsx; components/client/AddPersonDialog.tsx",
    labels: [
      "Contacts",
      "Search contacts",
      "Company",
      "All companies",
      "Tag",
      "All tags",
      "Show deleted",
      "Add person",
      "Name",
      "Phone",
      "Email",
      "Last activity",
      "Contact since",
      "No company",
      "Deleted",
      "No contacts yet",
      "Go to the Pipeline",
      "Person added",
      "This person is already on your list",
      "Open the record",
    ],
    routes: ["/contacts"],
  },

  {
    topic: "contacts-companies",
    slug: "how-a-person-gets-on-the-list",
    section: "Add one",
    title: "How a person gets on the list",
    answer:
      "A person gets on **Contacts** in three ways. Win a lead and press **Add to Contacts**, press **Add person** on **Contacts** and type the person in, or press **Import people** and read a whole file at once.",
    stepsTitle: "The ways in",
    steps: [
      {
        text: "To win the work, open the lead on **Leads** and press **Mark won**.",
        see: "**Won. Add them to Contacts.** and **[Name] will move to Contacts.**",
      },
      {
        text: "Press **Add to Contacts**.",
        see: "**Won**, and **Name is now a contact.**",
      },
      {
        text: "To add a person by hand, open **Contacts** and press **Add person**.",
        see: "The **Add a person** panel with **Name**, **Phone**, **Email** and **Company**.",
      },
      {
        text: "Type the name and a phone number or an email. One of the two is enough.",
        see: "The line under the fields: **A phone number or an email is enough. One of the two.**",
      },
      {
        text: "Press **Add person**. If a person on your list already has that phone number or email, the app does not save a second person. It says: **Ana Cruz is already on your list with this phone number. Open her card, or add this person anyway.** The same sentence reads **with this email address** when the email matched.",
        see: "The sentence above the fields, and two buttons: **Open her card** and **Add anyway**.",
      },
      {
        text: "Press **Open her card** to read the person you already have. Press **Add anyway** only when this really is a different person with the same number or email.",
        see: "The person's contact page, or the toast **Person added** after an Add anyway.",
      },
      {
        text: "When two people on your list share a phone number or an email, the contact page says so above the blocks: **Another person on your list has this phone number: Ana Cruz.** Press the name to open the other card.",
        see: "The sentence with the other person's name as a link.",
      },
    ],
    ifThisDoesNotWork: [
      "If **Contacts** is empty, read **No contacts yet**, then press **Go to the Pipeline** and win a lead.",
      "If you see **This person is already on your list with this phone number**, press **Open her card** to read the person. Do not make a second record unless it is a different person.",
      "If a person is missing after an import, read the skipped rows at the end of the import. A skipped row is already on your list.",
    ],
    whatHappensNext:
      "Read [[contacts-companies/the-companies-page]] to see the company behind the person, or [[contacts-companies/the-contact-page]] to see what the new record holds.",
    related: [
      "contacts-companies/what-a-contact-is",
      "contacts-companies/the-contact-page",
      "contacts-companies/the-companies-page",
    ],
    source:
      "app/(client)/contacts/page.tsx; components/client/AddPersonDialog.tsx; app/(client)/contacts/actions.ts; app/(client)/contacts/import/page.tsx; lib/db/contacts.ts; agents/specs/leads-companies.md step 7",
    labels: [
      "Contacts",
      "Pipeline",
      "Won",
      "No contacts yet",
      "Win a lead on the Pipeline page, and the person appears here.",
      "Go to the Pipeline",
      "The people you work with, and the company behind each one.",
      "Add person",
      "Import people",
      "Open her card",
      "Add anyway",
      "A phone number or an email is enough. One of the two.",
      "Another person on your list has this phone number: ",
    ],
    routes: ["/contacts", "/pipeline"],
  },

  {
    topic: "contacts-companies",
    slug: "the-contact-page",
    section: "The record",
    title: "The contact page",
    answer:
      "Open a contact to see what needs attention next. Switch to **Activity** for the full timeline.",
    steps: [
      {
        text: "Open **Contacts** and pick a name.",
        see: "The name and contact details. **Next follow-up** shows the earliest scheduled action. Press it to open the deal.",
      },
      {
        text: "If bookings are on, read **Next booking**.",
        see: "Press the booking to open it. When the person has no booking, **Open bookings** takes you to the booking list.",
      },
      {
        text: "Read **Recent messages**. It holds the last five.",
        see: "**In** or **Out**, the channel, how long ago, and a short preview. **All messages** opens the thread for this person.",
      },
      {
        text: "Read **Deals**.",
        see: "Each deal with its stage, its value and the days since its last activity, and **Open value** with the total.",
      },
      {
        text: "Read **Notes and tags**. Press **Add note** or **Edit note** to change the note in place, then **Save note**.",
        see: "The note with the date it was saved, and the tags as labels. Tags are read only for now.",
      },
      {
        text: "Press **Open timeline** under **Recent activity**, or choose **Activity**.",
        see: "The newest events first. Load the next 50 to go back further.",
      },
      {
        text: "Return to **Overview** and read **Status at a glance**.",
        see: "**Has a booking**, **Job done**, **Left a review**, **Has replied**, and the company link.",
      },
      {
        text: "To change the name, the phone, the email or the company, press **Edit details**.",
        see: "The edit form with **Name**, **Phone**, **Email**, **Company** and **Notes**, and **Save changes**.",
      },
    ],
    ifThisDoesNotWork: [
      "Some sections appear only when your business uses that feature.",
      "If a deal is missing, clear the board filters, or open **Pipeline** and search the deal title.",
    ],
    whatHappensNext:
      "Read [[contacts-companies/company-and-person]] to set the company, or [[contacts-companies/the-companies-page]] to read every company of your business.",
    related: [
      "contacts-companies/company-and-person",
      "contacts-companies/the-companies-page",
      "pipeline/what-the-board-shows",
    ],
    source:
      "app/(client)/contacts/[id]/page.tsx; components/client/ContactPageBlocks.tsx; components/client/ContactNoteForm.tsx; components/client/ContactIdentityCard.tsx; components/client/ContactDetailActions.tsx; lib/db/contact-page.ts",
    labels: [
      "Contacts",
      "Contact",
      "Next booking",
      "Recent messages",
      "All messages",
      "Deals",
      "Notes and tags",
      "Add note",
      "Edit note",
      "Save note",
      "Activity",
      "Status at a glance",
      "Overview",
      "Next follow-up",
      "Open bookings",
      "Recent activity",
      "Open timeline",
      "Company",
      "Edit details",
      "Name",
      "Phone",
      "Email",
      "Notes",
      "Save changes",
    ],
    routes: ["/contacts", "/contacts/[id]", "/contacts/[id]/edit", "/pipeline"],
  },

  {
    topic: "contacts-companies",
    slug: "company-and-person",
    section: "Company",
    title: "Company and person",
    answer:
      "The person holds the name, the phone, the email, the source, the tags and the notes. The company holds the business name and the people under it. A person belongs to at most one company.",
    steps: [
      {
        text: "Open the contact and find **Company**.",
        see: "The company name, or **No company**.",
      },
      {
        text: "Press **Edit**.",
        see: "**Company**, **Or a new company**, and **Save company**. The **Edit** button becomes **Close**.",
      },
      {
        text: "Pick a company in **Company**, or type a name in **Or a new company**.",
        see: "**A company of the same name is reused.**",
      },
      {
        text: "Press **Save company**.",
        see: "**Company saved**, and **The contact and its cards show this company.**",
      },
    ],
    ifThisDoesNotWork: [
      "If the save fails, read the line and press **Save company** again. A company that fails leaves the person unchanged.",
      "To take the person off a company, pick **No company** and press **Save company**. The toast says **The company was unlinked.**",
    ],
    whatHappensNext:
      "Read [[contacts-companies/the-companies-page]] to change the company name, the phone and the email for every person at once, or [[pipeline/what-the-board-shows]] to see the company on a card.",
    related: [
      "contacts-companies/the-companies-page",
      "pipeline/what-the-board-shows",
      "contacts-companies/the-contact-page",
    ],
    source:
      "components/client/ContactCompanyCard.tsx; app/(client)/contacts/actions.ts; agents/specs/leads-companies.md step 4",
    labels: [
      "Company",
      "No company",
      "Edit",
      "Or a new company",
      "Save company",
      "A company of the same name is reused.",
      "Company saved",
      "The contact and its cards show this company.",
      "The company was unlinked.",
      "Close",
      "Companies",
    ],
    routes: ["/contacts", "/contacts/[id]", "/contacts/[id]/edit"],
  },

  {
    topic: "contacts-companies",
    slug: "the-companies-page",
    section: "Company",
    title: "The Companies page",
    answer:
      "**Companies** lists every business behind your people. Open one company to see who is there, what is in play, what has been paid or promised, and what happened lately.",
    steps: [
      {
        text: "Open **Companies**. The description reads **The businesses behind your people.**",
        see: "One row for each company, with **Company**, **People**, **Phone** and **Email**.",
      },
      {
        text: "Read the **People** column.",
        see: "**No one yet**, **1 person**, or a count such as **4 people**.",
      },
      {
        text: "Type a name in **Search companies** to find one company.",
        see: "The rows that match the name as you type.",
      },
      {
        text: "Press the company name to open the company.",
        see: "The company name with a line under it such as **A customer since 3 March.**",
      },
      {
        text: "Read **Who is here?** for each person, their role if stored, one way to reach them and their next visit day. Press a person to open their record.",
        see: "Each person with a phone number or email and **Next visit** or **No visit booked**. When none is there, read **No one works at this company yet.** and press **Add the first person**.",
      },
      {
        text: "Read **What is in play?** for the open quotes of this company, newest first, at most five.",
        see: "Each quote with its number, title, total, status in words and valid-until day. Press **See all quotes** to open **Quotes** filtered to this company.",
      },
      {
        text: "Read **What has been paid or promised?** for the open quote value and the accepted quote value this year.",
        see: "**Open quotes** and **Accepted this year** with their counts, then **Payments are not tracked yet.**",
      },
      {
        text: "Read **What happened lately?** for the last five events on this company.",
        see: "A quote sent, a quote answered, a visit booked, a visit served and a person added, newest first, each with its day.",
      },
      {
        text: "Press **Edit** to change the details, then press **Save company**.",
        see: "The **Edit company** panel with **Company name**, **Phone**, **Email** and **Website**, then the toast **Company saved**.",
      },
      {
        text: "A person joins a company when a lead or a contact carries its name. Read [[contacts-companies/company-and-person]] to set it on one person.",
        see: "The person on the company page. A company of the same name is reused, so one company never appears twice.",
      },
    ],
    ifThisDoesNotWork: [
      "If the page reads **No companies yet**, no person has a company name yet. Win a lead with a company, or add a company name to a person.",
      "If a search finds nothing, read **No company matches that search**. Clear the field to see every company again.",
      "If a company shows **No one works at this company yet.**, its people are gone or never joined. Press **Add the first person**, or open a contact and set their company.",
      "If **What is in play?** shows **No quote is open for this company.**, this company has no open quote. Press **See all quotes** to read its full quote list.",
      "If **What happened lately?** shows **Nothing has happened for this company yet.**, no quote, visit or person event is recorded for this company.",
      "If the save fails, read the line on the panel. A failed save leaves the company unchanged.",
    ],
    whatHappensNext:
      "Read [[contacts-companies/company-and-person]] to link a person to a company, [[calendar-reviews/quotes]] to make a quote, or [[contacts-companies/the-contact-page]] to read the company on the person's record.",
    related: [
      "contacts-companies/company-and-person",
      "contacts-companies/the-contact-page",
      "contacts-companies/how-a-person-gets-on-the-list",
      "calendar-reviews/quotes",
    ],
    source:
      "app/(client)/companies/page.tsx; app/(client)/companies/[id]/page.tsx; components/client/company/CompanyContentBlocks.tsx; components/client/CompanyEditDialog.tsx; lib/db/company-content.ts; lib/companies.ts",
    labels: [
      "Companies",
      "The businesses behind your people.",
      "People",
      "No one yet",
      "1 person",
      "Search companies",
      "A customer since",
      "Who is here?",
      "Next visit",
      "No visit booked",
      "Add the first person",
      "What is in play?",
      "See all quotes",
      "What has been paid or promised?",
      "Open quotes",
      "Accepted this year",
      "Payments are not tracked yet.",
      "What happened lately?",
      "Business",
      "Website",
      "Added",
      "Edit",
      "Edit company",
      "Company name",
      "Save company",
      "Company saved",
      "No companies yet",
      "No company matches that search",
      "No one works at this company yet.",
      "No quote is open for this company.",
      "Nothing has happened for this company yet.",
    ],
    routes: ["/companies", "/companies/[id]", "/contacts", "/quotes"],
  },

  {
    topic: "pipeline",
    slug: "what-the-board-shows",
    section: "The board",
    title: "What the board shows",
    answer:
      "**Pipeline** is a board of deals for the leads still open. Each column is a stage, and each card is one deal linked to one person. Moving a card changes the deal's stage. The person moves to **Contacts** only when the lead is marked won.",
    steps: [
      {
        text: "Open **Pipeline**.",
        see: "The board, the pipeline name, and the **Board** and **List** views.",
      },
      {
        text: "Find a lead that came in. It has one card, in the first stage.",
        see: "The deal title, the person, the company, the next step and its date, the source, and the value.",
      },
      {
        text: "Move the card by dragging it to another column, or open it and pick the stage there.",
        see: "**Stage changed**, and the card in its new column.",
      },
      {
        text: "Press **List** to read the same cards as rows.",
        see: "One row per deal, with **Opportunity**, **Company**, **Contact**, **Stage**, **Value**, **Expected close**, **Last activity** and **Created**.",
      },
    ],
    ifThisDoesNotWork: [
      "If a card is missing, clear the filters. Each filter starts at **Any source**, **Any tag**, **Any activity** and **Any stage**, and **Clear all** brings the board back.",
      "If the board is empty, read [[pipeline/the-empty-board]].",
    ],
    whatHappensNext:
      "Read [[pipeline/the-columns-and-stages]] for the column names and their order.",
    related: ["pipeline/the-columns-and-stages", "pipeline/the-empty-board"],
    source:
      "app/(client)/pipeline/page.tsx; components/client/PipelineView.tsx; agents/specs/leads-companies.md step 3",
    labels: [
      "Pipeline",
      "Board",
      "List",
      "Stage changed",
      "Opportunity",
      "Company",
      "Contact",
      "Stage",
      "Value",
      "Expected close",
      "Last activity",
      "Created",
      "Any source",
      "Any tag",
      "Any activity",
      "Any stage",
      "Clear all",
    ],
    routes: ["/pipeline", "/leads"],
  },

  {
    topic: "pipeline",
    slug: "the-columns-and-stages",
    section: "The board",
    title: "The columns and the stages",
    answer:
      "Every column is a stage in your own process. The default stages are New, Contacted, Booked, Won and Lost, in that order from left to right.",
    stepsTitle: "What each column shows",
    steps: [
      {
        text: "Read the stage name at the top of a column.",
        see: "The name, the number of cards, and the total value or **No value**.",
      },
      {
        text: "The default board runs New, Contacted, Booked, Won and Lost.",
      },
      {
        text: "An admin can add, rename or mark a stage in **Manage pipelines**.",
        see: "**Stage name**, and the **Won** and **Lost** marks on a stage.",
      },
      {
        text: "A column with no card in it says **No cards in this stage.**",
      },
    ],
    ifThisDoesNotWork: [
      "If your columns have other names, your business uses its own stages. Read them left to right, because the same order is the process.",
      "If a stage is missing, ask an admin to open **Manage pipelines**.",
    ],
    whatHappensNext:
      "Read [[pipeline/won-and-lost]] to learn what the last two columns mean.",
    related: ["pipeline/won-and-lost", "pipeline/what-the-board-shows"],
    source:
      "components/client/PipelineView.tsx; components/client/ManagePipelinesDialog.tsx; supabase/migrations/20261209000000_pipeline_opportunities.sql",
    labels: [
      "No value",
      "Manage pipelines",
      "Stage name",
      "Won",
      "Lost",
      "No cards in this stage.",
    ],
    routes: ["/pipeline"],
  },

  {
    topic: "pipeline",
    slug: "won-and-lost",
    section: "The board",
    title: "Won and Lost",
    answer:
      "**Won** and **Lost** are stages on the board. Moving a card into either column changes the deal's stage and nothing else. The person becomes a contact only when you press **Mark won** on the lead, and that win removes the person's cards from the board.",
    steps: [
      {
        text: "Open the person on **Leads** and press **Mark won**.",
        see: "**Won. Add them to Contacts.** and the person on **Contacts** after **Add to Contacts**.",
      },
      {
        text: "Drag the card into the **Won** column, or open the card and pick that stage.",
        see: "**Stage changed**, and the card in the **Won** column.",
      },
      {
        text: "Use **Mark lost** for a reason, and **Set later** for a revisit date. The board has no dialog for either.",
        see: "The reason and the date on the lead, under the **Lost** and **Later** tabs.",
      },
    ],
    ifThisDoesNotWork: [
      "If the move fails, the card returns to its column and the app shows **Not saved** with **Retry**.",
      "If the card is in **Won** and the person is not on **Contacts**, the lead was not marked won. Open it on **Leads** and press **Mark won**.",
    ],
    whatHappensNext:
      "Read [[leads/win-a-lead]] for the step that moves the person to **Contacts**, and [[contacts-companies/how-a-person-gets-on-the-list]] for every way in.",
    related: ["leads/win-a-lead", "pipeline/the-columns-and-stages"],
    notBuilt:
      "The board has no lost reason and no revisit date; those live on the lead page. Moving a card to **Won** creates no contact.",
    source:
      "components/client/PipelineView.tsx; app/(client)/pipeline/actions.ts; components/client/LeadActions.tsx; agents/specs/leads-companies.md steps 4 to 6",
    labels: [
      "Won",
      "Lost",
      "Stage changed",
      "Not saved",
      "Retry",
      "Mark won",
      "Mark lost",
      "Set later",
      "Won. Add them to Contacts.",
    ],
    routes: ["/pipeline"],
  },

  {
    topic: "pipeline",
    slug: "the-empty-board",
    section: "The board",
    title: "The empty board",
    answer:
      "An empty board is a board with no card in this pipeline. The app says **No leads on the board** and gives one way out.",
    steps: [
      {
        text: "Read the message in the middle of the page.",
        see: "**No leads on the board**.",
      },
      {
        text: "Read the line below it.",
        see: "**A lead appears here when it comes in. Add one from the Leads page.**",
      },
      {
        text: "Press **Open Leads**.",
        see: "The **Leads** page, where **Add lead** puts a person on the list.",
      },
    ],
    ifThisDoesNotWork: [
      "If you know a card exists, a filter is hiding it. Press **Clear all** above the board.",
      "If the board is empty and **Leads** is empty, no person has come in yet. Add one by hand, or share your form.",
    ],
    whatHappensNext:
      "Read [[pipeline/what-the-board-shows]] once the first card is there.",
    related: ["pipeline/what-the-board-shows", "leads/add-a-lead-by-hand"],
    source:
      "components/client/PipelineView.tsx; agents/specs/leads-companies.md step 2",
    labels: [
      "No leads on the board",
      "A lead appears here when it comes in. Add one from the Leads page.",
      "Open Leads",
      "Leads",
      "Add lead",
      "Clear all",
    ],
    routes: ["/pipeline", "/leads"],
  },

  {
    topic: "start-here",
    slug: "the-dashboard",
    section: "Every day",
    title: "The Dashboard",
    answer:
      "The **Dashboard** is the first screen after sign-in. Its top block, **What needs you now**, lists the work for today as real rows. Below it are the setup list, four counts, the follow-ups that are due, and the leads that need a touch.",
    steps: [
      {
        text: "Start with **What needs you now**. It has four groups: **Today's bookings**, **Waiting for a reply**, **New leads this week**, and **Deals with no activity for 7 days**. Each row opens the record and names the next step: **Open**, **Reply** or **Book**.",
        see: "A count on each group and up to three rows. A group with nothing says so in one sentence, as in **No message is waiting for a reply.**",
      },
      {
        text: "Then read the **Setup** card and the four counts: **New leads today**, **Replies waiting**, **Bookings today** and **Jobs done this week**.",
        see: "The setup sentence with its rows, then a number on each card. The small question mark on a card explains what it counts.",
      },
      {
        text: "Work the **Follow-ups** card, from top to bottom. It is grouped as **Overdue**, **Due today**, **Upcoming** and **No next action**.",
        see: "Each row opens the deal, ready for the next step. **Previous** and **Next** walk a long list. **No open opportunities** means nothing is due.",
      },
      {
        text: "Read **Needs attention**. It lists the people who have not replied or have gone quiet.",
        see: "**Nothing is waiting** when everyone has a reply or a recent touch, and a link to **Open contacts**.",
      },
      {
        text: "When reporting is on, read **Leads by source, this week**.",
        see: "One bar for each source, and **No leads this week** when nothing came in.",
      },
    ],
    ifThisDoesNotWork: [
      "If one card shows a short error, press its **Try again** press. The other cards stay on the screen.",
      "If a number reads **0** and you expect a lead, open **Leads** and check the source and the date.",
    ],
    whatHappensNext:
      "Read [[start-here/your-first-day]] for the first week, or [[leads/what-the-leads-page-shows]] to work the list behind the counts.",
    related: ["start-here/your-first-day", "leads/what-the-leads-page-shows", "inbox-messages/the-notifications-page"],
    shots: [
      { step: 1, width: 1440, src: "/help/start-here/the-dashboard/step-1-1440.png", alt: "The Dashboard with What needs you now at the top, above the Setup card." },
      { step: 1, width: 390, src: "/help/start-here/the-dashboard/step-1-390.png", alt: "The Dashboard on a phone, with What needs you now first." },
      { step: 2, width: 1440, src: "/help/start-here/the-dashboard/step-2-1440.png", alt: "The four count cards: New leads today, Replies waiting, Bookings today and Jobs done this week." },
      { step: 2, width: 390, src: "/help/start-here/the-dashboard/step-2-390.png", alt: "The count cards stacked on a phone." },
      { step: 3, width: 1440, src: "/help/start-here/the-dashboard/step-3-1440.png", alt: "The Follow-ups card with No open opportunities and the Open pipeline press." },
      { step: 3, width: 390, src: "/help/start-here/the-dashboard/step-3-390.png", alt: "The Follow-ups card on a phone with No open opportunities." },
      { step: 4, width: 1440, src: "/help/start-here/the-dashboard/step-4-1440.png", alt: "The Needs attention card with the leads that went quiet." },
      { step: 4, width: 390, src: "/help/start-here/the-dashboard/step-4-390.png", alt: "The Needs attention list on a phone." },
      { step: 5, width: 1440, src: "/help/start-here/the-dashboard/step-5-1440.png", alt: "The Leads by source, this week card with a bar for Form and a bar for Manual." },
      { step: 5, width: 390, src: "/help/start-here/the-dashboard/step-5-390.png", alt: "The Leads by source card on a phone." },
    ],
    source:
      "app/(client)/dashboard/page.tsx; components/client/SetupChecklist.tsx; lib/db/dashboard.ts; lib/follow-up.ts",
    labels: [
      "Dashboard",
      "Setup",
      "New leads today",
      "Replies waiting",
      "Bookings today",
      "Jobs done this week",
      "Follow-ups",
      "Overdue",
      "Due today",
      "Upcoming",
      "No next action",
      "Previous",
      "Next",
      "Needs attention",
      "Nothing is waiting",
      "Open contacts",
      "Leads by source, this week",
      "No leads this week",
      "Try again",
    ],
    routes: ["/dashboard", "/contacts", "/pipeline"],
  },

  {
    topic: "start-here",
    slug: "tasks",
    section: "Every day",
    title: "Tasks",
    answer:
      "**Tasks** is where you track what needs doing and what happened to it. Each task has a title, a due day and an owner, and it can link to a person, company or deal.",
    steps: [
      {
        text: "Open **Tasks** in the menu on the left.",
        see: "**Open** groups tasks by due date. **Completed** shows tasks that are done. **Activity** shows task changes, newest first.",
      },
      {
        text: "Press **Add task**. Fill in **Task** and **Due**.",
        see: "Choose **Owner** to assign it. Use **Belongs to** to link a person, company or deal. Both are optional.",
      },
      {
        text: "Press **Add task**.",
        see: "The toast **Task added**, and the task in the group for its day.",
      },
      {
        text: "Open a task's title to read its details. Press **Edit task** to change it.",
        see: "The task details page shows its instructions, due day, owner, linked record, creation and edit dates, and Activity history.",
      },
      {
        text: "To finish a task, choose **Complete task** in the actions on its right, then confirm.",
        see: "The task moves from **Open** to **Completed**. The confirmation explains what will change.",
      },
      {
        text: "Open **Activity** to see task changes, or **Activity history** on a task's details page.",
        see: "Each event says who made the change and when. The history includes created, assigned, edited, completed and reopened events.",
      },
      {
        text: "To put a completed task back in **Open**, choose **Reopen task** and confirm.",
        see: "The task keeps its original due day. The activity record keeps both the completion and reopening events.",
      },
      {
        text: "To see one person's tasks, open their contact page and press **Tasks**.",
        see: "**Tasks for** the person's name above the rows, and **Show all tasks** to go back.",
      },
      {
        text: "Press **Show all tasks** to read every task again.",
        see: "The selected list opens for all contacts.",
      },
    ],
    ifThisDoesNotWork: [
      "If a task is missing, check **Open** and **Completed**. Clear the person filter with **Show all tasks**.",
      "If a task change does not save, the row comes back and the toast reads **Not saved**. Press **Retry** in the toast.",
      "If the page reads **No task is open.**, every task is done or none was added yet.",
    ],
    whatHappensNext:
      "The **Dashboard** also lists the deals that went quiet and the bookings for today. Read [[start-here/the-dashboard]] for the whole screen.",
    related: ["start-here/the-dashboard", "contacts-companies/the-contact-page"],
    source: "app/(client)/tasks/page.tsx; app/(client)/tasks/[id]/page.tsx; components/client/tasks/TaskHistory.tsx; lib/db/tasks.ts; lib/modules.ts",
    labels: [
      "Tasks",
      "Add a task",
      "Task",
      "Due",
      "Owner",
      "Belongs to",
      "Add task",
      "Overdue",
      "Today",
      "Later this week",
      "Later",
      "Show all tasks",
      "Task added",
      "Task done",
      "Complete task",
      "Task details",
      "Edit task",
      "Completed",
      "Activity",
      "Activity history",
      "Reopen task",
      "No task is open.",
      "Open",
    ],
    routes: ["/tasks", "/tasks/[id]"],
  },

  {
    topic: "inbox-messages",
    slug: "the-notifications-page",
    section: "The bell",
    title: "The Notifications page",
    answer:
      "**Notifications** holds the people, messages and bookings that are waiting for you. Open the bell at the top of the screen, or the page itself, and read a row in the right pane.",
    steps: [
      {
        text: "Press the bell at the top right, or open **Notifications**.",
        see: "Two panes: the list on the left, and the detail of the row you pick on the right.",
      },
      {
        text: "Pick a tab: **All**, **Decisions**, **Email**, **Notifications**, **Snoozed**, **Done** or **Archived**.",
        see: "The list narrows to that kind or state. A number on a tab counts the unread rows of that kind.",
      },
      {
        text: "Type in **Search notifications**, pick a **Source**, or tick **Unread only** to cut the list further.",
        see: "The rows that match. Two copies of one event show as one row with a count.",
      },
      {
        text: "Press a row to read it.",
        see: "The detail on the right, with the fields and the body, and the toast **Notification marked as read.**",
      },
      {
        text: "Press **Open** to reach the record, **Mark as read** or **Mark as unread**, **Snooze**, or **Move to archive**.",
        see: "The toast **Notification snoozed.** or **Notification moved to the archive.**, and the row moves to that tab.",
      },
    ],
    ifThisDoesNotWork: [
      "If the list reads **Nothing here.**, every row of that kind is read or the tab is empty. Press **All** to see every row.",
      "If a save fails, the row goes back to its old state and the toast reads **Not saved**.",
      "If no row is open on a wide screen, the right pane reads **No notification open.** Pick a row on the left.",
    ],
    whatHappensNext:
      "Read [[inbox-messages/messages]] to answer a customer, or [[contacts-companies/the-contact-page]] to open the person a row names.",
    related: ["inbox-messages/messages", "start-here/the-dashboard", "contacts-companies/the-contact-page"],
    shots: [
      { step: 1, width: 1440, src: "/help/inbox-messages/the-notifications-page/step-1-1440.png", alt: "The Notifications page with the list on the left and No notification open on the right." },
      { step: 1, width: 390, src: "/help/inbox-messages/the-notifications-page/step-1-390.png", alt: "The Notifications page on a phone." },
      { step: 2, width: 1440, src: "/help/inbox-messages/the-notifications-page/step-2-1440.png", alt: "The Notifications tab active, with the unread count beside it." },
      { step: 2, width: 390, src: "/help/inbox-messages/the-notifications-page/step-2-390.png", alt: "The tabs wrapping on a phone, with the Notifications tab active." },
      { step: 3, width: 1440, src: "/help/inbox-messages/the-notifications-page/step-3-1440.png", alt: "Search for Hand, All sources, and Unread only ticked." },
      { step: 3, width: 390, src: "/help/inbox-messages/the-notifications-page/step-3-390.png", alt: "The same three fields on a phone." },
      { step: 4, width: 1440, src: "/help/inbox-messages/the-notifications-page/step-4-1440.png", alt: "A row open in the right pane, with the toast Notification marked as read." },
      { step: 4, width: 390, src: "/help/inbox-messages/the-notifications-page/step-4-390.png", alt: "The open row on a phone." },
      { step: 5, width: 1440, src: "/help/inbox-messages/the-notifications-page/step-5-1440.png", alt: "The row menu with Open, Mark as read, Snooze and Move to archive." },
      { step: 5, width: 390, src: "/help/inbox-messages/the-notifications-page/step-5-390.png", alt: "The row menu on a phone, above the read toast." },
    ],
    source:
      "app/(client)/notifications/page.tsx; components/shared/NotificationsInbox.tsx; lib/notifications",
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
      "Nothing here.",
      "Notification marked as read.",
      "Notification snoozed.",
      "Notification moved to the archive.",
      "Not saved",
      "No notification open.",
      "Open",
      "Mark as read",
      "Mark as unread",
      "Snooze",
      "Move to archive",
    ],
    routes: ["/notifications", "/contacts"],
  },

  {
    topic: "inbox-messages",
    slug: "messages",
    section: "Messages",
    title: "Messages, texts and email",
    answer:
      "**Messages** holds the texts, the email and the team notes in one place. Pick a view on the left, read a conversation in the middle, and answer from the box at the foot.",
    steps: [
      {
        text: "Open **Messages**.",
        see: "The **Message center**, with **Inbox views** on the left and the list of messages beside it.",
      },
      {
        text: "Type in **Search messages** to find one person or one word.",
        see: "The list narrows as you type.",
      },
      {
        text: "Pick a conversation and read it. An unread message carries **Unread** in the accent colour.",
        see: "The full thread, newest at the foot.",
      },
      {
        text: "To write to your team, type in **Team message** and send.",
        see: "The note in the same thread, so the history stays in one place.",
      },
      {
        text: "To connect another channel, read **Add platform**, then press **Open connections**.",
        see: "The **Settings** page at **Connections**.",
      },
    ],
    ifThisDoesNotWork: [
      "If the list is empty, no message has arrived yet. A text, an email or a reply from a lead appears here when it arrives.",
      "If a send fails, the message stays in the box and a toast reads **Not saved**. Try again.",
    ],
    whatHappensNext:
      "Read [[inbox-messages/the-notifications-page]] to see what is waiting, or [[account/settings]] to connect a channel.",
    related: ["inbox-messages/the-notifications-page", "account/settings", "leads/what-happens-to-a-new-lead"],
    shots: [
      { step: 1, width: 1440, src: "/help/inbox-messages/messages/step-1-1440.png", alt: "The Message center with Inbox views on the left, the Team messages thread in the middle, and the team message box at the foot." },
      { step: 1, width: 390, src: "/help/inbox-messages/messages/step-1-390.png", alt: "The Message center on a phone, with the Team messages thread and the message box." },
      { step: 2, width: 1440, src: "/help/inbox-messages/messages/step-2-1440.png", alt: "Search messages with Test typed in, and the thread that matches." },
      { step: 2, width: 390, src: "/help/inbox-messages/messages/step-2-390.png", alt: "The search field on a phone with Test typed in." },
      { step: 3, width: 1440, src: "/help/inbox-messages/messages/step-3-1440.png", alt: "The team message thread open, with the message and its time." },
      { step: 3, width: 390, src: "/help/inbox-messages/messages/step-3-390.png", alt: "The same thread on a phone." },
      { step: 4, width: 1440, src: "/help/inbox-messages/messages/step-4-1440.png", alt: "The Message your team box and the Send press at the foot of the thread." },
      { step: 4, width: 390, src: "/help/inbox-messages/messages/step-4-390.png", alt: "The Message your team box and Send press on a phone." },
      { step: 5, width: 1440, src: "/help/inbox-messages/messages/step-5-1440.png", alt: "The Add platform dialog with its Open connections press." },
      { step: 5, width: 390, src: "/help/inbox-messages/messages/step-5-390.png", alt: "The Add platform dialog on a phone." },
    ],
    source:
      "app/(client)/messages/page.tsx; components/client/MessagesWorkspace.tsx; lib/db/inbox.ts",
    labels: [
      "Messages",
      "Message center",
      "Inbox views",
      "Search messages",
      "Unread",
      "Team message",
      "Add platform",
      "Open connections",
      "Connections",
      "Not saved",
    ],
    routes: ["/messages", "/settings"],
  },

  {
    topic: "inbox-messages",
    slug: "held-mail",
    section: "Held mail",
    title: "Held mail",
    answer:
      "**Held mail** is mail the app received for your business but did not forward yet. A daily mail limit or a missing mail setting can hold a message here so it is not lost. Open **Held mail** to read the message, try it again, or close it.",
    steps: [
      {
        text: "Open **Held mail** in the menu. The **Waiting** view lists every message that is still held, newest first, 25 at a time.",
        see: "A summary line in words, for example **3 messages are waiting to go out. The oldest was held on 12 Dec.** Each row shows when it was held, why in plain words, who it was for, the subject and the kind of mail.",
      },
      {
        text: "Press **See the mail** to read the stored message.",
        see: "The message opens in a dialog as plain text. Markup, links and scripts in a customer's words stay as words and do not run.",
      },
      {
        text: "Press **Try again** to send the message once more through the normal forward path.",
        see: "If it sends, the row leaves **Waiting** at once and appears under **Closed** as **Sent**. If it fails again, the row stays and says in plain words why, such as **The mail service did not accept the message again. Try again in a minute.**",
      },
      {
        text: "Press **Mark as closed** when the message should not be sent.",
        see: "A confirmation says **It will not be sent. This cannot be undone.** Press **Mark as closed** in the dialog to agree. The row leaves **Waiting** at once and appears under **Closed** as **Marked as closed**.",
      },
      {
        text: "Press **Closed** to see what was dealt with.",
        see: "Messages that were marked closed or sent on a retry, newest first, 25 at a time. Use **Previous** and **Next** to turn the pages.",
      },
    ],
    ifThisDoesNotWork: [
      "If a second press reads **This message is already closed.** or **This message has already gone.**, the earlier press already dealt with the message. Nothing else was sent and nothing changed.",
      "If **Try again** fails again, read the reason under the row. Check that **Alert email** is set in **Settings**, then try again.",
      "If a row is missing from **Waiting**, open **Closed**. A message that was closed or sent is kept there.",
    ],
    whatHappensNext:
      "Read [[setup/the-address-customers-answer]] to check where replies go, or [[account/settings]] to set the alert email that receives forwarded mail.",
    related: ["inbox-messages/messages", "inbox-messages/the-notifications-page", "account/settings"],
    source:
      "app/(client)/held-mail/page.tsx; app/(client)/held-mail/actions.ts; components/client/held-mail/HeldMailList.tsx; lib/db/held-mail.ts; lib/mail/held.ts; supabase/migrations/20261215002000_held_mail_screen.sql",
    labels: [
      "Held mail",
      "Waiting",
      "Closed",
      "Try again",
      "Mark as closed",
      "See the mail",
      "It will not be sent. This cannot be undone.",
      "This message is already closed.",
      "This message has already gone.",
      "Waiting to go out",
      "Marked as closed",
      "Sent",
      "Previous",
      "Next",
      "Alert email",
      "Settings",
    ],
    routes: ["/held-mail", "/settings"],
  },

  {
    topic: "account",
    slug: "settings",
    section: "Your business",
    title: "The Settings page",
    answer:
      "**Settings** holds the details your customers see, the addresses your alerts go to, the links you send, and the accounts you connect. Change a field and press **Save settings**.",
    steps: [
      {
        text: "Open **Settings**.",
        see: "**Connected accounts** at the top, then **Business details**, **Notifications**, **Links**, and the **Test message** card.",
      },
      {
        text: "Change **Business name**, **Contact name**, **Contact email**, **Contact phone** or **Brand color**.",
        see: "The fields on the **Business details** card. Customers see these words on a message and on your booking page.",
      },
      {
        text: "Set **Alert email** and **Alert phone** on the **Notifications** card.",
        see: "Where the alert about a failed send or a broken connection goes.",
      },
      {
        text: "Read **Booking link** and **Review link** on the **Links** card.",
        see: "The two links your messages carry. **Review link** stays empty until a review link is set.",
      },
      {
        text: "Press **Save settings**.",
        see: "The toast **Settings saved** and **Your settings were saved.**.",
      },
      {
        text: "To try the email your customer gets, press **Send a test message** and read [[setup/send-a-test-message]].",
        see: "The **Send a test message** screen.",
      },
    ],
    ifThisDoesNotWork: [
      "If **Connections** shows that a connection did not complete, read **That connection did not complete. Try again.** and press the provider again.",
      "If a save fails, read the line beside the field. A failed save leaves the old value in place.",
      "If your role cannot change settings, the fields are read only. Ask the business owner.",
    ],
    whatHappensNext:
      "Read [[setup/send-a-test-message]] to check the words a customer sees, or [[inbox-messages/messages]] to connect a channel.",
    related: ["setup/send-a-test-message", "setup/set-your-time-zone", "inbox-messages/messages"],
    shots: [
      { step: 1, width: 1440, src: "/help/account/settings/step-1-1440.png", alt: "Settings with Connected accounts first, then Business details and Notifications." },
      { step: 1, width: 390, src: "/help/account/settings/step-1-390.png", alt: "Settings on a phone, starting with the Connected accounts card." },
      { step: 2, width: 1440, src: "/help/account/settings/step-2-1440.png", alt: "The Business details card with Business name, Contact name, Contact email, Contact phone and Brand color." },
      { step: 2, width: 390, src: "/help/account/settings/step-2-390.png", alt: "The Business details fields stacked on a phone." },
      { step: 3, width: 1440, src: "/help/account/settings/step-3-1440.png", alt: "The Notifications card with Alert email and Alert phone." },
      { step: 3, width: 390, src: "/help/account/settings/step-3-390.png", alt: "The Notifications card on a phone." },
      { step: 4, width: 1440, src: "/help/account/settings/step-4-1440.png", alt: "The Links card with Booking link and Review link." },
      { step: 4, width: 390, src: "/help/account/settings/step-4-390.png", alt: "The Links card on a phone." },
      { step: 5, width: 1440, src: "/help/account/settings/step-5-1440.png", alt: "The Save settings press, the line Your settings are saved, and the toast Settings saved." },
      { step: 5, width: 390, src: "/help/account/settings/step-5-390.png", alt: "The Save settings press and the saved toast on a phone." },
      { step: 6, width: 1440, src: "/help/account/settings/step-6-1440.png", alt: "The Test message card with its Send a test message press." },
      { step: 6, width: 390, src: "/help/account/settings/step-6-390.png", alt: "The Test message card on a phone." },
    ],
    source:
      "app/(client)/settings/page.tsx; components/client/TenantSettingsForm.tsx; components/shared/ConnectionsSection.tsx; lib/toast.ts",
    labels: [
      "Settings",
      "Business details",
      "Business name",
      "Contact name",
      "Contact email",
      "Contact phone",
      "Brand color",
      "Notifications",
      "Alert email",
      "Alert phone",
      "Links",
      "Booking link",
      "Review link",
      "Save settings",
      "Settings saved",
      "Your settings were saved.",
      "Connections",
      "Test message",
      "Send a test message",
      "That connection did not complete. Try again.",
    ],
    routes: ["/settings", "/settings/test-message"],
  },

  {
    topic: "account",
    slug: "support",
    section: "Get help",
    title: "Ask support for help",
    answer:
      "**Support** lists the tickets you sent and the replies from pr-axis. Open a ticket to read it, or press **New ticket** to ask a question.",
    steps: [
      {
        text: "Open **Support**. Read the guides first, because the answer may already be there.",
        see: "The **Browse guides** press and the **New ticket** press.",
      },
      {
        text: "Narrow the list with the status filter or the search field.",
        see: "The tickets that match. Each row shows its number, its status, its category and when it last changed.",
      },
      {
        text: "Press a ticket title to read the whole conversation.",
        see: "The ticket page with every reply, oldest first.",
      },
      {
        text: "Press **New ticket** to ask a new question.",
        see: "The **New ticket** page with the title and the message fields.",
      },
    ],
    ifThisDoesNotWork: [
      "If the list reads **No tickets yet**, you have not sent one. Press **New ticket** to ask.",
      "If a search finds nothing, read **No tickets match** and press **Clear filters**.",
    ],
    whatHappensNext:
      "Read [[account/settings]] to change a detail yourself, or open the help guide that covers the screen you are on.",
    related: ["account/settings", "start-here/the-dashboard"],
    shots: [
      { step: 1, width: 1440, src: "/help/account/support/step-1-1440.png", alt: "The Support page with Browse guides, New ticket, the search field and the status filter." },
      { step: 1, width: 390, src: "/help/account/support/step-1-390.png", alt: "The Support page on a phone, with its two presses and the filter." },
      { step: 2, width: 1440, src: "/help/account/support/step-2-1440.png", alt: "The ticket list narrowed by the word Test, with PR-1163 in the result." },
      { step: 2, width: 390, src: "/help/account/support/step-2-390.png", alt: "The narrowed ticket list on a phone." },
      { step: 3, width: 1440, src: "/help/account/support/step-3-1440.png", alt: "The ticket page with the conversation from the first message." },
      { step: 3, width: 390, src: "/help/account/support/step-3-390.png", alt: "The ticket page on a phone." },
      { step: 4, width: 1440, src: "/help/account/support/step-4-1440.png", alt: "The New ticket page with its Title, Category, Priority and Description fields." },
      { step: 4, width: 390, src: "/help/account/support/step-4-390.png", alt: "The New ticket form on a phone." },
    ],
    source:
      "app/(client)/support/page.tsx; app/(client)/support/new/page.tsx; app/(client)/support/[ticketId]/page.tsx; lib/tickets.ts",
    labels: [
      "Support",
      "Browse guides",
      "New ticket",
      "No tickets yet",
      "No tickets match",
      "Clear filters",
      "status",
    ],
    routes: ["/support", "/support/new", "/support/[ticketId]", "/support/guides"],
  },

  {
    topic: "calendar-reviews",
    slug: "your-calendar",
    section: "The calendar",
    title: "Your calendar",
    answer:
      "**Calendar** shows the bookings you take. Read a month or a week, open a day, and copy your booking link so a customer can pick a time.",
    steps: [
      {
        text: "Open **Calendar**.",
        see: "The week opens with the selected day highlighted. Use **Copy booking link** to share your booking page when it is available.",
      },
      {
        text: "Press **Month** or **Week**.",
        see: "A month grid or a row of seven dates. In **Week**, each date shows how many visits it has.",
      },
      {
        text: "Use the arrows to move by a week or month. Press **Today** to come back.",
        see: "The date range changes with the bookings.",
      },
      {
        text: "Press a day to read its bookings.",
        see: "The day with its times, the customer and the service.",
      },
      {
        text: "In **Month**, read **Upcoming bookings** under the grid.",
        see: "The next five bookings, or **No upcoming bookings**.",
      },
      {
        text: "Open **Visits** to see every visit coming up and every visit before today.",
        see: "**Upcoming** lists today and later, **Past** lists earlier visits, and the filters narrow by the person who serves it or by service.",
      },
      {
        text: "To make a visit repeat, press **Add visit**, choose **Repeats**, and choose **How many visits**. Press **Add visit** to save them all.",
        see: "**Does not repeat**, **Every week**, **Every 2 weeks** or **Every 4 weeks**, and **How many visits** from 2 to 26.",
      },
      {
        text: "The word for the work is your business's own. Open **Settings** and choose **Visit**, **Session**, **Call**, **Project** or **Booking** under **What do you call the work?** to change it.",
        see: "The menu, the calendar and the **Visits** list use your word, and the choice saves with your other business settings.",
      },
      {
        text: "To sync another calendar, press **Connect**, or open **Settings, Connections**.",
        see: "**Google Calendar connected.** when the sync is on.",
      },
    ],
    ifThisDoesNotWork: [
      "If the month reads **No bookings this month**, no booking falls in it. Press the arrow to the next month, or share your booking link.",
      "If the page says **Connect your calendar to sync bookings.**, the sync is off. Press **Connect**.",
    ],
    whatHappensNext:
      "Read [[calendar-reviews/reviews]] to ask for a review after a job, or [[booking/the-booking-page]] to see the page a customer books on.",
    related: ["calendar-reviews/reviews", "booking/the-booking-page", "account/settings"],
    source:
      "app/(client)/calendar/page.tsx; components/client/AppointmentMonth.tsx; components/client/calendar/CalendarContent.tsx",
    labels: [
      "Calendar",
      "Your bookings for the month.",
      "Month",
      "Week",
      "Today",
      "Copy booking link",
      "Select a day to see bookings and availability.",
      "Upcoming bookings",
      "No upcoming bookings",
      "No bookings this month",
      "Add visit",
      "Repeats",
      "Does not repeat",
      "Every week",
      "Every 2 weeks",
      "Every 4 weeks",
      "How many visits",
      "Visits",
      "Upcoming",
      "Past",
      "Connect",
      "Connect your calendar to sync bookings.",
      "Google Calendar connected.",
      "Settings",
      "Connections",
    ],
    routes: ["/calendar", "/settings"],
  },

  {
    topic: "calendar-reviews",
    slug: "reviews",
    section: "Reviews",
    title: "Reviews after a job",
    answer:
      "**Reviews** separates customer feedback, past requests and people you can ask. Reviews left on Google stay on Google.",
    steps: [
      {
        text: "Open **Reviews**.",
        see: "**Received** shows the newest ratings first. Use **Read full review** to expand a long answer.",
      },
      {
        text: "Choose **Requests** to see who you asked and when.",
        see: "Choose **Left a review** for answers or **No review yet** for outstanding requests.",
      },
      {
        text: "To check a saved Google link, expand **Google review link**.",
        see: "The address and a button to copy it.",
      },
      {
        text: "If you manage reviews, press **Review settings**.",
        see: "Choose where customers leave a review.",
      },
    ],
    ifThisDoesNotWork: [
      "If the list is empty, check **Ask for reviews** for people you can ask.",
      "If the Google link is missing, ask the business owner to check **Review settings**.",
      "If you see **Ask the business owner to change the review link or message wording.**, your role cannot change it.",
    ],
    whatHappensNext:
      "Read [[calendar-reviews/your-calendar]] to see the bookings a review follows, or [[account/settings]] to change the link.",
    related: ["calendar-reviews/your-calendar", "account/settings", "pipeline/won-and-lost"],
    source: "app/(client)/reviews/page.tsx; components/client/reviews/ReviewsContent.tsx; lib/db/reviews.ts",
    labels: [
      "Reviews",
      "Who you asked for a review, and who followed through.",
      "Received",
      "Read full review",
      "Requests",
      "Ask for reviews",
      "Google review link",
      "Customer",
      "Requested",
      "Review",
      "Waiting",
      "Left a review",
      "No review requests yet",
      "No review yet",
      "Review settings",
      "Review link",
      "Links",
      "Settings",
      "Ask the business owner to change the review link or message wording.",
    ],
    routes: ["/reviews", "/settings"],
  },


  {
    topic: "calendar-reviews",
    slug: "ask-for-a-review",
    section: "Reviews",
    title: "Ask for a review and read the answer",
    answer:
      "Use **Ask for reviews** to find people you served but have not asked yet. Each person gets one email with a link.",
    steps: [
      {
        text: "Open **Reviews**, choose **Ask for reviews** and read **Served, never asked**.",
        see: "Each person shows the day the job was done.",
      },
      {
        text: "Press **Ask for a review** on one row, or **Ask all** to ask everyone on the list.",
        see: "**Ask all** names the count before it sends anything.",
      },
      {
        text: "Read the row. It says **Asked** with the day and the time.",
        see: "**Already asked today.** means the request went out today, so nothing is sent twice.",
      },
      {
        text: "Choose **Received** to read answers left on your own review page.",
        see: "A review with stars and no words says **Only stars, no words.**",
      },
    ],
    ifThisDoesNotWork: [
      "If the row reads **Not sent** and offers **Try again**, the message did not send. Press **Try again**.",
      "If the row says **No email address on file.**, add the email on the person's card first.",
    ],
    whatHappensNext:
      "Read [[calendar-reviews/where-a-review-is-left]] to choose the page your customer answers on, or [[calendar-reviews/reviews]] to see every request.",
    related: [
      "calendar-reviews/reviews",
      "calendar-reviews/where-a-review-is-left",
      "account/settings",
    ],
    source:
      "app/(client)/reviews/ask.ts; components/client/reviews/ReviewsContent.tsx; components/client/reviews/AskForReview.tsx; lib/db/reviews.ts",
    labels: [
      "Reviews",
      "Served, never asked",
      "Ask for a review",
      "Ask all",
      "Asked",
      "Already asked today.",
      "Not sent",
      "Try again",
      "Received",
      "Ask for reviews",
      "Only stars, no words.",
      "No review has come back yet.",
    ],
    routes: ["/reviews"],
  },

  {
    topic: "calendar-reviews",
    slug: "where-a-review-is-left",
    section: "Reviews",
    title: "Where a review is left",
    answer:
      "In **Settings**, the card **Where people leave a review** chooses the page a customer answers on. Pick **Our review page**, or pick **Your Google review page** and paste your link.",
    steps: [
      {
        text: "Open **Settings** and find **Where people leave a review**.",
        see: "The card sits with your other business settings.",
      },
      {
        text: "Choose **Our review page** or **Your Google review page** under **Where should people go?**.",
        see: "Our page asks for a star rating, a name and a few words. One link works once.",
      },
      {
        text: "For Google, paste the whole link under **Your Google review link** and press **Save**.",
        see: "The link must start with https:// and a real domain.",
      },
      {
        text: "Read the line under the choice. **Reviews left on Google stay on Google. This app does not read them.**",
        see: "A Google review never appears on the Reviews page.",
      },
    ],
    ifThisDoesNotWork: [
      "If the card reads **Type the full Google review link. It must start with https:// and a real domain.**, paste the address from your browser, starting with https://.",
      "If you see **Ask the business owner to change this setting.**, your role cannot change it.",
    ],
    whatHappensNext:
      "Read [[calendar-reviews/ask-for-a-review]] to send a request, or [[calendar-reviews/reviews]] to see who was asked.",
    related: [
      "calendar-reviews/reviews",
      "calendar-reviews/ask-for-a-review",
      "account/settings",
    ],
    source:
      "components/client/ReviewSettingsCard.tsx; app/(client)/settings/review-actions.ts; supabase/migrations/20261214000600_reviews.sql",
    labels: [
      "Where people leave a review",
      "Where should people go?",
      "Our review page",
      "Your Google review page",
      "Your Google review link",
      "Reviews left on Google stay on Google. This app does not read them.",
      "Type the full Google review link. It must start with https:// and a real domain.",
      "Ask the business owner to change this setting.",
    ],
    routes: ["/settings"],
  },
  {
    topic: "calendar-reviews",
    slug: "quotes",
    section: "Quotes",
    title: "Make a quote and send it to the customer",
    answer:
      "**Quotes** holds the prices you give one person for one job. Press **New quote**, add the lines, then press **Send to customer**. The customer opens one link and answers.",
    steps: [
      {
        text: "Open **Quotes** and press **New quote**.",
        see: "Start in **All** or choose a status. Each row shows the person, amount and status. Unanswered quotes past their end date appear in **Expired**.",
      },
      {
        text: "To see the quotes for one company, open the company page and press **See all quotes** under **What is in play?**.",
        see: "**Quotes** with the line **Quotes for this company.** and only that company's quotes.",
      },
      {
        text: "Type a **Title**, choose the **Person**, then press **Save as draft**.",
        see: "**Person** opens a list you can search. The quote needs one line before it saves.",
      },
      {
        text: "Add the work with **Add line**. Type the **Quantity** and the **Unit price**.",
        see: "The **Total** at the bottom of the lines follows what you type.",
      },
      {
        text: "Set **Valid until** if the price should end on a day.",
        see: "An empty **Valid until** reads **No end date**, and the quote never ends.",
      },
      {
        text: "Open the saved quote and press **Send to customer**.",
        see: "The customer gets one email with one link. The quote reads **Sent**.",
      },
      {
        text: "Read the answer when it comes back.",
        see: "**The customer answered this quote on** with the day and the time. The **Mark accepted** and **Mark declined** presses go away, so an owner cannot change the customer's answer.",
      },
      {
        text: "The customer can press **Print or save this quote** on the link to keep a copy or print it.",
        see: "The printed sheet shows the business, quote number and title, the dates, the customer, the lines with quantity, unit price and amount, the total and the state: **Open**, **Accepted**, **Declined** or **Expired**.",
      },
      {
        text: "To quote the same work again, press **Make a copy** on the quote page or in the quote list.",
        see: "A new draft opens with the same customer, lines and note, under a new quote number. The first quote stays as it was. Change the lines, then send the copy.",
      },
      {
        text: "Choose **Needs a nudge** above the list to see quotes that need a follow-up.",
        see: "The chip shows how many quotes need one. Each row says why in words, for example Past the valid-until day, 2 days. or Sent 4 days ago, no answer. The chip is hidden when no quote needs a nudge.",
      },
    ],
    ifThisDoesNotWork: [
      "If the send says **This person has no email address. Add one before you send.**, add the email on the person's card first.",
      "If a quote is past its end date, it reads **Expired** and the presses close. Make a new quote for the customer.",
      "If a quote is answered, declined or past its end date, the send press goes away and the page reads **This quote is closed. Make a new quote to send again.**",
      "If the customer's link reads **This quote has already been answered.**, the answer is saved. Read it on the quote in the app.",
      "If **Needs a nudge** shows no quotes, read **Nothing is waiting on you. Every quote is answered or still in time.**",
    ],
    whatHappensNext:
      "Open **Services** and select a name in **Service catalog** to check the description, price and length. When bookings are on, check the status chart and recent bookings. The estimate uses today's price and includes cancellations. Choose a service on a new quote to fill its first line.",
    related: ["calendar-reviews/reviews", "account/settings", "contacts-companies/the-companies-page"],
    source:
      "app/(client)/quotes/; app/q/[token]/; components/client/quotes/; components/quote/; components/client/company/CompanyContentBlocks.tsx; lib/quotes-words.ts; lib/db/quotes.ts; lib/db/quote-links.ts; lib/quote-sheet.ts",
    labels: [
      "Quotes",
      "New quote",
      "All",
      "Expired",
      "Services",
      "Service catalog",
      "Title",
      "Person",
      "Save as draft",
      "Add line",
      "Quantity",
      "Unit price",
      "Total",
      "Valid until",
      "No end date",
      "Send to customer",
      "Mark sent",
      "Mark accepted",
      "Mark declined",
      "Expired",
      "Print or save this quote",
      "Open",
      "Accepted",
      "Declined",
      "This quote is closed. Make a new quote to send again.",
      "Make a copy",
      "Needs a nudge",
      "Nothing is waiting on you. Every quote is answered or still in time.",
      "The customer answered this quote on",
      "The customer answered this quote. The accepted and declined buttons are closed so their answer stands.",
      "See all quotes",
      "Quotes for this company.",
    ],
    routes: ["/quotes", "/quotes/new", "/services"],
  },
  {
    topic: "calendar-reviews",
    slug: "invoices",
    section: "Invoices",
    title: "Make an invoice from an accepted quote",
    answer:
      "**Invoices** holds the bills you make from accepted quotes. Press **Make an invoice** on an accepted quote to copy its lines, then press **Mark as sent** when it goes to the customer. The app does not take money.",
    steps: [
      {
        text: "Open **Quotes**, then open a quote that reads **Accepted**.",
        see: "The quote page shows **Make an invoice** above the quote.",
      },
      {
        text: "Press **Make an invoice**.",
        see: "A draft invoice opens under the next invoice number, for example **INV-0007**, with the customer, company, lines and prices copied. The issue day is today and the due day is 14 days later. The quote stays **Accepted** and is not changed.",
      },
      {
        text: "Press **Mark as sent** when the invoice goes to the customer.",
        see: "The state reads **Sent** and the page shows the day it changed. The invoice stays open for payment.",
      },
      {
        text: "Press **Mark as paid** when the customer pays.",
        see: "The state reads **Paid**. This records what you tell it; the app does not take the money itself. A paid invoice cannot go back.",
      },
      {
        text: "Press **Void this invoice** to close an invoice you will not collect.",
        see: "The state reads **Void** and the invoice stays in the list. A void invoice cannot go back or be deleted, and a sent invoice is never deleted.",
      },
      {
        text: "Open **Invoices** to see every invoice, newest first.",
        see: "Each row shows the number, customer, issue day, due day, total and state. Choose **All**, **Draft**, **Sent**, **Paid** or **Void** to filter the list. The summary line adds only open invoices, for example **4 open, $5,200 unpaid. 2 past the due day.**",
      },
      {
        text: "Open an invoice to read the quote it came from.",
        see: "**From quote** with a link back to the quote. The quote can be invoiced more than once.",
      },
    ],
    ifThisDoesNotWork: [
      "If **Make an invoice** is missing, the quote is not **Accepted** yet. Send the quote and wait for the answer, or press **Mark accepted**.",
      "If a paid or void invoice shows no presses, that is expected. The invoice cannot go back.",
    ],
    whatHappensNext:
      "Send the invoice to the customer yourself, then press **Mark as sent**. When the customer pays, press **Mark as paid**.",
    related: ["calendar-reviews/quotes", "contacts-companies/the-companies-page", "account/settings"],
    source:
      "app/(client)/invoices/; app/(client)/quotes/[id]/page.tsx; components/client/invoices/; lib/invoice-words.ts; lib/db/customer-invoices.ts; supabase/migrations/20261215001000_customer_invoices.sql",
    labels: [
      "Invoices",
      "Make an invoice",
      "Mark as sent",
      "Mark as paid",
      "Void this invoice",
      "Accepted",
      "Draft",
      "Sent",
      "Paid",
      "Void",
      "All",
      "From quote",
      "Issue day",
      "Due day",
      "Invoice state",
      "Accepted quotes",
      "The app does not take money. Mark as paid only records what you tell it.",
    ],
    routes: ["/invoices", "/invoices/[id]"],
  },
  {
    topic: "booking",
    slug: "the-booking-page",
    section: "Booking",
    title: "Booking and Appointments",
    answer:
      "**Booking and Appointments** lists the bookings your public page takes and the rules it follows. Set your opening hours first, then share the link.",
    steps: [
      {
        text: "Open **Booking and Appointments**.",
        see: "**Your bookings and the rules your public booking page follows.**",
      },
      {
        text: "Read the **Booking settings** press, and set the hours and the length of a slot.",
        see: "The **Booking settings** panel with its **Overview** and **Settings** sections.",
      },
      {
        text: "If the page reads **Set your opening hours first**, press the press under it, which names the screen that holds your hours.",
        see: "The screen that holds your opening hours.",
      },
      {
        text: "Filter the list, then read a booking.",
        see: "The customer, the time and the service, and **Previous** and **Next** when the list runs past one page.",
      },
    ],
    ifThisDoesNotWork: [
      "If the list reads **No bookings yet**, no customer has booked. Share the booking link from **Settings** or **Calendar**.",
      "If a filter matches nothing, read **No matching bookings** and clear the filter.",
    ],
    whatHappensNext:
      "Read [[calendar-reviews/your-calendar]] to read the same bookings in a month, or [[account/settings]] to copy the booking link.",
    related: ["calendar-reviews/your-calendar", "account/settings", "booking/the-booking-page"],
    source:
      "app/(client)/booking/page.tsx; components/client/BookingAppointments.tsx; components/client/BookingSettingsPanel.tsx; lib/booking-filters.ts",
    labels: [
      "Booking and Appointments",
      "Your bookings and the rules your public booking page follows.",
      "Booking settings",
      "Overview",
      "Set your opening hours first",
      "No bookings yet",
      "No matching bookings",
      "Previous",
      "Next",
    ],
    routes: ["/booking", "/booking/details/[id]", "/settings"],
  },
  {
    topic: "booking",
    slug: "change-or-cancel-a-booking",
    section: "Booking",
    title: "A customer changes or cancels a booking",
    answer:
      "Every customer who books online gets their own link to that one booking. The link opens a page where the customer cancels it or moves it to another free time. No sign-in and no email are needed, and you see the change in **Calendar** straight away.",
    steps: [
      {
        text: "Find the link in the booking message the customer got. It ends in a long code, such as `https://your-site/manage/8f3c...`.",
        see: "A link that ends with a long string of letters and numbers.",
      },
      {
        text: "The customer opens the link and reads **Your booking**: the business name, the time, the length and how the two of you meet.",
        see: "A page with the booking, a **Cancel this booking** button and a list of free times.",
      },
      {
        text: "To cancel, the customer presses **Cancel this booking**. The time is free again at once.",
        see: "The sentence **Your booking is cancelled. The time is free for someone else now.**",
      },
      {
        text: "To move, the customer presses a time under **Move it to another time**. The booking keeps the same customer and the same link.",
        see: "The sentence **Your booking is moved. The business has the new time.**",
      },
    ],
    ifThisDoesNotWork: [
      "The page says **We could not find that booking**. The link is old or typed wrong; send it again from the booking message.",
      "The page says it is too close to the start time. A customer can change a booking until 12 hours before it starts; after that, take the change yourself in **Calendar**.",
      "The page says the booking cannot be changed online. That business is paused or closed to online bookings, so take the change yourself.",
    ],
    whatHappensNext:
      "A cancel or a move writes a row in the customer's audit log, and one email goes to the business's notify address when it has one. Read [[calendar-reviews/your-calendar]] for the new time.",
    related: ["booking/the-booking-page", "calendar-reviews/your-calendar"],
    source:
      "app/manage/[token]/page.tsx; lib/db/appointment-manage.ts; lib/appointment-manage.ts; supabase/migrations/20261214000300_appointment_manage.sql",
    labels: [
      "Your booking",
      "Cancel this booking",
      "Move it to another time",
      "Your booking is cancelled. The time is free for someone else now.",
      "Your booking is moved. The business has the new time.",
    ],
    routes: ["/booking", "/manage/[token]"],
  },

  {
    topic: "pipeline",
    slug: "the-board-tabs-and-filters",
    section: "The board",
    title: "The board, the list and the filters",
    answer:
      "**Pipeline** shows the same deals two ways: a board of columns, and a list of rows. Search, filter, and pick a pipeline when your plan has more than one.",
    steps: [
      {
        text: "Open **Pipeline**. The description reads **Every card is a deal. Drag a card forward, or open it to change its stage.**",
        see: "The board of columns, and the **Board** and **List** views.",
      },
      {
        text: "Press **List** to read the same deals as rows: **Opportunity**, **Company**, **Contact**, **Stage**, **Value**, **Expected close**, **Last activity** and **Created**.",
        see: "A sortable table. Each column header sorts the rows.",
      },
      {
        text: "Type in **Search opportunities**. The box reads **Search title, name, company, phone or email**.",
        see: "The cards or rows that match the words.",
      },
      {
        text: "Press **Filters**, then pick a **Source**, a **Tag**, an **Activity** or a **Stage**.",
        see: "The board with only the deals that match, each active filter shown as a chip. Press **Hide filters** to put the fields away.",
      },
      {
        text: "Pick a pipeline in the **Pipeline** list when your plan holds more than one. The default pipeline carries **(default)**.",
        see: "The columns of the pipeline you picked.",
      },
      {
        text: "Drag a card to another column, or open the card and change its stage.",
        see: "The toast **Stage changed** and **Name moved to Stage.**",
      },
    ],
    ifThisDoesNotWork: [
      "If the board reads **No leads on the board**, no open deal matches. Clear the filters or the search first.",
      "If a card moves back to its column, the save failed and the app shows **Not saved** with **Retry**.",
      "If the columns are empty, open **Leads** and win or move a person onto the board.",
      "If you are the owner, **Archived deals** opens the deals that left the board.",
    ],
    whatHappensNext:
      "Read [[pipeline/the-columns-and-stages]] to learn each column, or [[pipeline/won-and-lost]] to close a deal.",
    related: ["pipeline/the-columns-and-stages", "pipeline/won-and-lost", "pipeline/what-the-board-shows"],
    source:
      "app/(client)/pipeline/page.tsx; components/client/PipelineView.tsx; agents/specs/leads-companies.md step 3",
    labels: [
      "Pipeline",
      "Every card is a deal. Drag a card forward, or open it to change its stage.",
      "Board",
      "List",
      "Opportunity",
      "Company",
      "Contact",
      "Stage",
      "Value",
      "Expected close",
      "Last activity",
      "Created",
      "Search opportunities",
      "Search title, name, company, phone or email",
      "Filters",
      "Hide filters",
      "Source",
      "Tag",
      "Activity",
      "Stage changed",
      "No leads on the board",
      "Not saved",
      "Retry",
      "Archived deals",
      "(default)",
    ],
    routes: ["/pipeline", "/pipeline/archive", "/leads"],
  },
] as const;

export type HelpTreeArticle = { href: string; title: string };
export type HelpTreeSection = { title: string; articles: HelpTreeArticle[] };
export type HelpTreeTopic = {
  id: string;
  title: string;
  comingSoon: boolean;
  sections: HelpTreeSection[];
};

export function articlePath(article: HelpArticle): string {
  return `${article.topic}/${article.slug}`;
}

export function articleHref(article: HelpArticle): string {
  return `/support/guides/${articlePath(article)}`;
}

export function getTopic(topicId: string): HelpTopic | undefined {
  return TOPICS.find((topic) => topic.id === topicId);
}

export function getArticle(topicId: string, slug: string): HelpArticle | undefined {
  return ARTICLES.find((article) => article.topic === topicId && article.slug === slug);
}

export function getArticleByPath(path: string): HelpArticle | undefined {
  const [topicId, slug] = path.split("/");
  if (!topicId || !slug) return undefined;
  return getArticle(topicId, slug);
}

export function relatedArticles(article: HelpArticle): HelpArticle[] {
  return article.related.flatMap((path) => {
    const found = getArticleByPath(path);
    return found ? [found] : [];
  });
}

/** Every article in the tree's own order: topic, then section, then article. */
export function articleOrder(): HelpArticle[] {
  return buildHelpTree().flatMap((topic) =>
    topic.sections.flatMap((section) =>
      section.articles.flatMap((entry) => {
        const article = getArticleByPath(entry.href.slice("/support/guides/".length));
        return article ? [article] : [];
      }),
    ),
  );
}

/** The article before and after this one in the tree, so the reader can walk it. */
export function articleNeighbours(article: HelpArticle): {
  previous?: HelpArticle;
  next?: HelpArticle;
} {
  const order = articleOrder();
  const at = order.findIndex(
    (entry) => entry.topic === article.topic && entry.slug === article.slug,
  );
  if (at < 0) return {};
  return {
    previous: at > 0 ? order[at - 1] : undefined,
    next: at < order.length - 1 ? order[at + 1] : undefined,
  };
}

/**
 * Topics to read next, picked from the tree so nothing goes stale: the
 * article's own topic, then the topics its Related entries point into, then
 * the next topic in the tree.
 */
export function recommendedTopics(article: HelpArticle, limit = 3): HelpTopic[] {
  const tree = buildHelpTree().filter((topic) => topic.sections.length > 0);
  const ids = tree.map((topic) => topic.id);
  const picks: string[] = [];
  const add = (id: string | undefined) => {
    if (!id || picks.includes(id) || !ids.includes(id)) return;
    picks.push(id);
  };

  add(article.topic);
  for (const path of article.related) add(getArticleByPath(path)?.topic);
  const at = ids.indexOf(article.topic);
  for (let step = 1; step <= ids.length && picks.length < limit; step += 1) {
    add(ids[(at + step) % ids.length]);
  }

  return picks.slice(0, limit).flatMap((id) => {
    const topic = TOPICS.find((entry) => entry.id === id);
    return topic ? [topic] : [];
  });
}

export function firstArticleHref(topicId: string): string | null {
  const first = ARTICLES.find((article) => article.topic === topicId);
  return first ? articleHref(first) : null;
}

/** Topic order from TOPICS, section order and article order from ARTICLES. */
export function buildHelpTree(): HelpTreeTopic[] {
  return TOPICS.map((topic) => {
    const sections: HelpTreeSection[] = [];
    for (const article of ARTICLES) {
      if (article.topic !== topic.id) continue;
      let section = sections.find((entry) => entry.title === article.section);
      if (!section) {
        section = { title: article.section, articles: [] };
        sections.push(section);
      }
      section.articles.push({ href: articleHref(article), title: article.title });
    }
    return {
      id: topic.id,
      title: topic.title,
      comingSoon: Boolean(topic.comingSoon) && sections.length === 0,
      sections,
    };
  });
}
