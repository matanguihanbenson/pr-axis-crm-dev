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
    id: "projects",
    title: "Projects",
    summary: "Work that runs for a while, with its stage and due date.",
  },
  {
    id: "reports",
    title: "Reports",
    summary: "Money, visits and deals from your records for the range you pick.",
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
    summary: "Add, edit, turn on or off, and delete an automation.",
  },
  {
    id: "booking",
    title: "Booking",
    summary: "Booking hours, the link, the page a customer sees, and paused businesses.",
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
      "pr-axis CRM keeps the people who contact your business, the next step for each one, the messages you send to them, the work you do, and the bills you send in one place. The menu on the left holds every part of the app. At the top of the help page, type in the search box to filter articles by words in the title and the article text.",
    steps: [
      {
        text: "Open **Dashboard**. For a new business, **Set up your business** sits above **Today** until the four steps are done, the business has a client and an invoice, or someone presses **Hide this**. The page also shows four numbers for today: **New leads today**, **Replies waiting**, **Bookings today**, and **Jobs done this week**.",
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
        text: "Open **Calendar** to see your visits. Open **Visits** to see every visit today and later, and every visit before today. Open **Booking and Appointments** to see the visits customers make themselves.",
        see: "**Upcoming**, **Past**, and the filters on **Visits**.",
      },
      {
        text: "Open **Reviews** to see who you asked for a review and who left one.",
      },
      {
        text: "Open **Quotes** to make a quote for a customer, and **Invoices** to bill an accepted quote and record payments.",
        see: "**New quote**, **Send this invoice**, **Record a payment**, and **Still owed**.",
      },
      {
        text: "Open **Projects** to see work that runs for a while, with its stage and due date.",
        see: "The stage counts above the list, and **Add project** to add the first one.",
      },
      {
        text: "Open **Settings** to change your business details, the word for the work, your alert addresses, your links, your fields, and your connected accounts.",
        see: "The tabs **Business**, **Team**, **Money**, **Email**, **Bookings**, and **Connections** at the top. **Business** holds **What do you call the work?**, **Business details**, **Notifications**, **Links**, and **Open Your fields**. **Team** holds **Open Users**, **Invite member** and **Close my account**. **Money** holds **What your plan includes**, **Plan**, **How to pay**, and **Module store**. **Email** holds **Email templates**, **Send a test message**, and **Where people leave a review**. **Connections** holds **Connected accounts**.",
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
      "Set up your business",
      "Today",
      "Hide this",
      "Needs you today",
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
      "Visits",
      "Quotes",
      "Invoices",
      "Projects",
      "New quote",
      "Send this invoice",
      "Record a payment",
      "Still owed",
      "Add project",
      "What do you call the work?",
      "Open Your fields",
      "Send a test message",
      "Business details",
      "Notifications",
      "Links",
      "Business",
      "Team",
      "Money",
      "Email",
      "Bookings",
      "Connections",
      "Open Users",
      "Plan and payment",
      "Email templates",
      "Where people leave a review",
      "Connected accounts",
      "Invite member",
      "Close my account",
    ],
    routes: [
      "/dashboard",
      "/leads",
      "/contacts",
      "/pipeline",
      "/messages",
      "/calendar",
      "/visits",
      "/booking",
      "/reviews",
      "/quotes",
      "/invoices",
      "/projects",
      "/settings",
      "/settings/fields",
      "/settings/emails",
      "/settings/plan",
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
        text: "A business is one shop or company in your account. The top of the sidebar shows the business you are working in. If you have more than one, the business menu below the sidebar header moves you between them. If you own the business, the same menu shows one **Available Slot** row per open place, each with **Add a business** as its second line, and ends with **Add a business**.",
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
    source: "agents/specs/businesses.md section 0, the words; agents/specs/leads-companies.md",
    labels: ["Leads", "Contacts", "Pipeline", "Calendar", "Messages", "Available Slot", "Add a business"],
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
        text: "If you have more than one business, open the business menu below the sidebar header and pick the business you want.",
        see: "The sidebar header shows the new business name and logo, with its plan below the name.",
      },
      {
        text: "Read the **Set up your business** card on the **Dashboard**, above **Today**. It lists four first jobs for a new business: **Add your first client**, **Create your first invoice**, **Connect your payments**, and **Set up your business details**.",
        see: "Each row shows an open circle or **Done**, and a press opens the page where you do the job. Press **Hide this** to hide the card for the business.",
      },
      {
        text: "Open **Settings** and check **Business name**, **Currency**, **Contact email**, and **Alert email**. Press **Save settings** after a change.",
        see: "The toast **Settings saved** and **Your settings were saved.** **Currency** sets the money used on invoices and totals.",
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
    source:
      "app/(client)/dashboard/page.tsx; components/client/FirstRunChecklist.tsx; lib/first-run-checklist.ts; lib/db/first-run-checklist.ts",
    labels: [
      "Dashboard",
      "Set up your business",
      "Today",
      "Hide this",
      "Done",
      "Add your first client",
      "Create your first invoice",
      "Connect your payments",
      "Set up your business details",
      "Settings",
      "Business name",
      "Currency",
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
    topic: "start-here",
    slug: "set-up-your-workspace",
    section: "Your first day",
    title: "Set up your business",
    answer:
      "The **Set up your business** card on the **Dashboard** lists four first jobs for a new business. Each job links to the page where you do it. A row says **Done** when the business records show the job is finished. The card hides itself when all four are done, when the business has both a client and an invoice, or after someone presses **Hide this**.",
    steps: [
      {
        text: "Open **Dashboard** and find **Set up your business** above **Today**.",
        see: "The line **Four steps to get started. Each step opens the page where you do it.**, four rows with an open circle or **Done**, and **Hide this**.",
      },
      {
        text: "Press **Add your first client** to open **Contacts**, then press **Add person** and save the person.",
        see: "**Done** shows when the business has at least one live client in **Contacts**.",
      },
      {
        text: "Press **Create your first invoice** to open **Invoices**, then follow the page to make and save an invoice.",
        see: "**Done** shows when the business has at least one saved invoice, including a draft.",
      },
      {
        text: "Press **Connect your payments** to open **Integrations** in **Settings** and check the **Payments** row.",
        see: "**Done** shows when a payment provider key is saved for the business.",
      },
      {
        text: "Press **Set up your business details** to open **Business details** in **Settings**. Set **Business name**, **Currency** and **Logo**, then press **Save settings**.",
        see: "**Done** shows when **Business name** and **Currency** are filled in. **Logo** is optional.",
      },
      {
        text: "Press **Hide this** when you do not want the card.",
        see: "The card stays hidden for the whole business after a page reload. It also hides itself when all four rows show **Done**, or when the business already has a client and an invoice.",
      },
    ],
    ifThisDoesNotWork: [
      "If a row does not show **Done** after you saved the record, open the page from the row and check that the save worked.",
      "A hidden card stays hidden for the business when you come back.",
    ],
    whatHappensNext:
      "Once the four steps are done, work from **Today** and the rest of the **Dashboard** every day. Read [[setup/send-a-test-message]] to check a message in your own inbox.",
    related: ["start-here/the-dashboard", "start-here/your-first-day", "setup/send-a-test-message"],
    source:
      "app/(client)/dashboard/page.tsx; components/client/FirstRunChecklist.tsx; lib/first-run-checklist.ts; lib/db/first-run-checklist.ts; supabase/migrations/20261223370000_dashboard_first_run_checklist.sql",
    labels: [
      "Set up your business",
      "Four steps to get started. Each step opens the page where you do it.",
      "Today",
      "Hide this",
      "Done",
      "Add your first client",
      "Save someone you work with.",
      "Create your first invoice",
      "Bill a client for your work.",
      "Connect your payments",
      "Add your payment provider key.",
      "Set up your business details",
      "Add your business name, logo and currency.",
      "Contacts",
      "Add person",
      "Invoices",
      "Settings",
      "Integrations",
      "Payments",
      "Business details",
      "Business name",
      "Currency",
      "Logo",
      "Save settings",
    ],
    routes: ["/dashboard", "/settings", "/contacts", "/invoices", "/settings/integrations"],
  },

  {
    topic: "setup",
    slug: "create-your-account",
    section: "First steps",
    title: "Create your account",
    answer:
      "Create your account with an email and password, enter the six-digit code we send you, then answer five short questions about your business. You can leave at any point and sign in again to pick up where you left off. A business logo is optional.",
    steps: [
      {
        text: "Open **Create your account** and type your **Email** and **Password**, then press **Create account**.",
        see: "A six-digit code goes to your email and the next page asks for it. A new account starts on **Starter**, the free plan. You can move to a paid plan later in **Settings**, under **Plan**.",
      },
      {
        text: "Type the **Code** from your email and press **Verify email**. If no code arrives, press **Send a new code**.",
        see: "The first onboarding question, with a progress bar and **Step 1 of 5** at the top.",
      },
      {
        text: "Answer the question on each screen and press **Continue** to save it.",
        see: "The bar fills as you move through **Business details**, **Opening hours**, **Contact info**, **Services**, and **Brand and messages**. **Back** returns to an earlier step, and **Save and continue later** keeps your answers.",
      },
      {
        text: "On **Business details**, pick **Standard CRM** or **Appointment-based business**. For the logo, press **Skip for now** if you do not have one ready.",
        see: "**Business logo** is marked **Optional**. With no logo, your sidebar uses the default store icon. You can add a logo later in **Settings**.",
      },
      {
        text: "To leave, press the close control or **Sign in instead** at the top of any setup screen.",
        see: "The sign-in page opens. If you verified your email, your saved answers stay and you can sign in and open onboarding again to continue. If you leave before you verify, the unfinished signup is removed.",
      },
      {
        text: "On the last screen, check your answers and press **Submit onboarding**.",
        see: "The button waits for the server. When the submit finishes, the page shows the confirmation.",
      },
    ],
    ifThisDoesNotWork: [
      "If your email already has an account, choose **Sign in instead** and sign in with that account.",
      "If the page says the code expired or is incorrect, check the code and press **Send a new code**.",
      "If you verified your email and want to continue later, sign in, press **Go to onboarding** on the Dashboard, and open the first question you have not finished.",
    ],
    whatHappensNext:
      "When the submit finishes, your business opens or goes to review. Read [[setup/set-your-time-zone]] and [[start-here/your-first-day]].",
    related: ["setup/set-your-time-zone", "start-here/your-first-day"],
    source:
      "app/signup/page.tsx; components/auth/SignUpForm.tsx; app/onboarding/verify/page.tsx; components/onboarding/SignupVerifyForm.tsx; components/onboarding/OnboardingExit.tsx; components/onboarding/OnboardingStepper.tsx; app/onboarding/actions.ts",
    labels: [
      "Create your account",
      "Email",
      "Password",
      "Create account",
      "Code",
      "Verify email",
      "Send a new code",
      "Continue",
      "Business details",
      "Opening hours",
      "Contact info",
      "Services",
      "Brand and messages",
      "Back",
      "Save and continue later",
      "Standard CRM",
      "Appointment-based business",
      "Skip for now",
      "Business logo",
      "Optional",
      "Sign in instead",
      "Submit onboarding",
      "Settings",
      "Dashboard",
      "Go to onboarding",
    ],
    routes: ["/signup", "/onboarding/verify", "/onboarding", "/login", "/dashboard", "/settings"],
  },
  {
    topic: "setup",
    slug: "set-your-time-zone",
    section: "First steps",
    title: "Set your time zone",
    answer:
      "Your time zone sets the clock for your business hours, your due dates, and the time a booking shows. Set it in onboarding, on the step called **Opening hours**, or later in **Settings** under **Business details**.",
    steps: [
      {
        text: "Open the onboarding page before you submit it.",
        see: "The first question you have not finished, with the progress bar at the top.",
      },
      {
        text: "Press **Continue** until the question reads **When are you usually open?**.",
        see: "A **Timezone** field and a card for each day of the week.",
      },
      {
        text: "Choose your zone in **Timezone**. The list starts with the United States zones, then the other zones.",
        see: "The zone you chose.",
      },
      {
        text: "Press **Continue** to save the step.",
        see: "The question changes to **How can customers reach you?**.",
      },
    ],
    ifThisDoesNotWork: [
      "If you already submitted onboarding, open **Settings**, choose **Business details**, and change **Time zone**.",
      "If the list has no zone for your area, choose the nearest city in the same zone. Ask pr-axis if you are not sure.",
    ],
    whatHappensNext:
      "The **Calendar** and every due date now use this zone.",
    related: ["setup/the-address-customers-answer", "setup/open-your-setup-again"],
    notBuilt:
      "The country field is not in the app yet. Only pr-axis can add it.",
    source:
      "components/onboarding/OnboardingStepper.tsx; agents/specs/phase-4-automations.md MU7",
    labels: ["Business details", "Opening hours", "When are you usually open?", "Timezone", "Continue", "How can customers reach you?", "Settings", "Time zone"],
    routes: ["/onboarding", "/calendar", "/settings"],
  },
  {
    topic: "setup",
    slug: "the-address-customers-answer",
    section: "First steps",
    title: "The address customers answer",
    answer:
      "The reply email is the address a customer's answer goes to. Set it in onboarding, on the step called **Contact info**.",
    steps: [
      {
        text: "Open the onboarding page before you submit it.",
        see: "The first question you have not finished.",
      },
      {
        text: "Press **Continue** until the question reads **How can customers reach you?**.",
        see: "Fields for **Business phone**, **Reply email**, and **Owner name**.",
      },
      {
        text: "Type the address in **Reply email**. Use an address you check every day.",
      },
      {
        text: "Press **Continue** to save the step.",
        see: "The question changes to **What do you help customers with?**.",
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
    labels: ["Contact info", "How can customers reach you?", "Business phone", "Reply email", "Owner name", "Continue", "What do you help customers with?", "Settings", "Alert email"],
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
        see: "The first question you have not finished.",
      },
      {
        text: "Press **Continue** until the question reads **What do you help customers with?**.",
        see: "A list of services, two message fields, and a **Default replies** section.",
      },
      {
        text: "Edit **Instant reply message**. Keep the words inside the braces, such as the business name. They fill in on their own.",
      },
      {
        text: "Press **Continue** to save.",
        see: "The question changes to **How should your messages look and sound?**.",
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
    labels: ["Services", "What do you help customers with?", "Default replies", "Instant reply message", "Continue", "How should your messages look and sound?"],
    routes: ["/onboarding"],
  },
  {
    topic: "setup",
    slug: "which-connections-work",
    section: "First steps",
    title: "Which connections work",
    answer:
      "**Integrations** is the one page that says which connections work and which one still needs a key. Open it from **Settings**, **Connections** tab, when a message does not arrive.",
    steps: [
      {
        text: "Open **Settings** and the **Connections** tab, then press **Open Integrations**.",
        see: "The **Integrations** page. The card header **Connections ready** counts the keys in place, such as **4 of 6 connections are ready.**",
      },
      {
        text: "Read one row: the connection name, what it does, and its status.",
        see: "**Connected** when the key exists, and **Not set up** when it is missing. When no row is listed, the card reads **No connections to check.**",
      },
      {
        text: "Read these six rows: **Email sending**, **Inbound mail webhook**, **WhatsApp**, **Telephony**, **File storage** and **Payments**.",
        see: "A row says **Not set up** when its key is missing. The page never shows a key or part of a key.",
      },
      {
        text: "Press **Set it up** on the row that is not set up.",
        see: "The settings or the help page for that connection: **Email sending** and **Inbound mail webhook** open **Settings**, **Email**. **WhatsApp** and **Telephony** open **Settings**, **Connections**. **Payments** opens **Plan and payment**. A missing key for **File storage** is added by pr-axis.",
      },
      {
        text: "Press **Send a test email** on the **Email sending** row.",
        see: "The toast **Sending the test email...** while it sends. The app sends one plain email to the address you signed in with. There is no field for another address.",
      },
      {
        text: "Read the line under the button after the send.",
        see: "**A test email was sent to name@example.com at 06:40.** only when the email service accepted the message. **The email service refused the message. Check the sending domain in Settings, Email.** when it did not. **Wait a few minutes before you send another test.** after two sends in ten minutes.",
      },
      {
        text: "Open your inbox and read the email.",
        see: "**Test message for [your business]**, with your business name as the sender name, and one line saying the message proves sending works.",
      },
      {
        text: "Scroll to the **Webhooks** card and press **Add an endpoint** to send this business's events to Zapier, Make or your own script.",
        see: "The **Add an endpoint** dialog with **Name**, **Address**, **Secret** and the event list. The address must start with https. The secret must have at least 16 characters.",
      },
      {
        text: "Type a short **Name**, the **Address**, and a **Secret** you also put in the receiver, then tick the events you want.",
        see: "The events are **New lead**, **Website form submitted**, **Contact created**, **Company created**, **Deal created**, **Deal moved**, **Quote created**, **Quote sent**, **Quote accepted**, **Invoice sent**, **Invoice paid**, **Payment received** and **Task completed**. Each request carries the event name, the business id, the record id, the time and a small payload, signed in the **X-PrAxis-Signature** header.",
      },
      {
        text: "Press **Save endpoint** and read the new row.",
        see: "The row shows the address, the events, the **On** or **Off** state, **Last send** and **Last failure** in plain words, such as **The receiver answered 500.**",
      },
      {
        text: "Press **Send test** to prove the address answers.",
        see: "The toast **Test sent** when the receiver took the test event. A refusal reads **The test was not accepted** with the reason.",
      },
      {
        text: "Use the switch to stop the endpoint, or press **Remove** to delete it.",
        see: "A failed send is tried again up to five times, then stops and names the reason on the row. One business sends at most 200 events in an hour; past that, the event is dropped. A new secret means removing the endpoint and adding it again with the new value.",
      },
    ],
    ifThisDoesNotWork: [
      "**Not set up** on **Email sending** means the sending key or the from address is missing. A follow-up will not leave until both are in place.",
      "**Connected** means the key exists. It does not prove the last send was accepted; press **Send a test email** to check delivery.",
      "If the line says **The email service refused the message. Check the sending domain in Settings, Email.**, open **Settings**, **Email** and check the sending domain, then send the test again.",
      "Only the business owner sees **Integrations**. Staff are sent back to the app.",
      "If a row stays **Not set up** after you set it, reload the page. The page reads the keys each time it opens.",
    ],
    whatHappensNext:
      "Read [[setup/send-a-test-message]] to prove one email arrives, and [[setup/the-address-customers-answer]] to make sure a customer's answer reaches you.",
    related: ["setup/send-a-test-message", "setup/the-address-customers-answer"],
    source:
      "app/(client)/settings/integrations/page.tsx; app/(client)/settings/integrations/actions.ts; app/(client)/settings/integrations/webhook-actions.ts; app/(client)/settings/page.tsx; components/client/settings/SendTestEmailButton.tsx; components/client/settings/WebhooksCard.tsx; lib/webhooks.ts; lib/integration-checks.ts; lib/db/integration-checks.ts; lib/mail/test-email.ts; lib/mail/test-message.ts; lib/providers/platform.ts; lib/file-storage.ts; lib/payments/polar.ts",
    labels: [
      "Integrations",
      "Settings",
      "Connections",
      "Open Integrations",
      "Connections ready",
      "4 of 6 connections are ready.",
      "Connected",
      "Not set up",
      "Set it up",
      "No connections to check.",
      "Webhooks",
      "Add an endpoint",
      "Send test",
      "Save endpoint",
      "Test sent",
      "The test was not accepted",
      "Remove",
      "Last failure",
      "Email sending",
      "Inbound mail webhook",
      "WhatsApp",
      "Telephony",
      "File storage",
      "Payments",
      "Back to Settings",
      "Send a test email",
      "Sending the test email...",
      "The email service refused the message. Check the sending domain in Settings, Email.",
      "Wait a few minutes before you send another test.",
    ],
    routes: ["/settings/integrations", "/settings", "/settings/plan"],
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
        text: "Open the onboarding page. It shows the first question you have not finished.",
      },
      {
        text: "Press **Back** to reach an earlier step, or **Continue** to move forward.",
      },
      {
        text: "Press **Save and continue later** to keep a step and stop.",
        see: "Saved. You can close this page and come back any time.",
      },
      {
        text: "To leave and return later, press **Sign in instead** or the close control. Your saved answers stay. Sign in again and open onboarding from the Dashboard to continue.",
        see: "The sign-in page opens.",
      },
      {
        text: "Before you verify your email, choosing **Sign in instead** removes the unfinished signup instead of keeping it.",
        see: "You can create the account again with the same email later.",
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
      "components/onboarding/OnboardingStepper.tsx; components/client/FirstRunChecklist.tsx; agents/specs/phase-4-automations.md MU1 to MU4",
    labels: ["Back", "Continue", "Save and continue later", "Sign in instead", "Submit onboarding", "Dashboard"],
    routes: ["/onboarding", "/dashboard", "/login"],
  },

  {
    topic: "businesses",
    slug: "add-a-second-business",
    section: "Add one",
    title: "Add a second business",
    answer:
      "Open the business menu below the sidebar header, choose an **Available Slot** row (its second line reads **Add a business**) or **Add a business**, and type the business name and an address name. You do not sign up again.",
    steps: [
      {
        text: "Open the business menu below the sidebar header. Each open place reads **Available Slot** with **Add a business** as its second line. Choose an **Available Slot** row or **Add a business**.",
        see: "The **Add a business** dialog with two fields: **Business name** and **Address name**.",
      },
      {
        text: "Type the name your customers know. For **Address name**, type the short part used in the booking page address.",
        see: "The address name uses lowercase letters, numbers and hyphens.",
      },
      {
        text: "Press **Create**.",
        see: "The toast **Business added** and the new business opens on the Dashboard. It starts ready to use, with its own stages, modules, settings and booking page.",
      },
      {
        text: "If your plan is full for that business count, press **Add a slot**, then press **Create** again. The slot is recorded and its price is shown. No card is charged on this screen.",
        see: "The toast **Slot added** and a line with the slot cost and monthly cost.",
      },
    ],
    ifThisDoesNotWork: [
      "If a sentence under **Business name** or **Address name** says the name is taken, choose another one. A name of spaces only is refused.",
      "If the sentence says you have used all the businesses on this plan, press **Add a slot** first. You can add the business in the same minute.",
    ],
    whatHappensNext:
      "The new business has its own leads, customers, messages, settings and booking page. Your other business never sees them. Its time zone comes from the business you added it from, and you can change it later in **Settings**, under **Business details**.",
    related: ["businesses/how-many-businesses", "businesses/what-a-slot-costs"],
    source:
      "billing-help-page.md, How do I add a second business?; agents/specs/businesses.md section 2; owner request 15 Dec 2026",
    labels: [
      "Available Slot",
      "Add a business",
      "Business name",
      "Address name",
      "Create",
      "Business added",
      "Add a slot",
      "Slot added",
      "Dashboard",
      "Settings",
      "Business details",
    ],
    routes: ["/dashboard", "/settings"],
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
      {
        text: "The allowance belongs to your whole account. It uses the best plan among the businesses you own, so the number is the same in every business you switch to.",
      },
      { text: "When the plan or slots allow another business, each open place reads **Available Slot** with **Add a business** as its second line. Choose an **Available Slot** row or **Add a business**. When the plan is full, the dialog says so and offers **Add a slot**." },
      { text: "The slot is recorded at once and the price is shown. No card is charged on this screen. Press **Create** to add the business in the same minute." },
    ],
    ifThisDoesNotWork: [
      "If you do not know your plan, ask pr-axis. The plan decides the number.",
    ],
    whatHappensNext: "Read [[businesses/what-a-slot-costs]] before you add a slot.",
    related: ["businesses/what-a-slot-costs", "businesses/add-a-second-business"],
    source:
      "billing-help-page.md, Does my plan limit how many businesses I can have?; agents/specs/businesses.md section 3; D-384; owner request 15 Dec 2026",
    labels: ["Available Slot", "Add a business", "Add a slot", "Create"],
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
      { text: "In the **Add a business** dialog, press **Add a slot** when the limit sentence appears. The slot is recorded and the price is shown, and the toast says **Slot added**. No card is charged on this screen." },
    ],
    ifThisDoesNotWork: [
      "If a charge does not look right, ask pr-axis for the bill and the days it covers.",
    ],
    whatHappensNext:
      "The day the business is created. If you put a business into a slot you already own, the $15 starts again from that day.",
    related: ["businesses/how-many-businesses", "businesses/what-a-removal-costs"],
    source:
      "billing-help-page.md, What does a slot cost? and When does the monthly payment start?; agents/specs/businesses.md section 3; D-384; owner request 15 Dec 2026",
    labels: ["Add a business", "Add a slot", "Slot added"],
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
      "The Leads page is the list of people who came in. A lead is one person who came in and is not yet agreed work. A contact is a person who became a customer. The page shows where your leads come from and when each lead last had activity. A card on the Pipeline is one deal linked to one person.",
    stepsTitle: "What each part shows",
    steps: [
      {
        text: "The strip under the title shows where your leads come from for the chosen period. Use **7 days**, **30 days**, **90 days** or **All time**. The page starts on **30 days**, and the address keeps the chosen period on reload.",
        see: "**Leads in** counts leads created in the period and compares it with the period before, such as **12 more than the 30 days before**. **Won** counts leads marked won in the period and shows the win rate, such as **3 of 9, 33%**. **Best source** names the source with the most wins, joining two tied sources with **and**. **Average days to win** shows the rounded average from created to won, or **None** when the period has none to average.",
      },
      {
        text: "The source table below the tiles lists **Source**, **Leads**, **Won** and **Win rate**, highest wins first, then the totals line. Leads with no source show as **Added by hand**.",
        see: "Rows such as **From a form**, **From a call** and **Added by hand**. Press **Show more** when more sources are hidden. When the period has no leads, the strip reads **No leads in this period.** and the period buttons still work.",
      },
      {
        text: "The Leads page shows cards for leads in the last 7 days, leads not yet followed up, and leads converted in the last 7 days.",
        see: "**Leads · Last 7 days**, **Not yet followed up**, and **Converted · Last 7 days**.",
      },
      {
        text: "Every person who fills your form, books, calls, sends a message, or is added by hand appears below, on one row grouped by source.",
        see: "Each row shows the source and the date added, and opens the contact record. The row also shows **Last touch** with the date of the newest activity for that person, in plain words such as **Today** or **3 days ago**. A dash shows when no activity is logged. A converted contact also shows **View contact**.",
      },
      {
        text: "The tabs at the top split the list: **All**, **Waiting for a first reply**, **Revisit set**, **Not contacted**, and **Find clients**. A number after each tab is the count in that state.",
        see: "The count in brackets after each tab.",
      },
      {
        text: "The **All** tab groups the rows by **Source**, such as **From a form**, **From a call**, or **Added by hand**. Each group shows its count.",
      },
      {
        text: "A person becomes a **contact** when the work is won. The **Contacts** page holds contacts only, so it never shows a lead.",
        see: "The name on the **Contacts** page, with the date the person became a contact.",
      },
      {
        text: "Tick one or more rows to archive or remove them together.",
        see: "The bar offers **Archive**, **Remove**, and **Clear selection**. **Archive** hides the leads from the list and keeps their data. **Remove** moves them to the bin for 30 days. Archived contacts do not count toward your contact limit.",
      },
      {
        text: "A card on the **Pipeline** is one deal linked to one person. The deal is not a second person, and the person is not a second deal.",
      },
    ],
    ifThisDoesNotWork: [
      "If a person you expect is not on the list, clear the search or **Source**, or open **All**. A search, filter or another tab can hide the row.",
      "If the strip reads **No leads in this period.**, no lead was created in the chosen period. Pick another period to see other leads.",
      "If the **Leads** page does not open at all, the page gives a short reference. Send that reference to pr-axis support.",
    ],
    whatHappensNext:
      "Read [[leads/add-a-lead-by-hand]] to put a person on the list yourself, and [[leads/tabs-filters-and-search]] to find one fast.",
    related: ["leads/add-a-lead-by-hand", "leads/tabs-filters-and-search"],
    source:
      "app/(client)/leads/page.tsx; components/client/leads/LeadsBand.tsx; components/client/leads/LeadSourceSummary.tsx; components/client/leads/LeadsList.tsx; lib/db/lead-source-summary.ts; lib/lead-source-summary.ts; lib/db/leads-content.ts; lib/leads.ts; agents/specs/leads-companies.md section 0 and step 2; D-527",
    labels: [
      "Leads",
      "All",
      "Waiting for a first reply",
      "Revisit set",
      "Not contacted",
      "Find clients",
      "Where your leads come from",
      "7 days",
      "30 days",
      "90 days",
      "All time",
      "Leads in",
      "Won",
      "Best source",
      "Average days to win",
      "Win rate",
      "Show more",
      "No leads in this period.",
      "From a form",
      "From a call",
      "Added by hand",
      "Source",
      "Last touch",
      "Today",
      "3 days ago",
      "Leads · Last 7 days",
      "Not yet followed up",
      "Converted · Last 7 days",
      "View contact",
      "Contacts",
      "Pipeline",
      "Archive",
      "Remove",
      "Clear selection",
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
      "**All**, **Waiting for a first reply**, **Revisit set**, **Not contacted**, and **Find clients** are the tabs. A tab hides every person outside that state. Use **Source** to show one source. **Search leads** searches by lead name, contact name, email or phone.",
    stepsTitle: "What each one does",
    steps: [
      {
        text: "**All**, **Waiting for a first reply**, **Revisit set**, **Not contacted**, and **Find clients** are the tabs. Each tab keeps one view and hides the others.",
        see: "The count in brackets after each tab.",
      },
      {
        text: "Use **Source** to show one source.",
        see: "**All sources** starts the menu, then each source your leads use, such as **From a form**, **From a call**, **From the booking page**, **From a message**, **Imported**, **Found** and **Added by hand**. The list starts again at page 1.",
      },
      {
        text: "Type in **Search leads** to search by lead name, contact name, email or phone.",
        see: "The rows that match what you typed.",
      },
      {
        text: "Each row shows the source and the date added, and opens the contact record. Search and **Source** can be used together.",
        see: "The name link opens the contact record. A converted contact also shows **View contact**.",
      },
      {
        text: "The search does not read the notes or the source. Use **Source** to show one source.",
      },
    ],
    ifThisDoesNotWork: [
      "If the list is empty, read the plain line: **No leads match that search.** means no lead matches the search. **No leads came from that source.** means no lead came from the chosen **Source**. Clear the search or choose **All sources**.",
      "**No lead has arrived yet. A form, a call or a booking page inquiry appears here.** means no person has come in.",
      "**No lead is waiting for a first reply.**, **No lead has a revisit date.** and **Every lead has been contacted.** mean the selected tab is empty, not the list.",
      "If the strip reads **No leads in this period.**, no lead was created in the chosen period.",
    ],
    whatHappensNext:
      "Clear the search or choose **All sources** to bring the list back. The search keeps the words until you clear the box.",
    related: ["leads/what-the-leads-page-shows", "leads/add-a-lead-by-hand"],
    source:
      "components/client/leads/LeadsList.tsx; app/(client)/leads/page.tsx; lib/db/leads-content.ts; lib/db/leads.ts",
    labels: [
      "Search leads",
      "Lead name, email or phone",
      "No leads match that search.",
      "No leads came from that source.",
      "Source",
      "All sources",
      "From a form",
      "From a call",
      "From the booking page",
      "From a message",
      "Imported",
      "Found",
      "Added by hand",
      "All",
      "Waiting for a first reply",
      "Revisit set",
      "Not contacted",
      "Find clients",
      "View contact",
      "No lead has arrived yet. A form, a call or a booking page inquiry appears here.",
      "No lead is waiting for a first reply.",
      "No lead has a revisit date.",
      "Every lead has been contacted.",
    ],
    routes: ["/leads"],
  },

  {
    topic: "leads",
    slug: "find-clients",
    section: "The list",
    title: "Find clients on the map",
    answer:
      "**Find clients** searches the free public map for a kind of business in a place. Each plan sets how many searches you get each day. Each row has a score and a reason. Press **Save as lead** to add a place to your leads with the **Found** source.",
    steps: [
      {
        text: "Open **Leads** and choose the **Find clients** tab.",
        see: "**Kind of business**, **Place**, **Range**, and the **Find clients** button.",
      },
      {
        text: "Type a **Kind of business** and a **Place**, then choose a **Range**.",
        see: "For example, type bakeries and Cebu City, then choose 5 km.",
      },
      {
        text: "Press **Find clients**.",
        see: "While it runs, the button says **Searching**. A new search uses one of today's daily searches, and the page shows how many remain, such as **1 search left today.** A saved answer reads **Saved answer. This search did not use one of today's searches.** and costs no search. When the daily count is used, read the line that says what is full and which plan raises it.",
      },
      {
        text: "Read each row: the name, **Score**, address, phone, distance, and the reason sentence.",
        see: "**A higher score is a better cold lead.** A place with a phone scores 50, no website adds 32, a street address adds 10, and opening hours add 8. Places with no phone are left out. When no place is found, read **No places to show** and **Nothing new nearby. Try a wider range or another place.**",
      },
      {
        text: "Press **Save as lead** on a place you want.",
        see: "The button reads **Saved** and the toast reads **Lead saved**. The place becomes a lead with the **Found** source. If another business already saved that place in the last 30 days, the button reads **Taken** and the toast reads **Place taken**.",
      },
    ],
    ifThisDoesNotWork: [
      "If the place is not on the map, read **We could not find that place on the map. Check the spelling or try a nearby town.**",
      "If the list is empty, read **Nothing new nearby. Try a wider range or another place.** and **The free map is thin in small towns, so a small town can show few or no places.**",
      "If the search does not run, read the line under the search. It says when today's search count is used and which plan raises it, or **Add a kind of business, a place, and a range from 1 to 25 km.**",
      "If you cannot search, read **You do not have permission to find leads.** Ask the business owner for a role that can change contacts.",
      "If saving fails, read the toast **Not saved** and the line under the search. Try the row again.",
    ],
    whatHappensNext:
      "The saved place is a lead on the **Leads** page with the **Found** source, and a card on the **Pipeline** board. Read [[leads/what-happens-to-a-new-lead]] and [[leads/add-a-lead-by-hand]].",
    related: ["leads/what-the-leads-page-shows", "leads/add-a-lead-by-hand", "leads/what-happens-to-a-new-lead"],
    source:
      "components/client/leads/FoundLeads.tsx; components/client/leads/LeadsList.tsx; app/(client)/leads/found-actions.ts; lib/found-leads.ts; lib/db/found-leads.ts; supabase/migrations/20261215010000_found_leads.sql",
    labels: [
      "Leads",
      "Find clients",
      "Kind of business",
      "Place",
      "Range",
      "Searching",
      "Score",
      "Save as lead",
      "Saved",
      "Taken",
      "Lead saved",
      "Place taken",
      "Found",
      "No places to show",
      "Nothing new nearby. Try a wider range or another place.",
      "Saved answer. This search did not use one of today's searches.",
      "1 search left today.",
      "We could not find that place on the map. Check the spelling or try a nearby town.",
      "The free map is thin in small towns, so a small town can show few or no places.",
      "A higher score is a better cold lead.",
      "Add a kind of business, a place, and a range from 1 to 25 km.",
      "You do not have permission to find leads.",
      "Search not run",
      "Not saved",
    ],
    routes: ["/leads"],
  },

  {
    topic: "contacts-companies",
    slug: "import-people",
    section: "Import",
    title: "Import people from a file",
    answer:
      "Open **Contacts**, press **Import people**, and add many people from one comma-separated file or a pasted list. The app checks the first five rows before you save, skips duplicates, and can turn extra columns into your own fields.",
    steps: [
      {
        text: "Open **Contacts** and press **Import people**.",
        see: "The **Import people** page, with **Add many people from one file, and skip the ones you already have.**",
      },
      {
        text: "In **The file**, choose a list with **Choose a comma-separated file**, or paste the text in **Or paste the list**. The first row holds the column names, such as Name, Phone, Email.",
        see: "**Read columns** below the file field.",
      },
      {
        text: "Press **Read columns**, then pick what each column holds under **The columns**: **Name**, **Phone**, **Email**, **Company**, and **Tags**. Choose **Not in this file** when one is missing.",
        see: "Each built-in field lists the column names from the file. **Name** is required.",
      },
      {
        text: "For each column under **Other columns**, choose **What to do with this column**: **Skip this column**, **Add as a new field**, or **Use an existing field**.",
        see: "For a new field, type a **Field name** and choose a **Type**. **Choices** appears for **Pick one**. The app guesses the type from the first rows and says so.",
      },
      {
        text: "Press **See the first five rows** to check what will happen before you save.",
        see: "**Before you import** counts the new people, the duplicates and the rows without a name. The table shows the first rows with **New**, **Already on your list** or **No name**. **Columns that will not be imported:** lists any column the app will skip.",
      },
      {
        text: "Read **Columns that will not be imported:** before you press **Import**.",
        see: "If a sheet has a column such as Blood type, the import skips that column and says: The column named Blood type was not imported. This kind of information is not kept. The other columns still import.",
      },
      {
        text: "Press **Import** to save the people.",
        see: "**What happened** shows a summary sentence and **Skipped rows:** for people already on your list, with a link to the existing person. **Rows that were not saved:** names any row that failed. Press **Go to Contacts** to see the list.",
      },
    ],
    ifThisDoesNotWork: [
      "If the file cannot be read, read the line under the form. **The file was not imported. Nothing was saved. Try again.** or **The columns could not be read. Nothing was saved. Try again.**",
      "If a person is missing after the import, read **Skipped rows:**. A row with no name, or with a phone or email already on your list, is skipped and never added twice. A value the person already holds is kept.",
      "If a column for health or identity information is skipped, no field is created and no cell is stored. The other columns still import.",
      "If a column cannot become a new field, read the line under **Other columns**. **This file needs 2 new fields and you have room for 1. Pick 1 column, or set a field aside.** tells you how many fields you can still add.",
      "If the import refuses a column because its field is set aside or gone, pick another existing field or choose **Skip this column**.",
    ],
    whatHappensNext:
      "Read [[contacts-companies/the-contacts-page]] to find the new people, or [[account/fields]] to manage the fields that show on every person's card.",
    related: ["contacts-companies/the-contacts-page", "contacts-companies/how-a-person-gets-on-the-list", "account/fields"],
    source:
      "app/(client)/contacts/import/page.tsx; app/(client)/contacts/import/actions.ts; components/client/ImportPeople.tsx; lib/db/contacts-import.ts; lib/fields-words.ts",
    labels: [
      "Import people",
      "Add many people from one file, and skip the ones you already have.",
      "The file",
      "Choose a comma-separated file",
      "Or paste the list",
      "Read columns",
      "The columns",
      "Name",
      "Phone",
      "Email",
      "Company",
      "Tags",
      "Not in this file",
      "Other columns",
      "What to do with this column",
      "Skip this column",
      "Add as a new field",
      "Use an existing field",
      "Field name",
      "Type",
      "Choices",
      "Pick one",
      "See the first five rows",
      "Before you import",
      "New",
      "Already on your list",
      "No name",
      "Columns that will not be imported:",
      "Import",
      "What happened",
      "Skipped rows:",
      "Rows that were not saved:",
      "Go to Contacts",
      "No field yet. Add one in Settings, or add this column as a new field.",
      "The file was not imported. Nothing was saved. Try again.",
      "The columns could not be read. Nothing was saved. Try again.",
    ],
    routes: ["/contacts/import", "/contacts", "/settings/fields"],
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
      "**Contacts** lists the people who won, each with the company behind them and their phone and email. The four cards at the top show how many live contacts you have and the companies behind them, how many are new in the last 30 days, what contacts still owe per currency, and how many have no tags yet. Use it to find a customer, filter the list by company or tag, add a person by hand, take the list out as a spreadsheet, or press **Archived** to see and restore archived people.",
    steps: [
      {
        text: "Open **Contacts**. The description reads **The people you work with, and the company behind each one.**",
        see: "The four cards at the top, **Contacts in**, **New this 30 days**, **Owed by contacts** and **No tags yet**, then the count, such as 24 contacts, **Search contacts**, the **Company** and **Tag** filters, **Show deleted**, **Archived**, **Import people**, **Add person**, and one row for each customer.",
      },
      {
        text: "Read the four cards at the top of the page. **Contacts in** counts every live contact, with the number of companies under them. **New this 30 days** counts contacts created in the last 30 days and compares them with the 30 days before as more, fewer or same. **Owed by contacts** adds the unpaid balance on sent invoices per currency. **No tags yet** counts contacts with no tags.",
        see: "The four numbers, with **0 companies** or **Same as the 30 days before** when there is nothing to count, and each currency that has money owed. The day and month boundaries use your business time zone.",
      },
      {
        text: "Press a card to filter the list.",
        see: "The list shows only the contacts for that card, the filter stays in the address so a reload keeps it, and the card is marked as active. A line under the cards reads **Showing:** with the filter name and **clear the filter**. Press the active card again or press **clear the filter** to show every contact.",
      },
      {
        text: "Read a row: the **Name**, the **Company**, the **Phone** and the **Email**.",
        see: "**No company** when the person has none, and **No phone or email** when both are empty.",
      },
      {
        text: "Type in **Search contacts** to find a person by name, email, phone or company, or pick a company in **Company** and a tag in **Tag**.",
        see: "The list narrows as you type or pick. The count at the top reads, for example, 24 contacts, or 3 of 24 contacts when a search or filter is active. **Clear filters** resets the search and filters, and the footer shows the rows on this page, such as Showing 1 to 4 of 4.",
      },
      {
        text: "Press **Export as CSV** to take the contacts you are looking at out as a file for a spreadsheet.",
        see: "The loading toast **Building the file...**, then a file such as **contacts-your-business-2026-12-21.csv**. The file holds the name, business, email, phone, source, status, owner and created date of each row, with the search and the filters you set. Only the owner sees this button. Deleted and archived people stay out of the file. When the list is past your plan's contact limit, a plain line says so and no file downloads.",
      },
      {
        text: "Tick one or more rows to archive or remove them together.",
        see: "The bar offers **Archive**, **Remove**, and **Clear selection**. **Archive** moves the contacts off this list to the **Archived** page and keeps their data. **Remove** moves them to the bin for 30 days. Archived contacts do not count toward your contact limit.",
      },
      {
        text: "Press **Archived** in the header row, next to **Import people** and **Add person**, to open the archived list.",
        see: "The **Archived contacts** page. The button shows the count, such as **Archived (3)**. The page lists archived people only, with **Search archived contacts**, **Name**, **Company**, **Phone and email**, **Tags**, **Archived** and **Back to contacts**.",
      },
      {
        text: "Press **Restore** on a row, or tick several rows and press **Restore** in the bar, to send archived people back.",
        see: "The loading toast **Restoring contact...**, then **Restored to contacts.** The row leaves **Archived** and the person is back on **Contacts**. If the restore fails, a plain line says so and the row stays on the page.",
      },
      {
        text: "Press a name on **Archived** to open the contact page.",
        see: "The contact page with the **Archived** mark and the **Restore contact** button. Press **Restore contact** to send the person back to **Contacts**.",
      },
      {
        text: "Press **Show deleted** to read the people removed in the last 30 days. Each deleted name carries a **Deleted** mark.",
      },
      {
        text: "Press **Add person** when a customer came in by hand. Type the **Name**, the **Phone** or the **Email**, and the **Company**, then press **Add person**.",
        see: "**A phone number or an email is enough. One of the two.** and the toast **Person added**.",
      },
      {
        text: "Press **Import people** to add many people from a comma-separated file or a pasted list.",
        see: "The **Import people** page, where you can skip duplicates and check the first five rows before you save. Read [[contacts-companies/import-people]].",
      },
    ],
    ifThisDoesNotWork: [
      "An empty list reads **No contacts yet.**, with **Go to the Pipeline**. Win a lead on **Pipeline**, or press **Add person**.",
      "If a search finds nothing, read **No contacts match that search.** Press **Clear search** or **Clear filters** to see every contact again.",
      "If a card filter is on, read **Showing:** above the list. Press the active card again or **clear the filter** to show every contact.",
      "When a card has no contacts, read **No contacts are new in the last 30 days.**, **No contacts owe money.** or **No contacts without tags.** Press **Clear filters** or **clear the filter** to see every contact.",
      "A customer you expect is missing. Clear the **Company** and **Tag** filters, read **Show deleted**, or press **Archived** to check the archived list.",
      "An empty archived list reads **No archived contacts.**, with **Back to contacts** to return to **Contacts**.",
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
      "app/(client)/contacts/page.tsx; app/(client)/contacts/archived/page.tsx; app/(client)/contacts/archived/actions.ts; components/client/ArchivedContactsBrowser.tsx; components/client/ContactsBrowser.tsx; components/client/contacts/ContactsListSummary.tsx; components/client/contacts/ContactCsvButton.tsx; app/(client)/contacts/export/route.ts; lib/db/contacts-export.ts; components/client/ContactFilters.tsx; components/client/AddPersonDialog.tsx; app/(client)/contacts/import/page.tsx; lib/db/contacts.ts; lib/db/contacts-summary.ts; lib/contacts-list.ts; lib/list-count.ts; supabase/migrations/20261223350000_contacts_strip_summary.sql",
    labels: [
      "Contacts",
      "Contacts in",
      "New this 30 days",
      "Owed by contacts",
      "No tags yet",
      "Same as the 30 days before",
      "Showing:",
      "clear the filter",
      "No contacts are new in the last 30 days.",
      "No contacts owe money.",
      "No contacts without tags.",
      "Archived",
      "Archived contacts",
      "Search archived contacts",
      "Back to contacts",
      "Restored to contacts.",
      "Restoring contact...",
      "No archived contacts.",
      "Restore",
      "Search contacts",
      "Company",
      "All companies",
      "Tag",
      "All tags",
      "Show deleted",
      "Add person",
      "Import people",
      "Name",
      "Phone",
      "Email",
      "No company",
      "No phone or email",
      "Clear filters",
      "Clear search",
      "Deleted",
      "No contacts yet.",
      "No contacts match that search.",
      "Go to the Pipeline",
      "Person added",
      "This person is already on your list",
      "Open the record",
      "Archive",
      "Remove",
      "Clear selection",
      "Export as CSV",
      "Building the file...",
      "Contacts exported",
      "The file could not be made. Try again.",
    ],
    routes: ["/contacts", "/contacts/archived", "/contacts/import"],
  },

  {
    topic: "contacts-companies",
    slug: "how-a-person-gets-on-the-list",
    section: "Add one",
    title: "How a person gets on the list",
    answer:
      "A person gets on **Contacts** in three ways. Win a lead and press **Add to Contacts**, press **Add person** on **Contacts** and type the person in, or press **Import people** and add a whole file at once.",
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
        text: "To add many people at once, press **Import people** on **Contacts**.",
        see: "The **Import people** page. Read [[contacts-companies/import-people]] for the whole sequence.",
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
    routes: ["/contacts", "/pipeline", "/contacts/import"],
  },

  {
    topic: "contacts-companies",
    slug: "the-contact-page",
    section: "The record",
    title: "The contact page",
    answer:
      "The contact page starts with the person's name, phone, email, company, pipeline stage, owner, last activity and tags, plus the actions for the person. Below the details, **With this person** lists what happened with them, newest first, with filter chips and the total count. Below the overview, **Work with this person** shows quotes, invoices, upcoming visits and open tasks. **Files** keeps the signed contract, brand assets and screenshots for the person. When Quotes is on, the **Money** block near **Time** shows **Total billed**, **Paid** and **Still owed** with a **Statement** link next to **Still owed**, a short history line and recent invoices. When Projects is on, the **Projects** block shows each project with its stage, due date and tracked hours, and the **Time** block shows logged hours for this person. Each empty section says there is nothing yet.",
    steps: [
      {
        text: "Open **Contacts** and pick a name.",
        see: "The header card with the person's name, phone, email, **Company**, **Pipeline stage**, **Owner**, last activity and **Tags**. When a value is empty, the card reads **No company linked yet.**, **No open deal**, **No owner** or **No tag is set on this person.**",
      },
      {
        text: "Use the buttons in the page header.",
        see: "**Edit details** opens the edit form. **New quote** opens a new quote. **New invoice** opens the accepted quotes to bill. **Book a visit** opens the calendar on a new visit when the calendar is on. **Log a note** jumps to the note under **Notes and tags**. When the person is archived, the header shows the **Archived** mark and **Restore contact**; press it to send the person back to **Contacts**. **Delete contact** hides the person and keeps the history.",
      },
      {
        text: "Read **With this person** under the person's details and above the overview blocks.",
        see: "The heading shows the total, such as **With this person (34)**. Each row is one event, newest first, with a small type label, a short line and its date: **Quote sent**, **Quote accepted**, **Quote declined**, **Invoice sent**, **Invoice paid**, **Money received**, **Appointment booked**, **Task completed**, **Email sent** or **Note added**. Each row opens its record when there is one. The list starts with the newest ten rows, and **Show more** loads twenty more from the server on each press. The filters are **All**, **Money**, **Messages**, **Visits** and **Notes**. A role that cannot see money sees no money rows and no **Money** filter, and an amount shows only where money shows today.",
      },
      {
        text: "When the person has nothing yet, read **Nothing has happened with this person yet.**",
        see: "The line sits in the list with an **Add a note** link that jumps to **Notes and tags**. A row appears after a quote is sent or answered, an invoice is sent or paid, a payment is recorded, an appointment is booked, a task is completed, an email is sent or a note is saved.",
      },
      {
        text: "If Projects is on, read **Projects** for the work linked to this person.",
        see: "Each project with its stage, due date and tracked hours, such as **3.5 h tracked**, and every row opens its project page. When this person has no project yet, it reads **No projects yet.** Press **Add project** to add one for this person, or **All projects** to open Projects.",
      },
      {
        text: "If Projects is on, read **Time** below the existing blocks.",
        see: "**Total logged** shows all logged hours on this account to one decimal. **This week** shows the hours logged Monday through today. Each row shows the date, project, task, person and duration. Press a project name to open its project page. Hours count entries on projects linked to this person or to the person's company. A running timer is not counted until you stop it.",
      },
      {
        text: "Press **Show more** under **Time** to load the next 20 entries.",
        see: "The block starts with the last 20 entries, newest first. **Show more** adds the next 20 entries from the server.",
      },
      {
        text: "When no time is logged, read **No time on this account yet.**",
        see: "A row appears after time is logged on a project linked to this person or to the person's company and the timer is stopped.",
      },
      {
        text: "If Quotes is on, read **Money** below the existing blocks, near **Time**.",
        see: "**Total billed**, **Paid** and **Still owed** in your business currency, with no decimals for whole amounts. **Total billed** adds sent and paid invoices for this person. **Paid** adds the payments you recorded for this person, so a part payment counts once. **Still owed** is what sent invoices still have a balance today, the same rule as the **Statement** page. **Draft** and **Void** invoices count in neither **Total billed** nor **Still owed**. Next to **Still owed**, press **Statement** to open the statement page for this person. The question mark explains the same rules as the Dashboard money card.",
      },
      {
        text: "Read the invoice rows under the three numbers.",
        see: "The last three invoices, newest first, each with the invoice number, amount, a plain state word (**Draft**, **Sent**, **Paid**, **Void** or **Part paid**) and the due day words, such as **3 days late**, **due tomorrow** or **due 30 Dec**. Press a row to open its invoice. Press **Show more** to load more invoices from the server.",
      },
      {
        text: "Read the history line under the three numbers.",
        see: "**Added** shows the day this person was added, **First invoiced** shows the day they were first invoiced, then the invoice count, such as **4 invoices**, and **Last payment** shows the day of their last recorded payment, in plain words. When no payment is recorded, it reads **No payment recorded yet.**",
      },
      {
        text: "When this person has no invoices, read **No invoices for this customer yet.** and press **Open invoices** to open the invoice list.",
        see: "The **Money** block still shows when Quotes is on. It is hidden when Quotes is off. The invoice rows and **Open invoices** open the invoice list filtered to this person.",
      },
      {
        text: "To show one person every open invoice, press **Statement** next to **Still owed** in the **Money** block.",
        see: "The **Statement** page lists every sent invoice for this person that still has money owed, oldest first. Each row shows the invoice number and link, **Issue date**, **Due date**, **Total**, **Paid** and **Still owed**, with **Overdue by ...** when the due day has passed and money is still owed. Paid, void and draft invoices are left out. At the bottom, **Total still owed** gives the full balance with your business name. When nothing is owed, it reads **Nothing is owed for this customer.**",
      },
      {
        text: "Press **Download statement** to save the page as a PDF, or **Copy statement link** to share a read-only page with the customer.",
        see: "**Download statement** saves a PDF with the same rows and business name in your business colour. **Copy statement link** makes a read-only page the customer can open without signing in and copies the link; it shows only this person's open invoices. Press **Turn off statement link** and confirm with **Turn off** to stop the link working. A closed link reads **This statement is not available.**",
      },
      {
        text: "Read **Next follow-up**.",
        see: "The open deal with the earliest dated next action. Press it to open the deal. When nothing is scheduled, it reads **No follow-up scheduled.**",
      },
      {
        text: "Read **Open deals**.",
        see: "Each open deal with its stage, value and the days since its last activity, and **Open value** with the total or **No value**. When the list is empty, it reads **This person has no deal.** Press **Open pipeline** to open Pipeline.",
      },
      {
        text: "Read **Quotes** and **Invoices** in the overview when your plan includes them.",
        see: "Recent quotes and invoices with status and amount, each linking to its record. Empty lists read **No quotes linked yet.** and **No invoices linked yet.**",
      },
      {
        text: "Read **Next booking** when bookings are on.",
        see: "The next booking with its time, method and status. When the list is empty, the card shows a plain line. Press **Open bookings** to see every booking for this person.",
      },
      {
        text: "Read **Notes and tags**. Press **Add note** or **Edit note** to change the note in place, then **Save note**.",
        see: "The note with the date it was saved, and the tags as labels. When empty, the note reads **No note has been saved for this person.** and the tags read **No tag is set on this person.** Tags are read only for now.",
      },
      {
        text: "If Messages is on, read **Recent messages**. It holds the last five.",
        see: "**In** or **Out**, the channel, how long ago, and a short preview. **All messages** opens the thread for this person. When empty, it reads **No message has gone to or from this person yet.** Customer replies on the contact page show only to the owner and only when Messages is enabled.",
      },
      {
        text: "If Mail is on, read **Emails**.",
        see: "The last held or sent email for this person, with its subject, **Held** or **Sent**, and how long ago. Press it to open Held mail. When there is none, it reads **No held or sent email for this person.**",
      },
      {
        text: "Read **Recent activity** when you are the owner.",
        see: "The last changes to this person, who made each change and when. When nothing is logged yet, it reads **No activity is logged for this person yet.** Press **Open timeline**, or choose **Activity**, for the newest events first. Load the next 50 to go back further.",
      },
      {
        text: "Return to **Overview** and read **Status at a glance**.",
        see: "**Has a booking**, **Job done**, **Left a review**, **Has replied**, and the company link. When empty, it reads **No status mark has been recorded for this person.**",
      },
      {
        text: "Read **Work with this person** below the overview.",
        see: "**Quotes, invoices, upcoming visits and open tasks for this person.** The section shows only what your plan includes.",
      },
      {
        text: "Read **Quotes** and **Invoices**.",
        see: "**Quotes** shows the count and quote rows with the number, status, title, total and date. **Invoices** shows the count, **Total billed**, **Still due** and recent invoice rows with the number, status and total, plus any amount still due. Press a row to open the quote or invoice. Press **View all** to open that list.",
      },
      {
        text: "Read **Total billed** and **Still due** under **Invoices**.",
        see: "**Total billed** counts every invoice marked **Sent** or **Paid**, including invoices already paid. **Still due** counts only what is not paid yet on invoices marked **Sent**. **Draft** and **Void** invoices count in neither total.",
      },
      {
        text: "Read **Upcoming visits** and **Open tasks**.",
        see: "**Upcoming visits** shows the next visits with the day, time and service. **Open tasks** shows the count and the next open tasks with the title and due day. Each section has a **View all** link.",
      },
      {
        text: "When a section has no records, read its plain line.",
        see: "**No quotes yet for this contact.**, **No invoices yet for this contact.**, **No visits coming up for this contact.** or **No open tasks for this contact.**",
      },
      {
        text: "Read **Files** to keep the signed contract, brand assets and screenshots on this person.",
        see: "Each file with its name, its size, the person who uploaded it and when. Press **Download** to open it through a checked link. When nothing is saved, it reads **No files yet.** with **Add file** beside it.",
      },
      {
        text: "Press **Add file**, choose one file from your computer and wait for **File uploaded**.",
        see: "You can add PDF, PNG, JPEG and CSV files up to 10 MB each. The toast **Uploading the file...** shows while it saves, and the file appears in the list only after the server confirms it. A refused file shows a plain line and adds nothing. Press **Remove**, then confirm, to delete a file.",
      },
      {
        text: "To change the name, the phone, the email or the company, press **Edit details**.",
        see: "The edit form with **Name**, **Phone**, **Email**, **Company** and **Notes**, and **Save changes**.",
      },
    ],
    ifThisDoesNotWork: [
      "Some sections appear only when your business uses that feature.",
      "If **Work with this person** does not show, your plan does not include any of those parts.",
      "If **Time** reads **No time on this account yet.**, log time on a linked project and stop the timer, or check that the project names this person or the person's company.",
      "If **Money** does not show, your plan does not include Quotes.",
      "If a statement link reads **This statement is not available.**, the business turned it off. Press **Copy statement link** again to make a new one.",
      "**Emails** and **Recent activity** show only to a user with mail access or the owner.",
      "If a deal is missing, clear the board filters, or open **Pipeline** and search the deal title.",
      "If you are not the owner, customer replies do not show on the contact timeline.",
    ],
    whatHappensNext:
      "Read [[contacts-companies/company-and-person]] to set the company, [[contacts-companies/the-company-page]] to read the company, or [[pipeline/the-deal-page]] to open a deal.",
    related: [
      "contacts-companies/company-and-person",
      "contacts-companies/the-company-page",
      "pipeline/the-deal-page",
    ],
    source:
      "app/(client)/contacts/[id]/page.tsx; components/client/contacts/ContactWithPerson.tsx; components/client/ContactIdentityCard.tsx; components/client/ContactPageBlocks.tsx; components/client/ContactOverview.tsx; components/client/projects/ProjectsBlock.tsx; components/client/ContactNoteForm.tsx; components/client/ContactDetailActions.tsx; components/shared/LinkedRecordLists.tsx; components/shared/ViewSwitcher.tsx; lib/db/contact-page.ts; lib/db/contact-timeline.ts; lib/db/contact-visits.ts; lib/contact-with-person.ts; lib/projects.ts; components/client/contacts/ContactWorkSummary.tsx; lib/db/contact-work.ts; components/client/contacts/ContactTimeCard.tsx; lib/contact-time.ts; lib/db/contact-time.ts; supabase/migrations/20261223020000_contact_time.sql; components/client/contacts/ContactMoneyCard.tsx; lib/contact-money.ts; lib/db/contact-money.ts; components/statement/ContactStatementView.tsx; components/client/contacts/ContactStatementActions.tsx; app/(client)/contacts/[id]/statement/page.tsx; app/(client)/contacts/[id]/statement/pdf/route.ts; app/s/[token]/page.tsx; lib/contact-statement.ts; lib/db/contact-statements.ts; lib/invoice-pdf.ts; supabase/migrations/20261223400000_contact_statement_link.sql; components/client/files/RecordFiles.tsx; lib/db/record-files.ts; supabase/migrations/20261220030000_record_files.sql; components/ui/Card.tsx; tests/contact-with-person.test.mjs; D-490; D-511; D-514; D-521; D-526; D-535; D-537; D-556",
    labels: [
      "Contacts",
      "Contact",
      "Company",
      "Tags",
      "No company linked yet.",
      "No tag is set on this person.",
      "With this person",
      "Nothing has happened with this person yet.",
      "Add a note",
      "Quote sent",
      "Quote accepted",
      "Quote declined",
      "Invoice sent",
      "Invoice paid",
      "Money received",
      "Appointment booked",
      "Task completed",
      "Email sent",
      "Note added",
      "All",
      "Next visit",
      "Open invoices",
      "Overdue amount",
      "Projects",
      "Time",
      "Total logged",
      "This week",
      "Show more",
      "No time on this account yet.",
      "Money",
      "Invoiced",
      "Still owed",
      "Part paid",
      "Added",
      "First invoiced",
      "Last payment",
      "No payment recorded yet.",
      "No projects yet.",
      "No invoices for this customer yet.",
      "Statement",
      "Issue date",
      "Due date",
      "Total",
      "Total still owed",
      "Nothing is owed for this customer.",
      "Download statement",
      "Copy statement link",
      "Turn off statement link",
      "Turn off",
      "This statement is not available.",
      "No project is set up for this person yet.",
      "Add project",
      "All projects",
      "Next follow-up",
      "No follow-up scheduled.",
      "Open deals",
      "Open value",
      "No value",
      "This person has no deal.",
      "Open pipeline",
      "Pipeline stage",
      "Owner",
      "No open deal",
      "No owner",
      "New quote",
      "New invoice",
      "Book a visit",
      "Log a note",
      "Delete contact",
      "Work with this person",
      "Quotes, invoices, upcoming visits and open tasks for this person.",
      "Quotes",
      "Invoices",
      "Total billed",
      "Still due",
      "Sent",
      "Paid",
      "Draft",
      "Void",
      "Upcoming visits",
      "Open tasks",
      "View all",
      "No quotes yet for this contact.",
      "No invoices yet for this contact.",
      "No visits coming up for this contact.",
      "No open tasks for this contact.",
      "Files",
      "Add file",
      "No files yet.",
      "Download",
      "Remove",
      "File uploaded",
      "Uploading the file...",
      "You can add PDF, PNG, JPEG and CSV files up to 10 MB each.",
      "Remove this file?",
      "No quotes linked yet.",
      "No invoices linked yet.",
      "Next booking",
      "Open bookings",
      "Notes and tags",
      "Add note",
      "Edit note",
      "Save note",
      "No note has been saved for this person.",
      "Recent messages",
      "In",
      "Out",
      "All messages",
      "No message has gone to or from this person yet.",
      "Open timeline",
      "Recent activity",
      "No activity is logged for this person yet.",
      "Emails",
      "Held",
      "No held or sent email for this person.",
      "Activity",
      "Overview",
      "Status at a glance",
      "Has a booking",
      "Job done",
      "Left a review",
      "Has replied",
      "No status mark has been recorded for this person.",
      "Edit details",
      "Name",
      "Phone",
      "Email",
      "Notes",
      "Save changes",
      "Pipeline",
      "Messages",
    ],
    routes: ["/contacts", "/contacts/[id]", "/contacts/[id]/edit", "/contacts/[id]/statement", "/s/[token]", "/pipeline", "/projects", "/quotes", "/invoices", "/visits", "/tasks"],
  },

  {
    topic: "contacts-companies",
    slug: "the-client-page",
    section: "The record",
    title: "The client page",
    answer:
      "The client page is the read-only page a customer opens from one link, without signing in. It shows their details, what they still owe, and a **Quotes and invoices** list with the state of each row and a way to open it.",
    steps: [
      {
        text: "Open the contact and find the **Client page** card under the overview.",
        see: "The card explains that one link shows this person their quotes, invoices and projects. Press **Make client link** to create it, then press **Copy client link** to copy the link and send it to the customer. The copied line reads **Link copied**.",
      },
      {
        text: "The customer opens the link in a browser, with no sign-in.",
        see: "The page shows the business name, the person's name and **Still to pay**, then the **Quotes**, **Invoices**, **Projects** and **Quotes and invoices** sections.",
      },
      {
        text: "Read the **Quotes and invoices** list below the other sections.",
        see: "Each row shows the quote or invoice number, its amount, a plain state word and its date, newest first. Press a row to open that quote or invoice in the same tab. Quotes that were sent, accepted, declined or expired appear. Invoices that were sent, paid, part paid or void appear. A draft quote or an invoice that was never sent never appears, and no other customer's row appears.",
      },
      {
        text: "Press **Show more** when the list is long.",
        see: "The first page shows five rows. **Show more** loads the next page of rows from the server.",
      },
      {
        text: "When there is nothing yet, read **Nothing here yet.**",
        see: "The line shows when the customer has no sent quote and no visible invoice.",
      },
      {
        text: "To stop the page, press **Turn the link off** on the card.",
        see: "A confirmation reads **Turn the link off** and **This link will stop working. Make a new one later if you need it.** Press **Turn off**. The old link then shows **This page is not available.**",
      },
    ],
    ifThisDoesNotWork: [
      "If the page reads **This page is not available.**, the link is wrong or the owner turned it off. Make a new link on the contact page.",
      "If a quote or invoice is missing from **Quotes and invoices**, check that the quote was sent or answered and the invoice was marked sent. Drafts stay hidden.",
      "A void invoice still shows its state if it had a public link. Opening it can show that the invoice is no longer available.",
    ],
    whatHappensNext:
      "Read [[contacts-companies/the-contact-page]] to see the contact card, [[calendar-reviews/quotes-page]] to send a quote, or [[calendar-reviews/invoices-page]] to send an invoice.",
    related: [
      "contacts-companies/the-contact-page",
      "calendar-reviews/quotes-page",
      "calendar-reviews/invoices-page",
    ],
    source:
      "app/c/[token]/page.tsx; components/client-page/ClientPageView.tsx; lib/client-page.ts; lib/db/client-page.ts; components/client/contacts/ContactClientLink.tsx; components/client/quotes/CopyClientLinkButton.tsx; lib/quote-client-link.ts; lib/http/guarded-routes.ts",
    labels: [
      "Client page",
      "Make client link",
      "Copy client link",
      "Link copied",
      "Quotes and invoices",
      "Nothing here yet.",
      "Show more",
      "Still to pay",
      "Quotes",
      "Invoices",
      "Projects",
      "Sent",
      "Accepted",
      "Paid",
      "Part paid",
      "Void",
      "Expired",
      "This page is not available.",
      "Turn the link off",
      "This link will stop working. Make a new one later if you need it.",
      "Turn off",
    ],
    routes: ["/c/[token]"],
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
      {
        text: "When Projects is on, a person page and a company page each show a **Projects** block.",
        see: "The projects linked to that person or company with their stage and due date, or **No project is set up for this person yet.** or **No project is set up for this company yet.** Press **Add project** to add one, or **All projects** to open Projects.",
      },
    ],
    ifThisDoesNotWork: [
      "If the save fails, read the line and press **Save company** again. A company that fails leaves the person unchanged.",
      "To take the person off a company, pick **No company** and press **Save company**. The toast says **The company was unlinked.**",
    ],
    whatHappensNext:
      "Read [[contacts-companies/the-companies-page]] to change the company name, the phone and the email for every person at once, [[projects/the-projects-page]] to see all projects, or [[pipeline/what-the-board-shows]] to see the company on a card.",
    related: [
      "contacts-companies/the-companies-page",
      "projects/the-projects-page",
      "pipeline/what-the-board-shows",
      "contacts-companies/the-contact-page",
    ],
    source:
      "components/client/ContactCompanyCard.tsx; app/(client)/contacts/actions.ts; components/client/projects/ProjectsBlock.tsx; lib/projects.ts; agents/specs/leads-companies.md step 4",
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
      "Projects",
      "No project is set up for this person yet.",
      "No project is set up for this company yet.",
      "Add project",
      "All projects",
    ],
    routes: ["/contacts", "/contacts/[id]", "/contacts/[id]/edit", "/projects"],
  },

  {
    topic: "contacts-companies",
    slug: "the-companies-page",
    section: "Company",
    title: "The Companies page",
    answer:
      "**Companies** lists every business behind your people. Open one company to see its history and everything linked to it.",
    steps: [
      {
        text: "Open **Companies**. The description reads **The businesses behind your people.**",
        see: "The count at the top, such as 24 companies, then one row for each company, with **Company** and **People**.",
      },
      {
        text: "Read the **Company** column.",
        see: "The company logo or default icon, the company name, and the website, or **No website**.",
      },
      {
        text: "Read the **People** column.",
        see: "**No one yet**, **1 person**, or a count such as **4 people**.",
      },
      {
        text: "Type a name or website in **Search companies** to find one company.",
        see: "The rows that match the name or website as you type. The count reads, for example, 24 companies, or 3 of 24 companies when a search is active.",
      },
      {
        text: "Press the company name to open the company.",
        see: "The company page with its header card, **Timeline**, and linked records. Read [[contacts-companies/the-company-page]] for each block.",
      },
      {
        text: "Use the row menu to press **Open company**, **Call company**, **Email company**, **Open website**, or **Edit company**.",
        see: "The **Edit company** panel with **Company name**, **Phone**, **Email** and **Website**, then the toast **Company saved**.",
      },
      {
        text: "A person joins a company when a lead or a contact carries its name. Read [[contacts-companies/company-and-person]] to set it on one person.",
        see: "The person on the company page. A company of the same name is reused, so one company never appears twice.",
      },
    ],
    ifThisDoesNotWork: [
      "If the page reads **No companies yet.**, no person has a company name yet. Win a lead with a company, or add a company name to a person.",
      "If a search finds nothing, read **No companies match that search.** Press **Clear search** to see every company again.",
      "If the save fails, read the line on the panel. A failed save leaves the company unchanged.",
    ],
    whatHappensNext:
      "Read [[contacts-companies/the-company-page]] to see the company's timeline and linked records, or [[contacts-companies/company-and-person]] to link a person to a company.",
    related: [
      "contacts-companies/the-company-page",
      "contacts-companies/company-and-person",
      "contacts-companies/the-contact-page",
    ],
    source:
      "app/(client)/companies/page.tsx; components/client/companies/CompanyListMark.tsx; components/client/companies/CompanyRowActions.tsx; components/client/CompanyEditDialog.tsx; lib/companies.ts; lib/db/companies.ts; lib/list-count.ts",
    labels: [
      "Companies",
      "The businesses behind your people.",
      "Company",
      "People",
      "No website",
      "No one yet",
      "1 person",
      "Search companies",
      "Clear search",
      "Open company",
      "Call company",
      "Email company",
      "Open website",
      "Edit company",
      "Company name",
      "Phone",
      "Email",
      "Website",
      "Save company",
      "Company saved",
      "No companies yet.",
      "No companies match that search.",
    ],
    routes: ["/companies", "/companies/[id]", "/contacts", "/leads"],
  },

  {
    topic: "contacts-companies",
    slug: "the-company-page",
    section: "Company",
    title: "The company page",
    answer:
      "The company page is the record for one company. It starts with the company name and header facts, plus the actions for the company. Below it you see the money totals, upcoming work, recent activity, timeline, related people and the rest of the linked records. **Files** keeps the signed contract, brand assets and screenshots for the company.",
    steps: [
      {
        text: "Open a company from **Companies**.",
        see: "The header card with the logo, the company name, the phone, the website and the line that says how long the company has been a customer. The header also shows **Domain**, **Industry**, **Owner** and **Created**. A missing fact reads **No domain**, **No industry** or **No owner**.",
      },
      {
        text: "Use the actions in the page header.",
        see: "**Edit** opens the company editor. **New quote** opens a new quote. **New invoice** opens the accepted quotes to bill. **Book a visit** opens the calendar on a new visit when the calendar is on. An action you cannot use is not shown.",
      },
      {
        text: "Read **Money** below the header.",
        see: "**Open quotes** shows the open quote count and value. **Unpaid invoices** shows the unpaid count and amount still owed. **Paid this year** shows payments recorded for this company in the current year. When there is nothing to show, the card reads **No open quotes for this company.**, **No unpaid invoices for this company.** or **No payment is recorded for this company this year.** Press **Open invoices** for the invoice list.",
      },
      {
        text: "Read **Work**.",
        see: "**Upcoming visits** lists the next visits with the day, time and service and opens the visit or the contact. **Open tasks** lists the open tasks with the due date and opens the task. Empty lists read **No upcoming visits for this company.** and **No open tasks for this company.**",
      },
      {
        text: "Read **Activity** when you are the Owner.",
        see: "The last five entries in the company activity log, newest first, each with what changed and when. When empty, it reads **No company activity is logged yet.** Press **Open activity log** for the full list. Staff do not see this card.",
      },
      {
        text: "Read the strip and the **Timeline**.",
        see: "**Main contact**, **Open deals** with their total value, and **Open invoices** with the amount owed and the overdue amount. The timeline lists notes, deal moves, quotes, invoices, payments, visits and emails, newest first. Each entry has a date, a short line and a link to its record. Press **Show more** to load older entries. When there is nothing yet, read **Nothing has happened with this company yet.**",
      },
      {
        text: "Read **Related people**.",
        see: "Each linked person with role, email, next visit and marks, and a link to the person record. A missing role or email reads **No role** or **No email**. When empty, it reads **No contacts linked yet.** Press **Add the first person** or **Add person**.",
      },
      {
        text: "Read **Deals**, **Quotes** and **Invoices**.",
        see: "The deal line shows **Open value** and **Won value** totals, and each open deal shows its stage, value, close date and activity. Quotes and invoices show up to five recent records with status and amount. Empty lists read **No deals linked yet.**, **No open deals yet.**, **No quotes linked yet.** and **No invoices linked yet.** Press **Open pipeline**, **Open the pipeline**, **See all quotes** or **See all invoices** for the full lists.",
      },
      {
        text: "Read **Business** and **About** for the rest of the company details.",
        see: "**Business** shows **Phone**, **Email**, **Website** and **Notes**. **About** shows **Created**, **Last activity**, **Tags** and **Custom fields**. When no tag or custom field is saved, it reads **No tag or custom field is saved for this company yet.**",
      },
      {
        text: "If **Bookings** is on, read **Bookings**.",
        see: "The next appointment for anyone at this company, or **No appointment is booked for anyone at this company.** Press **Open calendar** or **Open the calendar**.",
      },
      {
        text: "If Messages is on, read **Messages**.",
        see: "The last five messages with anyone at the company. When empty, it reads **No message has gone to or from anyone at this company.** Press **Open messages** or **All contacts**.",
      },
      {
        text: "Read **Files** to keep the signed contract, brand assets and screenshots on this company.",
        see: "Each file with its name, its size, the person who uploaded it and when. Press **Download** to open it through a checked link. When nothing is saved, it reads **No files yet.** with **Add file** beside it.",
      },
      {
        text: "Press **Add file**, choose one file and wait for **File uploaded**. Press **Remove**, then confirm, to delete a file.",
        see: "You can add PDF, PNG, JPEG and CSV files up to 10 MB each. The toast **Uploading the file...** shows while it saves. A refused file shows a plain line and adds nothing. Staff read and download files but do not add or remove them.",
      },
      {
        text: "To set or remove the logo, use the logo control in the header card.",
        see: "The new logo shows at once. The save is confirmed by the server. If it fails, the old logo returns and an error says the logo did not save.",
      },
    ],
    ifThisDoesNotWork: [
      "If the **Main contact** cell reads **No contact linked yet.**, add a person to the company first.",
      "If the header shows no phone or website, the company has no value saved for that field. Press **Edit** to add it.",
      "If an action is missing, your role cannot use it or its module is off. Ask the Owner to check your role or the plan.",
      "If the logo does not save, read the error under the logo. The old logo stays in place.",
      "If a list is empty, read its empty line and add the missing record from the company or its person.",
    ],
    whatHappensNext:
      "Read [[contacts-companies/the-companies-page]] to find a company, [[contacts-companies/the-contact-page]] to open one person at the company, or [[pipeline/the-deal-page]] to open an open deal.",
    related: [
      "contacts-companies/the-companies-page",
      "contacts-companies/the-contact-page",
      "contacts-companies/company-and-person",
    ],
    source:
      "app/(client)/companies/[id]/page.tsx; components/client/company/CompanyHeaderCard.tsx; components/client/company/CompanyOverviewCards.tsx; components/client/company/CompanyContentBlocks.tsx; components/client/CompanyTimeline.tsx; components/client/CompanyLogoControl.tsx; components/shared/LinkedRecordLists.tsx; lib/db/company-content.ts; lib/db/company-overview.ts; lib/db/company-timeline.ts; components/client/files/RecordFiles.tsx; lib/db/record-files.ts; supabase/migrations/20261220030000_record_files.sql; D-521; D-526",
    labels: [
      "Companies",
      "Company",
      "Domain",
      "Industry",
      "Owner",
      "Created",
      "No domain",
      "No industry",
      "No owner",
      "Edit",
      "New quote",
      "New invoice",
      "Book a visit",
      "Money",
      "Open quotes",
      "Unpaid invoices",
      "Paid this year",
      "No open quotes for this company.",
      "No unpaid invoices for this company.",
      "No payment is recorded for this company this year.",
      "Open invoices",
      "Work",
      "Upcoming visits",
      "Open tasks",
      "No upcoming visits for this company.",
      "No open tasks for this company.",
      "Files",
      "Add file",
      "No files yet.",
      "Download",
      "Remove",
      "File uploaded",
      "Uploading the file...",
      "You can add PDF, PNG, JPEG and CSV files up to 10 MB each.",
      "Remove this file?",
      "Activity",
      "Open activity log",
      "No company activity is logged yet.",
      "Timeline",
      "Show more",
      "Nothing has happened with this company yet.",
      "Main contact",
      "Open deals",
      "No contact linked yet.",
      "Related people",
      "No role",
      "No email",
      "No visit booked",
      "Add the first person",
      "Add person",
      "No contacts linked yet.",
      "Deals",
      "Open value",
      "Won value",
      "No deals linked yet.",
      "No open deals yet.",
      "Open pipeline",
      "Open the pipeline",
      "Quotes",
      "Invoices",
      "No quotes linked yet.",
      "No invoices linked yet.",
      "See all quotes",
      "See all invoices",
      "Business",
      "Phone",
      "Email",
      "Website",
      "Notes",
      "About",
      "Last activity",
      "Tags",
      "Custom fields",
      "No tag or custom field is saved for this company yet.",
      "Bookings",
      "No appointment is booked for anyone at this company.",
      "Open calendar",
      "Open the calendar",
      "Messages",
      "No message has gone to or from anyone at this company.",
      "Open messages",
      "All contacts",
      "Upload logo",
      "Remove logo",
    ],
    routes: [
      "/companies",
      "/companies/[id]",
      "/contacts",
      "/leads",
      "/quotes/new",
      "/quotes",
      "/invoices",
      "/pipeline",
      "/messages",
      "/calendar",
      "/tasks",
      "/activity",
    ],
  },

  {
    topic: "contacts-companies",
    slug: "download-a-list",
    section: "The list",
    title: "Download a list as a CSV file",
    answer:
      "On **Contacts**, **Companies**, **Pipeline**, **Invoices**, **Visits**, **Quotes**, **Services** and **Expenses**, the **Download CSV** button next to the list controls saves the records you can see as a spreadsheet file.",
    steps: [
      {
        text: "Open the list and set its search, filters and sort. On **Pipeline**, pick the pipeline first.",
        see: "The **Download CSV** button next to the list controls.",
      },
      {
        text: "Press **Download CSV**.",
        see: "The toast **Preparing the CSV...** while the file is made. When it is ready, the file downloads and the toast says **CSV downloaded** with the file name. If it fails, the toast says **CSV not downloaded** and **The file did not download. Try again.**",
      },
      {
        text: "Read the file in a spreadsheet. It has a header row with plain column names and one row per record.",
        see: "The columns by list: **Contacts**: Name, Email, Phone, Company, Tags, Created date. **Companies**: Name, Main contact name, Phone, Email, Created date. **Deals**: Title, Stage, Amount, Currency, Contact name, Company name, Expected close date, Created date. **Invoices**: Number, Customer name, Status, Issue date, Due date, Total, Amount paid, Balance. **Visits**: Day and time, Person, Service, Price, State, Handled by. **Quotes**: Number, Customer name, Status, Issue date, Expiry date, Total, Currency. **Services**: Name, Active, Price, Duration, Created date.",
      },
      {
        text: "Check how the rows match the screen.",
        see: "The file uses the same search, filters, sort and timezone dates as the screen. It includes every matching record, not only the rows on the current page. Your plan does not cap the rows in these lists. When a report filter is active, the file has the report rows.",
      },
      {
        text: "Read the list rules.",
        see: "A field with no value is blank. Deals include open deals in the selected pipeline only. Contacts include deleted people only when **Show deleted** is on; archived contacts are on the **Archived** page. Quotes use the business currency because a quote has no currency of its own. Active is **Yes** or **No**. Duration is in minutes.",
      },
      {
        text: "Open the file in a spreadsheet.",
        see: "A cell that starts with =, +, - or @ gets a leading apostrophe so a spreadsheet cannot run it. This includes a phone number that starts with +.",
      },
    ],
    ifThisDoesNotWork: [
      "If the toast says **CSV not downloaded** and **The file did not download. Try again.**, press **Download CSV** again.",
      "If the file has fewer rows than the list, check the search and filters. The file matches the screen. When a report filter is active, the file has the report rows.",
      "If a phone cell begins with an apostrophe, that is the formula guard for a phone number that starts with +.",
    ],
    whatHappensNext:
      "Read [[contacts-companies/the-contacts-page]], [[contacts-companies/the-companies-page]], [[pipeline/the-board-tabs-and-filters]] or [[calendar-reviews/invoices-page]] for the list on screen.",
    related: [
      "contacts-companies/the-contacts-page",
      "contacts-companies/the-companies-page",
      "pipeline/the-board-tabs-and-filters",
      "calendar-reviews/invoices-page",
    ],
    source:
      "components/client/DownloadCsvButton.tsx; lib/utils/csv.ts; lib/db/list-export.ts; app/(client)/export/route.ts; lib/toast.ts; commit 931f213; D-463",
    labels: [
      "Download CSV",
      "Preparing the CSV...",
      "CSV downloaded",
      "CSV not downloaded",
      "The file did not download. Try again.",
      "Contacts",
      "Companies",
      "Pipeline",
      "Invoices",
      "Show deleted",
      "Archived",
      "Name",
      "Email",
      "Phone",
      "Company",
      "Tags",
      "Created date",
      "Main contact name",
      "Deals",
      "Title",
      "Stage",
      "Amount",
      "Currency",
      "Contact name",
      "Company name",
      "Expected close date",
      "Number",
      "Customer name",
      "Status",
      "Issue date",
      "Due date",
      "Total",
      "Amount paid",
      "Balance",
    ],
    routes: ["/contacts", "/companies", "/pipeline", "/invoices"],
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
        text: "Read the line above the board. It shows the total open pipeline value and how many open deals you have, in your business currency. Closed and won stages stay out. For example, it reads ₱120,000 across 8 open deals. When no deal is open, it reads **No open deals yet.**",
        see: "The open total, and a small line **Deals with no value in your currency count in the deal count and add nothing to the total.** when a deal adds nothing to the total.",
      },
      {
        text: "Read the top of each column. Under the stage name, a muted line shows how many deals are in that stage and the sum of their values, such as 6 deals · $16,000. A zero sum shows plainly, as 0 deals · $0.",
        see: "The stage name, then the deal count and sum. **Search deals** with **Deal title or contact name**, and **Owner** when there is more than one member. Each card opens the deal.",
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
      {
        text: "Open the menu on a deal and choose **Archive** or **Remove**. On **Leads** and **Contacts**, you can also tick one or more rows to archive or remove them together.",
        see: "**Archive** hides the deal from the board and keeps its data. **Remove** moves it to the bin for 30 days. Archived contacts do not count toward your contact limit.",
      },
    ],
    ifThisDoesNotWork: [
      "If a card is missing, clear the filters. Each filter starts at **Any source**, **Any tag**, **Any activity** and **Any stage**, and **Clear all** brings the board back.",
      "A stage with no deal in it reads **No deals in this stage yet.**",
      "If the board is empty, read [[pipeline/the-empty-board]].",
    ],
    whatHappensNext:
      "Read [[pipeline/the-columns-and-stages]] for the column names and their order.",
    related: ["pipeline/the-columns-and-stages", "pipeline/the-empty-board"],
    source:
      "app/(client)/pipeline/page.tsx; components/client/PipelineView.tsx; components/client/pipeline/PipelineValueHeader.tsx; components/client/pipeline/PipelineStageHeading.tsx; lib/db/opportunities-board.ts; agents/specs/leads-companies.md step 3",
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
      "Archive",
      "Remove",
      "Search deals",
      "Deal title or contact name",
      "Owner",
      "No deals in this stage yet.",
      "No open deals yet.",
      "Deals with no value in your currency count in the deal count and add nothing to the total.",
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
        text: "Read the stage name at the top of a column. Under it, a muted line shows the deal count and the sum of the values in that stage, in your business currency. A zero sum shows plainly, as 0 deals · $0.",
        see: "The stage name, then the deal count and sum. Deals with no value still count in the deal count and add nothing to the sum.",
      },
      {
        text: "The default board runs New, Contacted, Booked, Won and Lost.",
      },
      {
        text: "An admin can add, rename or mark a stage in **Manage pipelines**.",
        see: "**Stage name**, and the **Won** and **Lost** marks on a stage.",
      },
      {
        text: "A stage with no deal in it says **No deals in this stage yet.**",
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
      "components/client/PipelineView.tsx; components/client/ManagePipelinesDialog.tsx; lib/db/opportunities-board.ts; supabase/migrations/20261209000000_pipeline_opportunities.sql",
    labels: [
      "Manage pipelines",
      "Stage name",
      "Won",
      "Lost",
      "No deals in this stage yet.",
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
      "The **Dashboard** is the first screen after sign-in. **What needs you today** sits at the very top with four counts, each a link to its filtered list: invoices past due, quotes waiting on a reply, tasks due today or late, and appointments today. For a new business, **Set up your business** sits under the strip until all four steps are done, the business has a client and an invoice, or someone presses **Hide this**. Under it, the **Today** card shows the late invoices, tasks due, leads to answer and running timers that need you now. **Needs you today** lists overdue invoices, today's and upcoming visits, deals that need a nudge, and messages waiting for a reply. **Quick actions** follows. The **Overview** area pairs **Money**, when Quotes is on, beside the four counts, with **Money this month** under them. When Projects is on, **Your week** follows **Overview** with hours logged this week. **Follow-ups and leads** pairs **Follow-ups** beside **Leads by source, this week** and **Needs attention** when those are on. **Recent activity** closes the page with the newest few changes across contacts and deals.",
    steps: [
      {
        text: "Start with **What needs you today** at the top. Each card is one count and one plain line that opens the list filtered to what that count means.",
        see: "Four cards side by side on desktop and stacked on a phone: **3 invoices past due** with a line such as **The oldest is 12 days late**, **2 quotes waiting on a reply** with **Sent and not answered yet**, **4 tasks due today or late** with **The oldest is 2 days late** or **All are due today**, and **1 appointment today** with **The first starts at 9:00 AM**. Each card opens its filtered list: **Invoices** with **Overdue** selected, **Quotes** with **Waiting** selected, **Follow-ups** with **Due today or late** selected, and **Calendar** on today's day. A person whose role cannot see money does not see the invoice card. Staff see only their own tasks in the task count, and the task link opens **Follow-ups** with **Me** selected. When a card is zero it shows a calm line instead of a zero: **No invoices past due**, **No quotes are waiting on a reply**, **No tasks are due today or late**, or **No appointments today**. When all four cards are zero, the strip becomes one line: **Nothing is waiting on you today.** and the rest of the Dashboard stays the same. No card shows a money amount.",
      },
      {
        text: "If this is a new business, start with **Set up your business** under the strip.",
        see: "Four rows with an open circle or **Done**, and a link to the page for each row. Press **Hide this** to hide the card for the business. The card also hides itself when all four rows show **Done**, or when the business has both a client and an invoice.",
      },
      {
        text: "Read the **Today** card next. Each group shows only when it has something.",
        see: "**Late invoices** lists up to three sent invoices past their due day with money still owed, with the customer, the amount and **3 days late**, then a count such as **2 more late invoices** that opens **Owed to you** in **Reports**. **Tasks due** lists up to three open tasks due today or earlier, with the task title, its project and **due today** or **2 days late**, then a count such as **2 more tasks** that opens **Tasks**. **Leads to answer** lists up to three leads with no reply or no contact yet, older than a day, with the name and a wait such as **Waiting 2 days**, then a count such as **2 more leads** that opens **Leads**. **Running timers** lists every timer running now, with the task, the project, the person and the time such as **1h 30m**. Each row opens its record. Staff see their own tasks and their own timer; invoices and leads show the same rows those pages show to staff. When all four groups are empty, the card reads **Nothing needs you today.** and stays one line.",
      },
      {
        text: "Under the **Today** card, read **Needs you today**. It shows what needs a decision first.",
        see: "**Overdue invoices** gives the count, the total still owed, and the oldest one or two overdue invoices with customer and amount. **Today and next visits** lists today's visits and the next few upcoming visits with time, contact and service. **Deals that need a nudge** lists open deals whose next action is past due or that have no activity for 7 days. **Waiting for replies** lists people who wrote in and have not had a reply. Each row opens the record or conversation it names. When a group is empty it says so in one sentence, as in **No visits booked for today.**",
      },
      {
        text: "Use **Quick actions** next to add a contact, add a lead, start an invoice, add a booking, or invite a member.",
        see: "The presses are **Add contact**, **Add lead**, **New invoice**, **Add booking**, and **Invite member**. You see only the actions your role and your plan allow.",
      },
      {
        text: "If the business has Quotes on, read **Money** in the **Overview** area. It adds up what customers still owe on sent invoices.",
        see: "**Still owed**, **Unpaid invoices**, **Past the due day** and **Paid last 30 days**, then the unpaid invoices oldest due day first, each with its due day, a late badge when it is late and what is still owed. Press an invoice to open it, or press **Invoices**. When nothing is owed, read **Nothing is unpaid right now.** or **No invoices have been made yet.** and press **Send an invoice** to open accepted quotes. The question mark reads **Money counts sent invoices that still have a balance. Draft, paid and void invoices are not counted as owed. Paid last 30 days adds the payments you recorded in the last 30 days.**",
      },
      {
        text: "Under **Money**, read **Money this month**. It answers what you invoiced and collected this month and what is still owed today.",
        see: "**Invoiced**, **Paid** and **Still owed** in your business currency, with no decimals for whole amounts. **Invoiced** adds sent and paid invoices issued this month, so draft and void invoices count nothing. **Paid** adds the payments you recorded this month, so a part payment counts once. **Still owed** is what sent invoices still have a balance today. The question mark explains the same rules and names the business time zone for months and late days.",
      },
      {
        text: "Under those numbers, read **Next unpaid invoices** and **Paid in the last six months**.",
        see: "Up to three sent unpaid invoices oldest due day first, each with customer name, amount, due day and plain words such as **3 days late**, **due tomorrow** or **due 30 Dec**. Press one to open that invoice. Under that, **Paid in the last six months** shows one bar for each of the last six months with the month's first three letters below, and no chart. Press **Invoices** to open the list. With no invoices yet, read **No invoices yet.** and press **Open invoices**.",
      },
      {
        text: "Beside **Money**, or across **Overview** when Quotes is off, read the four counts: **New leads today**, **Replies waiting**, **Bookings today** and **Jobs done this week**.",
        see: "A number on each card. The small question mark on a card explains what it counts.",
      },
      {
        text: "Read **Your week** under **Overview** when Projects is on. **This week** runs Monday through today in the business time zone. It shows **Your hours** to one decimal and how they compare with last month's same week. An owner or admin also sees **Everyone's hours** in the business.",
        see: "The **Your week** card with **Your hours** and the comparison line, such as **Same as last month's same week** or a change in hours. **Everyone's hours** shows beside your hours only for an owner or admin. A running timer does not count until you press **Stop**. The question mark explains the card.",
      },
      {
        text: "Read **Top projects this week** in **Your week**. Press a project name to open the project, press **Show the rest** when more projects are loaded, press **See the time** to open **Projects**, or press **Start a timer** to open **Tasks**.",
        see: "Project rows with the project name and its hours to one decimal. **Show the rest** opens the other rows already loaded. **See the time** opens **Projects** and **Start a timer** opens **Tasks**. When no time is logged, read **No time logged this week.**",
      },
      {
        text: "In **Follow-ups and leads**, work the **Follow-ups** card from top to bottom. It is grouped as **Overdue**, **Due today**, **Upcoming** and **No next action**.",
        see: "Each row opens the deal, ready for the next step. **Previous** and **Next** walk a long list. **No open opportunities** means nothing is due.",
      },
      {
        text: "Read **Needs attention** beside it. It lists the people who have not replied or have gone quiet.",
        see: "The title opens the contacts list. **Nothing is waiting** when everyone has a reply or a recent touch, and a link to **Open contacts**.",
      },
      {
        text: "When reporting is on, read **Leads by source, this week** in the same area.",
        see: "One bar for each source, and **No leads this week** when nothing came in.",
      },
      {
        text: "Finish with **Recent activity** at the bottom. It shows the newest five changes across contacts and deals, newest first.",
        see: "Notes, new contacts, deals opened, stage moves, visits and invoices, each opening its record. Use **All contacts** or **All deals** to open the full lists.",
      },
    ],
    ifThisDoesNotWork: [
      "If one card shows a short error, press its **Try again** press. The other cards stay on the screen.",
      "If a card in **What needs you today** is zero, read its calm line: **No invoices past due**, **No quotes are waiting on a reply**, **No tasks are due today or late**, or **No appointments today**. When all four are zero, read **Nothing is waiting on you today.** Open the page from its card or the menu to check the rows.",
      "If a number reads **0** and you expect a lead, open **Leads** and check the source and the date.",
    ],
    whatHappensNext:
      "Read [[start-here/your-first-day]] for the first week, or [[leads/what-the-leads-page-shows]] to work the list behind the counts.",
    related: ["start-here/your-first-day", "leads/what-the-leads-page-shows", "inbox-messages/the-notifications-page"],
    source:
      "app/(client)/dashboard/page.tsx; components/client/DashboardNeedsToday.tsx; components/client/DashboardTodayCard.tsx; components/client/NeedsYouToday.tsx; components/client/RecentActivity.tsx; components/client/MoneyCard.tsx; components/client/MoneyThisMonthCard.tsx; components/client/YourWeekCard.tsx; components/client/FirstRunChecklist.tsx; lib/dashboard-needs-today.ts; lib/db/dashboard-needs-today.ts; lib/db/quotes.ts; lib/quote-list.ts; lib/calendar-month.ts; lib/first-run-checklist.ts; lib/db/first-run-checklist.ts; lib/dashboard-today-card.ts; lib/db/dashboard-today-card.ts; lib/db/dashboard-today.ts; lib/db/dashboard-activity.ts; lib/db/dashboard.ts; lib/db/dashboard-time.ts; lib/dashboard-time.ts; lib/db/reports-owed.ts; lib/db/tasks.ts; lib/db/leads.ts; lib/db/time-entries.ts; lib/db/profile-names.ts; lib/db/money.ts; lib/db/money-month.ts; lib/money-month.ts; lib/money-words.ts; lib/follow-up.ts; lib/follow-ups.ts; lib/invoice-list.ts; supabase/migrations/20261222140000_dashboard_time_week.sql",
    labels: [
      "Dashboard",
      "What needs you today",
      "Nothing is waiting on you today.",
      "No invoices past due",
      "No quotes are waiting on a reply",
      "No tasks are due today or late",
      "No appointments today",
      "Due today or late",
      "clear the filter",
      "Today",
      "Overview",
      "Follow-ups and leads",
      "Needs you today",
      "Overdue invoices",
      "Today and next visits",
      "Today",
      "Next visits",
      "Deals that need a nudge",
      "Waiting for replies",
      "Recent activity",
      "All contacts",
      "All deals",
      "tasks due today",
      "task due today",
      "invoices past due",
      "invoice past due",
      "No invoice is overdue.",
      "No visits booked for today.",
      "No upcoming visits are booked.",
      "Late invoices",
      "Tasks due",
      "Leads to answer",
      "Running timers",
      "Nothing needs you today.",
      "Owed to you",
      "due today",
      "No deal needs a nudge today.",
      "No message is waiting for a reply.",
      "No recent activity yet.",
      "Quick actions",
      "Add contact",
      "Add lead",
      "New invoice",
      "Add booking",
      "Invite member",
      "Set up your business",
      "Four steps to get started. Each step opens the page where you do it.",
      "Hide this",
      "Done",
      "Add your first client",
      "Create your first invoice",
      "Connect your payments",
      "Set up your business details",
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
      "Money",
      "Your week",
      "Your hours",
      "Everyone's hours",
      "Top projects this week",
      "No time logged this week.",
      "See the time",
      "Start a timer",
      "Show the rest",
      "This week",
      "Same as last month's same week",
      "vs last month's same week",
      "Invoices",
      "Still owed",
      "Unpaid invoices",
      "Past the due day",
      "Paid last 30 days",
      "Nothing is unpaid right now.",
      "No invoices have been made yet.",
      "Send an invoice",
      "No customer",
      "Money this month",
      "Invoiced",
      "Paid",
      "Next unpaid invoices",
      "Paid in the last six months",
      "No invoices yet.",
      "Open invoices",
      "due today",
      "due tomorrow",
      "Money counts sent invoices that still have a balance. Draft, paid and void invoices are not counted as owed. Paid last 30 days adds the payments you recorded in the last 30 days.",
    ],
    routes: ["/dashboard", "/contacts", "/companies", "/pipeline", "/invoices", "/quotes", "/settings", "/settings/emails", "/automations"],
  },

  {
    topic: "start-here",
    slug: "find-anything-fast",
    section: "Every day",
    title: "Find anything fast",
    answer:
      "Use the search in the top bar, or press Ctrl+K (Cmd+K on Mac), to find a contact, a lead, an invoice, a quote or a project in this business. Each kind has its own group with the closest five results and a plain See all line to its full list. Type to filter, use Up and Down to move the highlight, Enter to open it, and Esc to close. Records your plan does not include never appear, and an amount shows only in the business currency.",
    steps: [
      {
        text: "Press the search button at the top of any page, or press Ctrl+K (Cmd+K on Mac).",
        see: "The field **Search this business** opens with the cursor ready, and the line **Type a name or a number.**",
      },
      {
        text: "Type a name, a business name, a project name, a quote title or an invoice number like INV-1042.",
        see: "**Contacts**, **Leads**, **Invoices**, **Quotes** and **Projects** groups appear as you type. Each heading gives the number found, such as **Contacts, 3**, and each group shows at most five results, each with its name, a second line that tells it apart and its amount in the business currency. An invoice number also matches when you type only its digits, such as 1042.",
      },
      {
        text: "Press **See all** under a group to open its full list with the same word in the search field.",
        see: "The contacts, leads, invoices, quotes or projects list opens filtered by that word, with a plain line that names it and a link to clear it.",
      },
      {
        text: "Read the line **Nothing matched \"log\". Try a client, an invoice number or a project.** when the word finds nothing.",
        see: "A line above the empty list, near the field. Change the word or check the spelling.",
      },
      {
        text: "Use Up and Down to move the highlight, Enter to open the highlighted result, and Esc to close.",
        see: "The contact opens its contact page, the lead opens its lead page, and the invoice, the quote or the project opens its own page.",
      },
    ],
    ifThisDoesNotWork: [
      "If the search says nothing matched, try a shorter word or check the spelling.",
      "If the search cannot load records, close the search and try again.",
    ],
    whatHappensNext:
      "Read [[start-here/the-dashboard]] to see today's numbers, or [[leads/what-the-leads-page-shows]] to work the list behind the counts.",
    related: ["start-here/the-dashboard", "leads/what-the-leads-page-shows"],
    source:
      "components/client/GlobalSearch.tsx; components/shared/HeaderUtilities.tsx; app/(client)/search-actions.ts; lib/db/record-search.ts; lib/record-search.ts; lib/search-commands.ts",
    labels: [
      "Search this business",
      "Type a name or a number.",
      "Nothing matched",
      "Try a client, an invoice number or a project.",
      "See all",
      "Contacts",
      "Leads",
      "Invoices",
      "Quotes",
      "Projects",
    ],
    routes: ["/dashboard", "/contacts", "/leads", "/invoices", "/quotes", "/projects"],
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
        see: "**Open** groups tasks under **Overdue**, **Today**, **This week**, **Later** and **Done**, each with its count. **Done** starts closed. **Activity** shows task changes, newest first.",
      },
      {
        text: "Read the groups from the top: **Overdue** first, then **Today**, **This week**, **Later** and **Done**. Press **Done** to open it and read done tasks.",
        see: "**Overdue** rows show how many days late the task is, such as 3 days late.",
      },
      {
        text: "Read the empty line in a group with no tasks.",
        see: "**No overdue tasks.**, **No tasks due today.**, **Nothing due this week.**, **No tasks later.** or **No done tasks.** A group with tasks shows no empty line.",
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
        see: "The task moves to **Done** at the bottom of the list. The confirmation explains what will change.",
      },
      {
        text: "Open **Activity** to see task changes, or **Activity history** on a task's details page.",
        see: "Each event says who made the change and when. The history includes created, assigned, edited, completed and reopened events.",
      },
      {
        text: "To put a done task back in its due group, open **Done**, choose **Reopen task** and confirm.",
        see: "The task keeps its original due day and returns to its due group. The activity record keeps both the completion and reopening events.",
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
      "If a task is missing, open **Done** inside **Open** and check whether it is done, or open **Activity**. Clear the person filter with **Show all tasks**.",
      "If a task change does not save, the row comes back and the toast reads **Not saved**. Press **Retry** in the toast.",
      "If a task is not in the group you expect, check its due day and whether it is done. A done task stays in **Done** until reopened.",
    ],
    whatHappensNext:
      "The **Dashboard** also lists the deals that went quiet and the bookings for today. Read [[start-here/the-dashboard]] for the whole screen.",
    related: ["start-here/the-dashboard", "contacts-companies/the-contact-page"],
    source: "app/(client)/tasks/page.tsx; app/(client)/tasks/[id]/page.tsx; components/client/tasks/TaskList.tsx; components/client/tasks/TaskHistory.tsx; lib/db/tasks.ts; lib/modules.ts",
    labels: [
      "Tasks",
      "Open",
      "Overdue",
      "Today",
      "This week",
      "Later",
      "Done",
      "Activity",
      "Add task",
      "Task",
      "Due",
      "Owner",
      "Belongs to",
      "Task added",
      "Task done",
      "Complete task",
      "Task details",
      "Edit task",
      "Activity history",
      "Reopen task",
      "Show all tasks",
      "No overdue tasks.",
      "No tasks due today.",
      "Nothing due this week.",
      "No tasks later.",
      "No done tasks.",
    ],
    routes: ["/tasks", "/tasks/[id]"],
  },

  {
    topic: "start-here",
    slug: "follow-ups",
    section: "Every day",
    title: "Follow-ups",
    answer:
      "**Follow-ups** puts every open task in one list, so you can see what to do first. The page counts your open work and how many tasks are late, then groups the tasks as **Overdue**, **Today**, **This week**, **Later** and **No due date**. Each task keeps its own due day, owner and link to a person, a company or a deal.",
    steps: [
      {
        text: "Open **Follow-ups** in the menu on the left.",
        see: "A line above the list reads how many tasks are open and how many are overdue.",
      },
      {
        text: "Read the groups from the top: **Overdue** first, then **Today**, **This week**, **Later** and **No due date**.",
        see: "Each group heading shows its own count. A group with no task is not shown.",
      },
      {
        text: "Read each row: the task title, the person or company it belongs to, the deal and its stage, the due day in plain words, and the owner.",
        see: "A due day reads **3 days late**, **1 day late**, **Today** or **Fri 26 Dec**.",
      },
      {
        text: "Choose **Everyone** or **Me** above the list to show one owner's work.",
        see: "The choice stays in the page address, so a refresh keeps it.",
      },
      {
        text: "Type a task title, a person or a company in **Search follow-ups** and press **Search**.",
        see: "The list narrows to matching tasks. Press **Clear** to read every open task again.",
      },
      {
        text: "Press a row's **Open task** to read its details, or press its title.",
        see: "The task details page shows its notes, owner, linked record and activity history.",
      },
      {
        text: "Choose **Mark done** in the actions on the right of a row.",
        see: "The row leaves the list at once. The toast **Task done** appears after the server saves it. If the save fails, the row comes back and the toast reads **Not saved** with **Retry**.",
      },
      {
        text: "Choose **Snooze to tomorrow** to push a task to the next day.",
        see: "The toast **Snoozing the task...** then **Task snoozed**, and the task moves to the **Today** group the next time the page loads.",
      },
      {
        text: "Choose **Clear** above the list to remove the search and the owner filter.",
        see: "Every open task is shown again.",
      },
    ],
    ifThisDoesNotWork: [
      "If the page reads **No follow-ups yet.**, no task is open. Add one from Tasks or from a contact's page.",
      "If the page reads **No follow-up matches this search and owner.**, press **Clear** to show every open task.",
      "If **Mark done** fails, the row comes back and the toast reads **Not saved**. Press **Retry** in the toast.",
      "If **Snooze to tomorrow** fails, the toast says the task did not move. Reload the page and try again.",
    ],
    whatHappensNext:
      "A completed task moves to **Completed** on [[start-here/tasks]], where you can reopen it. Read [[start-here/the-dashboard]] for the counts that lead to this page.",
    related: ["start-here/tasks", "start-here/the-dashboard"],
    source:
      "app/(client)/follow-ups/page.tsx; components/client/follow-ups/FollowUpsList.tsx; lib/follow-ups.ts; lib/db/follow-ups.ts; lib/modules.ts; D-522",
    labels: [
      "Follow-ups",
      "Everyone",
      "Me",
      "Search follow-ups",
      "Search",
      "Clear",
      "Overdue",
      "Today",
      "This week",
      "Later",
      "No due date",
      "Open task",
      "Mark done",
      "Snooze to tomorrow",
      "Task snoozed",
      "Snoozing the task...",
      "It is due tomorrow.",
      "No follow-ups yet.",
      "No follow-up matches this search and owner.",
      "Clear the filter",
      "No linked record",
    ],
    routes: ["/follow-ups", "/tasks", "/tasks/[id]"],
  },

  {
    topic: "inbox-messages",
    slug: "the-notifications-page",
    section: "The bell",
    title: "The Notifications page",
    answer:
      "**Notifications** holds the people, messages, bookings and team notices that are waiting for you. Open the bell at the top of the screen, or the page itself, and read a row in the right pane. A team notice opens the team page, or **Choose a business** when you were removed or left.",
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
      "app/(client)/notifications/page.tsx; components/shared/NotificationsInbox.tsx; lib/notifications.ts; lib/db/notification-feed.ts; D-513; D-516",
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
      "Team",
      "Choose a business",
    ],
    routes: ["/notifications", "/contacts", "/settings/users", "/choose-business"],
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
    title: "Held messages",
    answer:
      "**Held messages** is mail the app received for your business but did not forward yet. A daily mail limit or a missing mail setting can hold a message here so it is not lost. Open **Held messages** to read the message, release it, or delete it. While a release is going out, the row reads **Sending**.",
    steps: [
      {
        text: "Open **Held messages**. The **Waiting** view lists every message that is still held, including a message that is being sent, newest first, 25 at a time.",
        see: "A summary line in words, for example **3 messages are held for review. The oldest was held on 12 Dec.** Each row shows its state such as **Waiting** or **Sending**, when it was held, why in plain words, who it was for, the subject and the kind of mail.",
      },
      {
        text: "Press **Message** to read the stored message.",
        see: "The message opens in a dialog as plain text. Markup, links and scripts in a customer's words stay as words and do not run.",
      },
      {
        text: "Press **Release** to send the message once more through the normal forward path.",
        see: "If it sends, the row leaves **Waiting** at once and appears under **Handled** as **Released**. While it is going out, the row reads **Sending** and the line **This message is going out now. It cannot be deleted while it is sending.** shows under it. If the mail service does not accept a release, the message goes back to **Waiting** with the reason, so you can release it again. The row stays and says in plain words why, such as **The mail service did not accept the message. It was not sent. Try again in a minute.** The toast reads **Message sent** and **The message was sent.**",
      },
      {
        text: "Press **Delete** when the message should not be sent.",
        see: "A confirmation reads **Delete this message? It will not be sent.** and **This cannot be undone.** Press **Delete** in the dialog to agree. The row leaves **Waiting** at once and appears under **Handled** as **Deleted**. The toast reads **Deleted** and **The message was deleted.**",
      },
      {
        text: "Press **Handled** to see what was dealt with.",
        see: "Messages that were released or deleted, newest first, 25 at a time. Use **Previous** and **Next** to turn the pages.",
      },
    ],
    ifThisDoesNotWork: [
      "If a second press reads **This message was already deleted.** or **This message has already gone.**, the earlier press already dealt with the message. Nothing else was sent and nothing changed.",
      "If a second press while a message is sending reads **This message is going out. Wait a moment, then look again.** or **This message is going out and cannot be deleted.**, wait for the send to finish, then reload the page.",
      "If **Release** fails again, read the reason under the row. Check that **Alert email** is set in **Settings**, then press **Release** again.",
      "If a row is missing from **Waiting**, open **Handled**. A message that was released or deleted is kept there.",
    ],
    whatHappensNext:
      "Read [[setup/the-address-customers-answer]] to check where replies go, or [[account/settings]] to set the alert email that receives forwarded mail.",
    related: ["inbox-messages/messages", "inbox-messages/the-notifications-page", "account/settings"],
    source:
      "app/(client)/held-mail/page.tsx; app/(client)/held-mail/actions.ts; components/client/held-mail/HeldMailList.tsx; lib/db/held-mail.ts; lib/mail/held.ts; lib/mail/forward-delivery.ts; supabase/migrations/20261215002000_held_mail_screen.sql; supabase/migrations/20261215006000_held_mail_sending.sql; supabase/migrations/20261215024000_held_messages.sql",
    labels: [
      "Held messages",
      "Waiting",
      "Handled",
      "Released",
      "Deleted",
      "Message",
      "Release",
      "Delete",
      "Sending",
      "Message sent",
      "The message was sent.",
      "The message was deleted.",
      "Delete this message? It will not be sent.",
      "This cannot be undone.",
      "This message is going out now. It cannot be deleted while it is sending.",
      "This message was already deleted.",
      "This message has already gone.",
      "This message is going out. Wait a moment, then look again.",
      "This message is going out and cannot be deleted.",
      "The mail service did not accept the message. It was not sent. Try again in a minute.",
      "Previous",
      "Next",
      "Alert email",
      "Settings",
    ],
    routes: ["/held-mail", "/settings"],
  },

  {
    topic: "inbox-messages",
    slug: "replies",
    section: "Replies",
    title: "Replies",
    answer:
      "Replies appear here when a customer writes back to an email your business sent. Replies are private to the owner. Only the owner can read the Replies inbox and see customer replies on a contact page. The Replies inbox and contact replies show only when Messages is enabled. Replies only arrive after the inbound address is set up for your sending domain. The reply text is shown as plain text, and links in it are never run.",
    steps: [
      {
        text: "Open **Replies** in the sidebar.",
        see: "The **Replies** page with one card for each reply, newest first. When no reply has arrived, the page reads **No replies yet.** Only the owner sees **Replies** in the sidebar.",
      },
      {
        text: "Read a reply and press **Mark as read** to mark it **Read**.",
        see: "The badge changes from **New** to **Read**, and the toast reads **Reply marked as read** and **It no longer shows as new.**",
      },
      {
        text: "As the owner, open the person from **Contacts** and read the **Timeline** to see the reply on the contact timeline.",
        see: "The reply shows as **Reply from [name]: [subject]** with the reply text in plain text. Replies show on a contact page only when Messages is enabled.",
      },
    ],
    ifThisDoesNotWork: [
      "If you are not the owner, **Replies** does not show in the sidebar and customer replies do not show on the contact timeline. Ask the business owner.",
      "If Messages is not enabled for the business, **Replies** and contact replies do not show.",
      "If no reply has arrived, the page reads **No replies yet.** Replies appear here when a customer writes back to an email your business sent.",
      "If a reply does not show in the **Replies** list, check that the inbound address is set up for your sending domain.",
      "If the reply text has a link, read it as plain words. Links in a reply never run.",
    ],
    whatHappensNext:
      "Read [[inbox-messages/messages]] to see texts and email, or [[contacts-companies/the-contact-page]] to open a person's timeline.",
    related: ["inbox-messages/messages", "contacts-companies/the-contact-page", "setup/the-address-customers-answer"],
    source:
      "app/(client)/inbox/page.tsx; components/client/InboxReplies.tsx; app/(client)/inbox/actions.ts; lib/db/email-replies.ts; lib/db/contact-timeline.ts; lib/modules.ts; supabase/migrations/20261218100000_email_replies_owner_only.sql; commit e3eba1e; owner request 18 Dec 2026",
    labels: [
      "Replies",
      "Inbox",
      "Mark as read",
      "Read",
      "New",
      "Reply marked as read",
      "It no longer shows as new.",
      "No replies yet.",
      "Contacts",
      "Timeline",
      "Reply from",
      "Messages",
    ],
    routes: ["/inbox", "/contacts", "/contacts/[id]", "/messages"],
  },

  {
    topic: "automations",
    slug: "automations-page",
    section: "The Automations page",
    title: "The Automations page",
    answer:
      "**Automations** lets the business owner add, edit, turn on or off, and delete an automation. An automation runs inside this app when its trigger happens. On Automations, the Run log shows recent runs for this business, newest first. Each run names the automation, the trigger, the time it ran and what each step did. Successful means every step finished. Failed shows the reason, such as a missing email address. Held means quiet hours are on: automations do not run from 21:00 to 08:00 local time. A held run sends at 08:00 and the log shows how late it went out. The log shows 50 runs at a time; press Show more to load older runs. Automations can now start from more events. Quote accepted runs when a client accepts a quote on its link, or when you mark a quote accepted. Invoice paid runs when an invoice becomes fully paid; part payments do not start it. Booking confirmed runs when a client books a visit through the booking link. Visit coming up sends a template email a set number of hours before a booked visit. Pick 24 hours, 2 hours, or your own time from 1 to 720 hours. A cancelled visit, a past visit, or one that starts too soon gets no reminder. If the business has no mail sending set up, the run log says so and nothing sends. Deal stage changed runs when a deal moves to the stage you pick. In the automation form, choose the trigger. Deal stage changed also asks you to pick a stage. Only stages that exist for this business are shown. Quote accepted and Invoice paid need a linked contact.",
    steps: [
      {
        text: "Open **Automations**.",
        see: "The **Automations** page with **New automation** and **Your automations**. When none exists, it says **No automations yet**.",
      },
      {
        text: "Read **Your automations**. The count line shows how many automations you have. After you search or choose **On or off**, it shows how many match.",
        see: "**Search automations** with **Automation or template name** searches by automation name or template email name. Use **On or off** to show only automations that are on or only those that are off. Each card shows its trigger, the template email it sends, whether it is on or off, and when it last ran with what happened. If it has not run, it reads **Has not run yet.**",
      },
      {
        text: "**Templates**",
        see: "The **Automations** page shows ready-made templates: **Welcome a new lead**, **Confirm a booking**, and **Thank the customer when a deal is won**. Each card shows the trigger, timing, and steps in order. Only templates your plan allows are shown.",
      },
      {
        text: "Select **Use this template**.",
        see: "The normal form opens with the name, trigger, immediate timing, and steps filled in. Pick a template email for each email step. You can change any part before you save. Nothing is created until you select **Save**.",
      },
      {
        text: "An email step cannot be saved without a template email.",
        see: "Pick a template email before you save. If you have no template email, create one in Settings, Email.",
      },
      {
        text: "If you already have an automation with the same name in this business, choose a new name.",
        see: "The app shows: \"You already have an automation with that name. Choose a new name.\"",
      },
      {
        text: "Press **New automation**.",
        see: "The form with **Name**, **Trigger**, **Timing** and **Steps**. If you pick **Visit coming up**, **Hours before the visit** takes the place of **Timing**.",
      },
      {
        text: "Type a **Name**, choose a **Trigger** and a **Timing**.",
        see: "The triggers **New lead or contact**, **Quote accepted**, **Invoice paid**, **Booking confirmed**, **Visit coming up**, **Deal marked won** and **Deal stage changed**. For most triggers, the timing choices are **Immediately after the trigger** and **After a delay in minutes**.",
      },
      {
        text: "Choose **Visit coming up** to remind a customer before a booked visit.",
        see: "**Hours before the visit** starts at 24. Type 24 hours, 2 hours, or your own time from 1 to 720 hours. A cancelled visit, a past visit, or one that starts too soon gets no reminder.",
      },
      {
        text: "If you choose **Deal stage changed**, pick a **Stage** for the trigger.",
        see: "Only stages that exist for this business are shown. When no stage is picked, the form reads **Pick a stage for this trigger.**",
      },
      {
        text: "Under **Steps**, press **Add step** and choose an **Action**: **Send template email** or **Add note to the record**.",
        see: "Pick a **Template email** for an email step, or type **Note text** for a note step.",
      },
      {
        text: "Press **Create automation**.",
        see: "The toast **Automation saved** and the automation under **Your automations** with **On** or **Off**.",
      },
      {
        text: "To turn an automation on or off, use its switch.",
        see: "The toast **Automation turned on** or **Automation turned off**.",
      },
      {
        text: "To change an automation, press **Edit**, change the fields, and press **Save changes**.",
        see: "The toast **Automation saved**.",
      },
      {
        text: "To remove an automation, press **Delete**, then confirm **Delete automation**.",
        see: "The toast **Automation deleted**.",
      },
      {
        text: "Read **Run log** at the bottom of **Automations** for recent runs, newest first.",
        see: "Each run shows the automation, the trigger, the time and what each step did, with **Successful**, **Failed** or **Held**. **Failed** shows the reason. **Held** means quiet hours are on from 21:00 to 08:00 local time: the run sends at 08:00 and the log shows how late it went out. The log shows 50 runs at a time; press **Show more** to load older runs. When no automation has run yet, it says **No automation has run yet.** For **Visit coming up**, if the business has no mail sending set up, the run log says **The business has no mail sending set up.** and nothing sends.",
      },
    ],
    ifThisDoesNotWork: [
      "If you do not see **New automation**, **Edit**, or **Delete**, ask the business owner. Only the owner can change automations. The line reads **You do not have permission to change automations.**",
      "If the toast reads **Automation not saved**, read the line in the form, fix the field, and press **Create automation** again.",
      "If the name is already used in this business, the app shows **You already have an automation with that name. Choose a new name.** Choose a new name.",
      "If a step has no template email, read **Pick a template email before you save. If you have no template email, create one in Settings, Email.** and pick one.",
      "If you choose **Deal stage changed**, pick a **Stage**. When no stage is picked, the form reads **Pick a stage for this trigger.** and does not save.",
      "For **Visit coming up**, a cancelled visit, a past visit, or one that starts too soon gets no reminder. The run log shows the reason.",
      "For **Visit coming up**, if the business has no mail sending set up, the run log says **The business has no mail sending set up.** and nothing sends.",
      "If no automation matches your search, read **No automations match that search.**",
      "If no automation is on, read **No automations are on yet.**",
    ],
    whatHappensNext:
      "Read [[account/email-templates]] to write the template email an automation sends, or [[account/settings]] to change your business details.",
    related: ["account/email-templates", "account/settings", "start-here/the-words-we-use"],
    source:
      "app/(client)/automations/page.tsx; components/client/automations/AutomationsWorkspace.tsx; components/client/automations/AutomationList.tsx; components/client/automations/AutomationRunLog.tsx; lib/automations.ts; lib/automations-runner.ts; lib/automation-list.ts; lib/automation-run-log.ts; app/(client)/automations/actions.ts; supabase/migrations/20261218030000_automation_run_log.sql; supabase/migrations/20261218100000_visit_reminder_trigger.sql; owner request 17 Dec 2026; commit fa7312a; D-486",
    labels: [
      "Automations",
      "New automation",
      "Your automations",
      "No automations yet",
      "Search automations",
      "Automation or template name",
      "On or off",
      "All",
      "Has not run yet.",
      "No automations match that search.",
      "No automations are on yet.",
      "Name",
      "Trigger",
      "Timing",
      "Steps",
      "New lead or contact",
      "Quote accepted",
      "Invoice paid",
      "Booking confirmed",
      "Visit coming up",
      "Hours before the visit",
      "The business has no mail sending set up.",
      "Deal marked won",
      "Deal stage changed",
      "Stage",
      "Pick a stage for this trigger.",
      "Immediately after the trigger",
      "After a delay in minutes",
      "Add step",
      "Action",
      "Send template email",
      "Add note to the record",
      "Template email",
      "Templates",
      "Welcome a new lead",
      "Confirm a booking",
      "Thank the customer when a deal is won",
      "Use this template",
      "Save",
      "Note text",
      "Create automation",
      "On",
      "Off",
      "Automation saved",
      "Automation turned on",
      "Automation turned off",
      "Edit",
      "Save changes",
      "Delete",
      "Delete automation",
      "Automation deleted",
      "Automation not saved",
      "You do not have permission to change automations.",
      "You already have an automation with that name. Choose a new name.",
      "Pick a template email before you save. If you have no template email, create one in Settings, Email.",
      "Run log",
      "Show more",
      "Successful",
      "Failed",
      "Held",
      "No automation has run yet.",
    ],
    routes: ["/automations", "/settings", "/settings/emails"],
  },

  {
    topic: "automations",
    slug: "workflows-page",
    section: "The Workflows page",
    title: "The Workflows page",
    answer:
      "**Workflows** is the owner's page for the automations the app runs on its own. It shows one card for each workflow the app has: **Missed-call text-back**, **Instant reply**, **Follow-up**, **Booking and reminders**, **No-show follow-up**, **Stale-lead alert** and **Review request**. Each card says what the workflow does in one plain sentence, when it triggers, whether it is on or off, when it last ran and how it went, and how many items it handled on that run. Each card has its own switch, so one workflow can be off while another still runs. The app checks the switch when it starts an app send or posts a trigger. Five workflows also send later on a schedule inside n8n: **Follow-up**, **Booking and reminders**, **No-show follow-up**, **Stale-lead alert** and **Review request**. Their cards say that scheduled sends run in n8n and that this switch does not stop those sends yet. **All workflows** has the master switch for every workflow. Turning the master switch off stops all workflows and the daily job from sending, and every card then reads **Off** with its own switch disabled. **Recent runs** lists the last ten runs, newest first, with the day, the time, the workflow and the outcome in plain words such as **Sent 4**, **Nothing to send** or **Stopped: mail is not set up**. The page is for the business owner only.",
    steps: [
      {
        text: "Open **Automations** and press **Workflows**.",
        see: "The **Workflows** page with **All workflows**, one card for each workflow, and **Recent runs**. Only the business owner sees the **Workflows** button.",
      },
      {
        text: "Read the workflow cards under **Workflows**.",
        see: "Each card shows the workflow name, **On** or **Off**, its own switch, one plain sentence about what it does, **Trigger**, **Last run**, **Items handled** and the workflow name the code uses. When a workflow has not run, **Last run** reads **Has not run yet.** and **Items handled** reads 0. When **Missed-call text-back** or **Instant reply** is off, its card still says when it last ran and reads **This workflow is off. It will not send until you turn its switch on.** The other five cards always say **Scheduled sends run in n8n. This switch only stops the app from starting them; it does not stop sends that n8n runs on its own schedule.**",
      },
      {
        text: "Use the switch on one workflow card to turn that workflow on or off.",
        see: "The switch label reads **Turn Missed-call text-back on or off**, using the workflow name. The change shows at once, and the toast reads **Workflow turned on** or **Workflow turned off** after the server saves it. The line reads **It will run again when its trigger happens.** For **Missed-call text-back** and **Instant reply**, the off toast reads **It will not send until you turn it back on.** For the other five cards, the off toast reads **The app will not start it while it is off. Scheduled sends in n8n are not stopped yet.** A workflow turned off sends nothing from the app while another workflow still sends. If the save is refused, the switch rolls back and the line reads **The workflow was not changed. Reload the page and try again.**",
      },
      {
        text: "Use the switch in **All workflows** to turn all workflows on or off.",
        see: "The switch label reads **Turn all workflows on or off**. The line reads **This master switch controls every workflow. Turning it off stops all workflows and the daily job from sending.** The toast reads **Workflows turned on** or **Workflows turned off**. When the master switch is off, every card reads **Off**, its own switch is disabled, and the line reads **The master switch is off. Turn all workflows on to change this switch.** The page also reads **Workflows are off** and **Nothing sends while workflows are off. Turn them on with the switch below.**",
      },
      {
        text: "Read **Recent runs** for the last ten runs, newest first.",
        see: "Each row shows the workflow name, the day and time, the outcome in plain words, and **Items handled**. If no workflow has run, the page reads **No workflow has run yet.** The run log records one row for each run; when a run has no count, one item is shown.",
      },
      {
        text: "If a card reads **Mail is not set up**, press **Open Email settings** and ask pr-axis to add the sender address.",
        see: "The **Mail is not set up** line says **Workflows cannot send email until the sender address is added. Ask pr-axis to add it in Settings, Email.** Workflows cannot send email until the sender address is in place.",
      },
      {
        text: "If the page reads **No workflows on this plan**, press **See plans** or ask pr-axis to change your plan.",
        see: "No workflow cards are shown on a plan that does not include workflows. The page reads **No workflows on this plan** and **Ask pr-axis to change your plan to use workflows.**",
      },
    ],
    ifThisDoesNotWork: [
      "If you do not see the **Workflows** button on **Automations**, ask the business owner. Only the owner can open **Workflows** and change the switch.",
      "If the page reads **Workflows are off**, nothing sends until you turn **All workflows** on with the master switch.",
      "If a card switch is disabled and the line reads **The master switch is off. Turn all workflows on to change this switch.**, turn **All workflows** on first.",
      "If a card switch rolls back, the line reads **The workflow was not changed. Reload the page and try again.** Reload the page and try the switch again.",
      "If the page reads **Mail is not set up**, ask pr-axis to add the sender address in Settings, Email. Press **Open Email settings** to go there.",
      "If the page reads **No workflows on this plan**, ask pr-axis to change your plan or press **See plans**.",
      "If a run records no count, **Items handled** shows the number the run log has. It does not guess a batch total.",
      "If a card reads that scheduled sends run in n8n, its switch stops the app from starting that workflow. Sends that n8n already runs on its own schedule can still go out until the n8n workflow checks the switch too. Ask pr-axis to add that check.",
    ],
    whatHappensNext:
      "Read [[automations/automations-page]] to add your own automations, or [[account/email-templates]] to write the template email an automation sends.",
    related: ["automations/automations-page", "account/email-templates"],
    source:
      "app/(client)/workflows/page.tsx; app/(client)/workflows/actions.ts; components/client/workflows/WorkflowCard.tsx; components/client/workflows/WorkflowSwitch.tsx; components/client/workflows/WorkflowRecentRuns.tsx; components/client/workflows/WorkflowsSwitch.tsx; lib/workflows.ts; lib/db/workflows.ts; lib/modules.ts; lib/n8n/triggers.ts; lib/automations-runner.ts; lib/mail/send.ts; lib/mail/limits.ts; app/(client)/reviews/ask.ts; app/(client)/automations/page.tsx; supabase/migrations/20261128000000_admin_actions.sql; owner request 23 Dec 2026; commit 21f0022",
    labels: [
      "Workflows",
      "Automations",
      "All workflows",
      "Turn all workflows on or off",
      "Workflows turned on",
      "Workflows turned off",
      "Workflows are off",
      "Mail is not set up",
      "Open Email settings",
      "No workflows on this plan",
      "See plans",
      "Recent runs",
      "No workflow has run yet.",
      "Last run:",
      "Items handled:",
      "Trigger:",
      "Workflow:",
      "Has not run yet.",
      "On",
      "Off",
      "Nothing to send",
      "Stopped: mail is not set up",
      "Missed-call text-back",
      "Instant reply",
      "Follow-up",
      "Booking and reminders",
      "No-show follow-up",
      "Stale-lead alert",
      "Review request",
      "Only the business owner can change workflows.",
      "Scheduled sends run in n8n. This switch only stops the app from starting them; it does not stop sends that n8n runs on its own schedule.",
      "The app will not start it while it is off. Scheduled sends in n8n are not stopped yet.",
    ],
    routes: ["/workflows", "/automations", "/settings/emails", "/settings/plan"],
  },

  {
    topic: "account",
    slug: "settings",
    section: "Your business",
    title: "The Settings page",
    answer:
      "**Settings** holds the word your business uses for the work, the details your customers see, the addresses your alerts go to, the links you send, and the accounts you connect. Change a field and press **Save settings**. The top of the sidebar shows the business you are working in, with its logo, and the plan below the name, such as Growth plan. When a plan change is scheduled, it shows the new plan and date instead. Switching business updates the sidebar header. To switch businesses, use the business menu below the sidebar header. You can also close your own account from the **Team** tab.",
    steps: [
      {
        text: "Open **Settings**.",
        see: "The tabs **Business**, **Team**, **Money**, **Email**, **Bookings**, and **Connections** at the top. **Business** holds **What do you call the work?**, **Business details**, **Notifications**, **Links**, and **Open Your fields**. **Team** holds **Open Users**, **Invite member** and **Close my account**. **Money** holds **What your plan includes**, **Plan**, **How to pay**, and **Module store**. **Email** holds **Email templates**, **Send a test message**, and **Where people leave a review**. **Connections** holds **Connected accounts**.",
      },
      {
        text: "To switch to another business, open the business menu below the sidebar header and choose the business. Each open place reads **Available Slot** with **Add a business** as its second line.",
        see: "The overlay **Switching to [business name]...** then the page shows the new business's data. The sidebar header shows the new business name and logo, with its plan below the name.",
      },
      {
        text: "Choose **Visit**, **Session**, **Call**, **Project** or **Booking** under **What do you call the work?**",
        see: "**This word is used across the app, and on your booking page.** The menu, calendar and visits list use your word.",
      },
      {
        text: "Change **Business name**, **Currency**, **Time zone**, **Location**, **Logo**, **Contact name**, **Contact email**, **Contact phone** or **Brand color**.",
        see: "The fields on the **Business details** card. **Currency** sets the money used on invoices and totals. **Time zone** sets the clock for business hours, due dates and bookings. **Location** and **Logo** show on your booking page. **Logo** also shows in messages.",
      },
      {
        text: "Set **Alert email** and **Alert phone** on the **Notifications** card.",
        see: "Where the alert about a failed send or a broken connection goes. Forwarded mail goes only to your Alert email. To forward to a new address, add it as your Alert email first. A forwarded message is marked as an automatic forward, so an automatic reply does not start a loop.",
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
        text: "To write an email with your logo and words, choose the **Email** tab and press **Open Email templates**. Read [[account/email-templates]].",
        see: "The **Email templates** page with **Your templates**, **Start from a sample**, and the editor.",
      },
      {
        text: "To try the email your customer gets, choose the **Email** tab and press **Send a test message**. Read [[setup/send-a-test-message]].",
        see: "The **Send a test message** screen.",
      },
      {
        text: "To add a fact of your own on every person, choose the **Business** tab and press **Open Your fields**. Read [[account/fields]].",
        see: "The **Your fields** page.",
      },
      {
        text: "To see your plan and pay, choose the **Money** tab and press **Plan and payment**. Read [[account/plan-and-payment]].",
        see: "The **Plan and payment** page with **Current plan**, **Plans**, and **Extra business slot**.",
      },
      {
        text: "To show customers how to pay, choose the **Money** tab, type the words in **How to pay**, and press **Save how to pay**.",
        see: "The box holds up to 600 characters and keeps new lines. The line reads **Shown on the invoice link and on the invoice page. Leave it empty to hide it.** and **Up to 600 characters. New lines are kept.** While it saves, the toast reads **Saving how to pay...**. After the server confirms, the toast reads **How to pay saved**. The words show under **How to pay** on the invoice link and on the invoice page. Leave the box empty to hide the section. Only the business owner can change how to pay.",
      },
      {
        text: "To close your account, choose the **Team** tab and press **Close my account**.",
        see: "The confirm reads **You lose access to all your businesses at once. Your data stays. pr-axis support can restore your account within 30 days.** Press **Close my account** to confirm. The toast reads **Closing your account...** until the server confirms. Then your account closes and the sign-in page opens. If you are the only Owner of a business, the page reads **You are the only owner of** the business name, then **Make another owner first.**",
      },
    ],
    ifThisDoesNotWork: [
      "If **Connections** shows that a connection did not complete, read **That connection did not complete. Try again.** and press the provider again.",
      "If a save fails, read the line beside the field. A failed save leaves the old value in place.",
      "If your role cannot change settings, the fields are read only. Ask the business owner. **Only the business owner can change these settings.**",
      "If you are the last Owner of a business, you cannot close your account. Make another owner first.",
    ],
    whatHappensNext:
      "Read [[account/team]] to invite people, set roles and leave a business, [[account/email-templates]] to write an email with your logo and words, [[setup/send-a-test-message]] to check the words a customer sees, [[account/fields]] to add your own facts on a person, [[account/plan-and-payment]] to see your plan and pay, or [[inbox-messages/held-mail]] to read held mail that goes to your Alert email.",
    related: ["account/team", "account/email-templates", "account/fields", "account/plan-and-payment", "account/plans-and-limits", "setup/send-a-test-message"],
    source:
      "app/(client)/settings/page.tsx; app/(client)/settings/actions.ts; app/(client)/settings/emails/; app/(client)/settings/account/actions.ts; components/client/HowToPayCard.tsx; components/client/EmailTemplatesWorkspace.tsx; components/client/TenantSettingsForm.tsx; components/client/CloseAccountCard.tsx; components/shared/ConnectionsSection.tsx; components/shared/WorkspaceShell.tsx; components/client/ClientAppFrame.tsx; lib/db/customer-invoice-payment-instructions.ts; lib/account-close.ts; lib/invoice-words.ts; lib/email-templates.ts; lib/mail/email-template-facts.ts; lib/mail/email-template-render.ts; lib/mail/email-template-test.ts; lib/visit-words.ts; lib/mail/forward-delivery.ts; lib/mail/outbound.ts; lib/toast.ts; supabase/migrations/20261219000100_account_close_and_team_rules.sql; D-487; D-485; D-513; D-516",
    labels: [
      "Settings",
      "Business",
      "Team",
      "Money",
      "Email",
      "Bookings",
      "Connections",
      "Open Users",
      "Invite member",
      "Open Your fields",
      "Open Email templates",
      "Plan and payment",
      "Email templates",
      "Connected accounts",
      "What do you call the work?",
      "Visit",
      "Session",
      "Call",
      "Project",
      "Booking",
      "This word is used across the app, and on your booking page.",
      "Where people leave a review",
      "Business details",
      "Business name",
      "Currency",
      "Used for invoices and money totals.",
      "Time zone",
      "Location",
      "Logo",
      "Available Slot",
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
      "Only the business owner can change these settings.",
      "What your plan includes",
      "How to pay",
      "Module store",
      "Save how to pay",
      "Shown on the invoice link and on the invoice page. Leave it empty to hide it.",
      "Up to 600 characters. New lines are kept.",
      "Saving how to pay...",
      "How to pay saved",
      "Only the business owner can change how to pay.",
      "Close my account",
      "Closing your account...",
      "You lose access to all your businesses at once. Your data stays. pr-axis support can restore your account within 30 days.",
      "Connections",
      "Test message",
      "Send a test message",
      "That connection did not complete. Try again.",
    ],
    routes: ["/settings", "/settings/emails", "/settings/test-message", "/settings/fields", "/settings/plan", "/held-mail", "/login"],
  },
  {
    topic: "account",
    slug: "settings-data",
    section: "Your business",
    title: "Download your data",
    answer:
      "The business owner can download a copy of the business as one JSON file from the **Data** card in **Settings**. The file holds the records and settings for the business you are signed in to, and it never holds a password, key, or token.",
    steps: [
      {
        text: "Open **Settings** and choose **Team**.",
        see: "The **Data** card with **Download my data**. A Staff person sees **Only the business owner can download the data.** instead of the button.",
      },
      {
        text: "Press **Download my data**.",
        see: "The button shows a spinner and the toast **Building your file...** while the server builds the file. The file is not offered until the server answers.",
      },
      {
        text: "Wait for the browser to save the file.",
        see: "The file is named pr-axis-<business-slug>-<YYYY-MM-DD>.json and the toast reads **Data exported** with the file name. If the server could not make the file, no file is saved and the card shows **The file could not be made. Try again.**",
      },
      {
        text: "Open the file in a text editor.",
        see: "One object that starts with **exported_at** and **business**, then one array for each kind: **team**, **contacts**, **companies**, **deals**, **leads**, **quotes**, **invoices**, **payments**, **visits**, **tasks**, **projects**, **services**, **templates**, **custom_field_defs**, **custom_field_values**, **automations**, **modules_bought**, and **files**. Quotes and invoices carry their lines, and money carries its stored cents and currency. **leads** holds the people still in the lead pipeline, and **contacts** holds every person. Dates are ISO strings. No password, key, token, or file download link is in the file.",
      },
    ],
    ifThisDoesNotWork: [
      "If the card shows **The file could not be made. Try again.**, no file was saved. Press **Download my data** again.",
      "If you are Staff, ask the business owner to download the data. Only the business owner can download the data.",
      "If the file is missing a kind of record, check that the record was saved on its page in this business. The file covers only the business you are signed in to.",
    ],
    whatHappensNext:
      "Keep the file somewhere safe. Read [[account/settings]] to change your business details, or [[account/team]] to manage who can sign in.",
    related: ["account/settings", "account/team"],
    source:
      "app/(client)/settings/page.tsx; app/(client)/settings/data/export/route.ts; components/client/settings/DataExportCard.tsx; lib/data-export.ts; lib/db/tenant-data-export.ts; lib/toast.ts",
    labels: [
      "Settings",
      "Team",
      "Data",
      "Download my data",
      "Only the business owner can download the data.",
      "Building your file...",
      "Data exported",
      "The file could not be made. Try again.",
    ],
    routes: ["/settings"],
  },
  {
    topic: "account",
    slug: "team",
    section: "Your business",
    title: "Invite people and set roles",
    answer:
      "Use **Team** to see your plan seats, invite people, read what each role can see and do, manage the people and pending invites, remove a person, or leave the business when another Owner stays. The **Team seats** card shows **Seats included** and **Seats in use**, and the cost of one more seat. **Pending invites** lists every invite that is not accepted yet with its email, role, sent date and expiry. Only the business owner can invite, resend or cancel an invite, or change the team. The app sends a notice to the person affected and to the Owners when a role changes, a person is removed or someone leaves.",
    steps: [
      {
        text: "Open **Settings** and choose the **Team** tab.",
        see: "**Open Users** for the Owner, with **Invite member**. A Staff person sees **Open Users** and **Only the business owner can manage the team.**",
      },
      {
        text: "Press **Open Users**.",
        see: "The **Users** page with the **Team seats** card, the people and the headings **Name**, **Email**, **Role** and **Workload**, the **Pending invites** card, and **What each role can see and do**. The Owner also sees **Invite a person**. **Invite member** on the **Team** tab opens the invite window directly.",
      },
      {
        text: "Read the **Team seats** card.",
        see: "**Seats included** shows the number of **staff seats** on your plan, such as **3 staff seats** on Growth. **Seats in use** shows each person who can sign in plus each open invite. One more team seat shows its price, such as **One more team seat: $15 a month and $25 once.** On Starter the card says **Starter includes 1 staff seat for the owner only. Team seats for staff are not included.**",
      },
      {
        text: "At the seat limit, the card names the plan that fixes it and **Invite a person** is off.",
        see: "**You have used all 3 staff seats on Growth; upgrade to Agency for 10 staff seats.** Remove a person or wait for an invite to expire, or move to the next plan.",
      },
      {
        text: "Read the line above the list.",
        see: "The Owner sees the busiest person by open tasks, for example **Most open tasks: Ana, 12**. When the business has one member, the line reads **Only you are on this team.** Before any staff joins, the page also reads **No staff yet. Invite someone to give them access.** A Staff person sees no busiest line.",
      },
      {
        text: "Read the **Workload** column on each row.",
        see: "Each person shows **Open tasks**, **Open deals** and **Overdue tasks** in muted text. The Owner sees every row. A Staff person sees only their own row and no other member's counts. A person with nothing shows **0** for each number.",
      },
      {
        text: "Press an **Open deals** number to open **Pipeline** with that person's open deals when the business has one pipeline.",
        see: "**Open deals** opens the board with the Owner filter set to that person when the business has one pipeline. When the business has more than one pipeline, or for **Open tasks** and **Overdue tasks**, the numbers are plain text because no list shows exactly those rows.",
      },
      {
        text: "As the Owner, press **Invite a person**.",
        see: "The **Invite a person** window asks for **Email**. It says **One email with one link and a six-digit code. It works for 7 days.**",
      },
      {
        text: "Type the email address in **Email** and press **Invite**.",
        see: "The app sends one email to that address. The person joins as **Staff**. The **Pending invites** list shows the email, **Staff**, **Sent** date and **Expires** date. When there are none, the card reads **No pending invites.**",
      },
      {
        text: "To resend a pending invite, press **Resend** beside it.",
        see: "**Sent** and **Expires** change at once. The toast reads **Resending the invite to <email>...** until the server confirms, then **Invite sent again to <email>. It works for 7 days.** If the send fails, the row returns to its earlier dates and a plain line says **The invite was not sent. Try again.**",
      },
      {
        text: "To cancel a pending invite, press **Cancel invite** beside it.",
        see: "The row disappears at once. The toast reads **Cancelling the invite to <email>...** until the server confirms, then **The invite to <email> was cancelled.** The link stops working at once. If the cancel fails, the row returns and a plain line says **The invite was not cancelled. Try again.**",
      },
      {
        text: "An invite that passes its expiry date stays in **Pending invites** and reads **Expired** with its date. Press **Resend** to give it a new seven-day window, or **Cancel invite** to remove it.",
      },
      {
        text: "Read **What each role can see and do** for the two roles.",
        see: "An **Owner** sees every person, workload and money totals, can add and edit contacts, send messages, change settings and export data, and can manage the team. **Staff** sees only their own row and workload, can add and edit contacts and send messages, cannot change settings or export data, and sees **The amount is hidden for staff roles until the owner decides.**",
      },
      {
        text: "To add another Owner, press **Make Owner** beside a Staff person and confirm.",
        see: "**Make Owner** adds that person as an Owner too. The current Owner stays an Owner. You can have more than one Owner. The toast reads **Making <name> an Owner...** until the server confirms, then **<name> is now an Owner.**",
      },
      {
        text: "To remove a Staff person, press **Remove from this business**, type their name, type an optional **Reason (optional)**, and press **Remove**.",
        see: "The toast reads **Removing <name>...** until the server confirms, then **<name> was removed from <business>. Their work stays.** The app sends a notice to the person removed and to the Owners. The reason, when given, shows in the notice and in the activity log. The person loses access the next time they open a page. Their work stays.",
      },
      {
        text: "The last Owner cannot be removed or leave.",
        see: "The page reads **You are the only owner of** the business name, then **Make another owner first.**",
      },
      {
        text: "To leave the business, press **Leave this business** and confirm.",
        see: "**Leave <business>? You lose access at once. Your work stays.** The toast reads **Leaving <business>...** until the server confirms, then **You left <business>. Your work stays.** The app signs you out of that business and sends a notice to you and the other Owners. You can leave only when another Owner stays.",
      },
      {
        text: "Read your team notices in **Notifications**.",
        see: "Choose the **Notifications** tab and **Team** under **Source**. A notice names the business and the change. Press **Open** to go to the team page. If you were removed or left, **Open** goes to **Choose a business**.",
      },
    ],
    ifThisDoesNotWork: [
      "If the seat card reads **Your team seats could not be read. Reload the page. If it still fails, contact pr-axis.**, reload the page. The invite press stays off until the plan can be read.",
      "If **Invite a person** is off because the seat limit is reached, remove a person or cancel or wait for an invite to expire, or move to the next plan.",
      "If an invite reads **Expired**, press **Resend** to send a new code and a new seven-day window.",
      "If you cannot change a role, call pr-axis support by phone.",
      "If the page reads **Only the business owner can manage the team.**, ask the business owner to make the change.",
      "If an invite says **This person is already in your team.**, someone in this business already uses that email.",
      "If you are the last Owner, make another Owner first. Then you can leave or close your account.",
    ],
    whatHappensNext:
      "Read [[account/activity-log]] to see who changed the team and when, [[inbox-messages/the-notifications-page]] to read your notices, or [[account/support]] to ask for help.",
    related: ["account/settings", "account/activity-log", "inbox-messages/the-notifications-page", "account/support"],
    source:
      "app/(client)/settings/page.tsx; app/(client)/settings/users/page.tsx; app/(client)/settings/users/actions.ts; app/(client)/settings/account/actions.ts; components/client/team/TeamPeople.tsx; components/client/team/TeamSeatsCard.tsx; components/client/team/TeamRolesCard.tsx; components/client/CloseAccountCard.tsx; lib/team-seats.ts; lib/auth/roles.ts; lib/db/team.ts; lib/db/team-invite.ts; lib/db/tenant-invites.ts; lib/notifications.ts; lib/db/notification-feed.ts; lib/account-close.ts; supabase/migrations/20261214000800_team_users.sql; supabase/migrations/20261214000900_team_invite_join.sql; supabase/migrations/20261219000100_account_close_and_team_rules.sql; supabase/migrations/20261226000000_team_invite_resend_cancel.sql; D-513; D-516; D-553; owner request 19 Dec 2026; owner request 25 Dec 2026",
    labels: [
      "Team",
      "Open Users",
      "Invite member",
      "Users",
      "Invite a person",
      "Name",
      "Email",
      "Role",
      "Workload",
      "Open tasks",
      "Open deals",
      "Overdue tasks",
      "Most open tasks",
      "Only you are on this team.",
      "Pipeline",
      "Invite",
      "One email with one link and a six-digit code. It works for 7 days.",
      "Staff",
      "Pending invites",
      "No pending invites.",
      "Sent",
      "Expires",
      "Expired",
      "Resend",
      "Cancel invite",
      "Team seats",
      "Seats included",
      "Seats in use",
      "No staff yet. Invite someone to give them access.",
      "What each role can see and do",
      "The amount is hidden for staff roles until the owner decides.",
      "Owner",
      "Make Owner",
      "Remove from this business",
      "Remove",
      "Only the business owner can manage the team.",
      "This person is already in your team.",
      "Reason (optional)",
      "Leave this business",
      "Notifications",
      "Source",
      "Choose a business",
    ],
    routes: ["/settings", "/settings/users", "/activity", "/notifications", "/choose-business", "/support", "/pipeline"],
  },

  {
    topic: "account",
    slug: "activity-log",
    section: "Your business",
    title: "Activity log",
    answer:
      "Activity shows what happened in this business, who did it, and when. It includes contacts, companies, deals, quotes, invoices, payments, expenses, the team, and plan or module changes. The page opens to the newest rows first and keeps 180 days. A background job shows as Automatic, and an action through a public link shows as Client link. An automation or workflow that sends mail, adds a note, or changes a record writes a row here, and the sentence names the rule. No card details, passwords, or full record contents are stored.",
    steps: [
      {
        text: "Open **Activity** from the sidebar menu. Only the business owner can open Activity.",
        see: "The **Activity** page with three summary tiles and the list of records, newest first.",
      },
      {
        text: "Read the three tiles at the top: **Records today**, **Records this week**, and **Last thing that happened**.",
        see: "The count for today, the count for this week from Monday, and the newest record with its time.",
      },
      {
        text: "Pick a type with **All**, **Money**, **Contacts**, **Projects**, or **Team**. Pick a name in **Person** to see one person's records, or choose **Any person** to see everyone.",
        see: "The list and the count update at once, and the address bar keeps the filter so a refresh keeps it. Use **Clear filters** to see all records again.",
      },
      {
        text: "Read each row. It says what happened, who did it, and when. Press a row with a link to open the contact, lead, company, deal, task, quote, or invoice it is about.",
        see: "Rows for a plan change, a bought module, or a team member joining have no link on purpose, so pressing them does nothing. Read the sentence only.",
      },
      {
        text: "Use **Previous** and **Next** at the bottom to move through older records, 50 at a time.",
        see: "A background job shows as **Automatic**, and an action through a public link shows as **Client link**. A row an automation wrote ends with the name of the rule that did it. A run that found nothing to do writes no row.",
      },
    ],
    ifThisDoesNotWork: [
      "If **Activity** is missing from the sidebar menu, ask the business owner. Only the owner can open Activity.",
      "If the page reads **No activity yet.** and **It shows up here as you and your team work.**, no recorded change has happened in this business yet.",
      "If a row has no link, it has no record page to open. Read the sentence to see what happened.",
    ],
    whatHappensNext:
      "Read [[account/settings]] to change your business details, or [[start-here/the-dashboard]] to see today's work.",
    related: ["account/settings", "start-here/the-dashboard"],
    source:
      "app/(client)/activity/page.tsx; components/client/activity/ActivityFilters.tsx; lib/activity-list.ts; lib/activity.ts; lib/db/activity.ts; lib/automations-runner.ts; app/api/n8n/log/route.ts; supabase/migrations/20261225230000_activity_source.sql; supabase/migrations/20261225180000_activity_page.sql; supabase/migrations/20261218080000_activity_log.sql; owner request 25 Dec 2026",
    labels: [
      "Activity",
      "All",
      "Money",
      "Contacts",
      "Projects",
      "Team",
      "Person",
      "Any person",
      "Clear filters",
      "Records today",
      "Records this week",
      "Last thing that happened",
      "No activity yet.",
      "It shows up here as you and your team work.",
      "Previous",
      "Next",
      "Automatic",
      "Client link",
    ],
    routes: [
      "/activity",
      "/contacts/[id]",
      "/leads/[id]",
      "/companies/[id]",
      "/pipeline/[id]",
      "/tasks/[id]",
      "/quotes/[id]",
      "/invoices/[id]",
    ],
  },

  {
    topic: "account",
    slug: "email-templates",
    section: "Your business",
    title: "Write an email template",
    answer:
      "**Email templates** has three parts: **Sender**, **Templates** and **Recap**, and [[account/weekly-recap]] covers the Monday email in full. **Sender** sets the sender name, the reply-to address and the signature. **Templates** holds **Your templates**, **Start from a sample**, **Starter designs**, **Design** and the builder. **Design** sets the colours, font and width for the whole email. Drag blocks into the email, click a block to edit its words in **Edit block**, and check the live **Preview** at phone or desktop width. **Recap** turns the Monday recap email on or off. A test email goes only to you.",
    steps: [
      {
        text: "Open **Settings**, choose the **Email** tab, and press **Open Email templates**.",
        see: "The **Email templates** page with three tabs in order: **Sender**, **Templates** and **Recap**. **Templates** opens first. Each tab has a short heading and one line of help.",
      },
      {
        text: "Open the **Sender** tab, read **How your emails look** and type the **Sender name**, the **Reply-to address** and the **Signature**.",
        see: "The **Sender** tab holds the card **How your emails look**. The sender name is the name a client sees in the mail app. Leave it empty to use the business name. The reply-to address takes answers from clients; leave it empty for no reply-to. The signature is plain lines added at the foot of each client email.",
      },
      {
        text: "Check the **From line** and **Signature at the foot** in the same card.",
        see: "The From line in the shape a mail app shows, such as **Maria Santos <hello@northline.studio>**, and the signature lines as they will sit at the foot of an email. When the sender name is empty, the From line uses the business name.",
      },
      {
        text: "Press **Save email settings**. The loading toast reads **Saving the email settings...** until the server confirms, then **Email settings saved**.",
        see: "The saved values on the page after the server confirms. The quotes, invoices, reminders and follow-up emails to clients use them, and so does a test email. A reply-to that is not a full address is refused with **That does not look like an email address.** and nothing is saved. When saving fails, a plain line reads **The email settings were not saved.** Staff who are not the owner read **Only the owner can change email settings.**",
      },
      {
        text: "Read **Your templates**. The count line shows how many templates you have and how many match after a search or filter.",
        see: "**Search templates** searches by **Template name or subject**. **Template kind** shows one kind when more than one kind exists. Each row shows the name, subject, kind and when it was last edited. Press a row to open it in the editor.",
      },
      {
        text: "Choose **Kind**: **General message**, **New leads notice**, **Payment receipt** or **Invoice email**.",
        see: "The kind tells you what the template is for. An invoice email is a starting point for your own invoice wording. The app sends its own invoice email from the invoice page with the invoice link and, on Growth and up, the PDF.",
      },
      {
        text: "Under **Start from a sample**, press **Use this template** on one of the ready-made templates: **An invoice email**, **A new lead notice**, **A quote or follow-up** or **A payment receipt**.",
        see: "The sample fills **Template name**, **Subject** and **Blocks**. Your **Design** settings stay as they are. If a saved template is open, you confirm first. Your saved template stays as it is until you press **Save template**. Press **New template** first to start a new template from a sample without replacing the one you have open.",
      },
      {
        text: "Above **Blocks**, read **Starter designs** and press **Use design** on **Simple invoice**, **Friendly reminder**, **Quote follow up** or **Plain receipt** to fill the email with blocks.",
        see: "Four cards, each with a small preview of its blocks, the design name and one line saying when to use it. **Simple invoice** and **Friendly reminder** use {{customer.name}}, {{invoice.number}}, {{invoice.amount}} and {{invoice.link}}. **Quote follow up** uses {{customer.name}}, {{quote.number}}, {{quote.amount}} and {{quote.link}}. **Plain receipt** uses {{customer.name}}, {{payment.amount}} and {{payment.date}}. Each button points at its link merge field. A design replaces the blocks in the editor and leaves **Template name**, **Kind** and **Subject** as they are. When blocks are already in the email, **Replace the blocks?** asks first; press **Replace blocks** to continue. Your saved template stays as it is until you press **Save template**.",
      },
      {
        text: "Type **Template name** and **Subject**.",
        see: "**Subject** has a short hint and a character count. Keep it short, about 60 characters or fewer; the count turns into a warning with **Long subject. Shorten it if you can.** when it is too long. The **Logo** block uses the logo saved on your business profile, or the business name when no logo is saved.",
      },
      {
        text: "Under **Design**, set **Page background**, **Content background**, **Text colour** and **Button colour**.",
        see: "Each setting has a hex field, a color picker and ready colours from the app's themes. Type a hex color such as #60a5fa or press a ready colour. The preview updates at once with the new colours. When **Text colour** and **Content background** are too close, a plain line reads **The text may be hard to read on the content background.** The line does not stop **Save template**.",
      },
      {
        text: "Choose **Font** and **Width** in **Design**.",
        see: "**Font** offers **App sans**, **Serif**, **Mono** and **Rounded sans**. **Width** offers **Narrow (600)** and **Wide (640)**. **Narrow (600)** is the default, so a template you do not change sends the same email as before. Press **Reset to default** to restore the default colours, **App sans**, **Narrow (600)** and your business button colour. The preview and the sent email use the same design. The plain-text part of the email stays words only, with no colours or styling.",
      },
      {
        text: "Drag a block from **Blocks** into the email body, or press a block to add it at the end. The blocks are **Heading**, **Text**, **Button**, **Logo**, **Image**, **Spacer**, **Divider** and **Footer**.",
        see: "A drop line shows where the block will land. Each block is one small row with its icon and name. Press **New template** first to start from an empty template without replacing the one you have open.",
      },
      {
        text: "Drag a block by its handle to reorder it, or use the arrow buttons to move it up or down. Press the trash button to remove a block.",
        see: "The drop line shows the new place before you let go. The arrow buttons and the trash button stay for keyboard and touch users, with 44 px targets. Each body card shows the block name and a short line of its words.",
      },
      {
        text: "Click a block in the email body or in **Preview** to open **Edit block** on the right.",
        see: "**Heading text**, **Text**, **Button label**, **Button link**, **Footer** and **Alternative text** edit the selected block. **Button label** and **Button link** set the button words and where it goes; the link can be a full link or a merge field such as {{business.booking_link}}. **Image** also has **Choose image**, **Width** and **Image link**. **Spacer** has only **Size**. Logo and Divider have no words.",
      },
      {
        text: "Drag **Image** from **Blocks** into the email body, click it, then press **Choose image** in **Edit block**.",
        see: "Choose a PNG, JPEG or WebP image up to 2 MB. The picture shows in the email body card and in **Preview**. Type one line in **Alternative text** and choose **Full width** or **Half width** under **Width**. Add an **Image link** if a press should open a page; leave it empty for no link. If the image file is missing or deleted, a plain placeholder shows in the editor and the sent email stays safe with the alt text.",
      },
      {
        text: "Drag **Spacer** from **Blocks** into the email body, click it, and choose **Small**, **Medium** or **Large** under **Size**.",
        see: "A spacer adds empty space between blocks and has no words. Drag it, move it with the arrow buttons or press the trash button to remove it like any other block.",
      },
      {
        text: "Put the cursor in **Subject** or a field in **Edit block** and press **Insert** beside a merge field under **Merge fields**.",
        see: "The plain list shows every field that fills in a send: **Customer name**, **Customer email**, **Business name**, **Business phone**, **Business email**, **Booking link**, **Payment amount**, **Payment plan**, **Payment date**, **Invoice number**, **Invoice amount**, **Invoice link**, **Quote number**, **Quote amount** and **Quote link**, each with its tag. Press **Insert** to place the tag at the cursor. The preview fills the tags with sample details and your saved business facts. A tag that is not in the list stays visible and the preview flags it.",
      },
      {
        text: "Check the live **Preview** beside the builder at **Phone** or **Desktop** width. It updates as you type and as you drag a block.",
        see: "The heading **Preview**, the line **Subject and body update as you edit. Click a block in the preview to edit it.**, and the sample line **Sample details are used: Maria Santos, Northline Studio.** above the body. The preview shows the subject and body. Click a block in the preview to open it in **Edit block**. When a merge field has no value, a plain line starts with **No value for** and says the field shows blank. When the body has no words, it reads **This template is empty.** The preview stays on screen while you edit on a desktop. The loading toast reads **Saving the email template...** until the server confirms, then **Template saved**.",
      },
      {
        text: "Press **Duplicate template** to make a copy of the saved template.",
        see: "The loading toast **Copying the template...** until the server confirms, then **Template copied** and the copy opens in the editor. The copy is named **Copy of** the saved template name. If copying fails, a plain line says why and no copy is made. When a copy with that name already exists, read **You already have a template with this name.**",
      },
      {
        text: "Press **Send test email** to check the email in your own inbox.",
        see: "A test email goes only to you, not to a customer. It goes to the address on your account from the saved sender name, which is your business name when the sender name is empty, and it carries the saved signature. The toast reads **Sending the test email...**, then **Test email sent** after the server confirms or **Test not sent** with the reason.",
      },
      {
        text: "Open the **Recap** tab and turn **Weekly recap email** on or off. It is on when your business starts.",
        see: "The line **One short email each Monday morning with your week.** and the switch. The switch moves at once, the toast reads **Saving the recap setting...**, then **Recap setting saved** after the server confirms. If the save fails, the switch goes back and the toast reads **Not saved**. Only the owner can change it; staff read **Ask the business owner to change this setting.**",
      },
      {
        text: "Read the recap email each Monday morning. It goes to the address on your account.",
        see: "One short email with the range in words, such as **8 to 14 December**, then **New leads**, **Quotes sent**, **Quotes accepted** with their value, **Quotes waiting on a reply**, **Money received**, **Still owed now**, **Late invoices** with their amount, and **Tasks due in the next 7 days**. A link at the foot opens **Reports**, **Quotes**, **Tasks** or **Leads**. The email uses the same sender, reply-to and signature as your other emails.",
      },
      {
        text: "Read [[account/weekly-recap]] for when the email arrives and how a refused send is left for the next Monday.",
        see: "The article **Get the weekly recap email** with numbered steps to turn the recap on and off.",
      },
    ],
    ifThisDoesNotWork: [
      "If **Save template** or **Send test email** is disabled, read **Only the business owner can change email templates. You can read and preview them.**",
      "If an image file is missing or deleted, the editor shows **Image missing** and **The image file is missing or deleted. Press Choose image to add it again.** The sent email falls back to the alt text.",
      "If the name is taken, read **You already have a template with this name.** and choose another name.",
      "If the preview fails, read **The email preview could not be built. Check the template and try again.**",
      "If a tag is not in the list, it stays as typed and the preview flags it. Check the spelling or press **Insert** beside a merge field under **Merge fields**.",
      "If the body has no blocks, read **No blocks yet. Drag a block here to start.** and drag a block from **Blocks** into the email body.",
      "If the preview reads **This template is empty.**, add words to a Heading, Text, Button or Footer block, then press **Save template**.",
      "If a merge field has no value, the preview shows a line that starts with **No value for** and names the field.",
      "If **Duplicate template** fails, read the plain line in the editor. No copy is made. If the name is taken, read **You already have a template with this name.**",
      "If the test does not send because sending is paused, read **Sending is paused for this business. Nothing was sent. Turn it back on, then try again.**",
      "If the test says it is not set up, read **Test email is not set up yet. Ask pr-axis to add the sender address.**",
      "If the sending domain is not verified yet, the page shows one plain line: **Email sends from PR-AXIS with the business name until your domain** (the part after the @ of your business address) **is verified.** Sending still works.",
      "If **Delete template** asks **Delete this template?**, the loading toast **Deleting the email template...** shows until the server confirms, then **Template deleted**. The template is removed from this business only. Emails already sent are not changed.",
      "If there are no templates yet, read **No templates yet. Start from a sample or press New template.**",
      "If a search finds nothing, read **No templates match that search.**",
      "If a kind has no templates, read **No templates of this kind yet.**",
    ],
    whatHappensNext:
      "Saved templates belong to this business only. Read [[setup/send-a-test-message]] to check a customer message, or [[account/settings]] to change the saved logo, brand color and business details.",
    related: ["account/settings", "setup/send-a-test-message"],
    source:
      "app/(client)/settings/emails/page.tsx; app/(client)/settings/emails/actions.ts; components/client/EmailIdentityCard.tsx; components/client/EmailTemplatesWorkspace.tsx; components/client/email-templates/DesignPanel.tsx; components/client/email-templates/EmailSettingsSections.tsx; lib/email-identity.ts; lib/email-builder.ts; lib/email-images.ts; lib/mail/identity.ts; lib/mail/send.ts; supabase/migrations/20261221010000_email_identity.sql; components/client/email-templates/TemplateList.tsx; components/client/email-templates/TemplatePreview.tsx; lib/email-templates.ts; lib/email-starter-designs.ts; components/client/email-templates/StarterDesigns.tsx; lib/email-template-list.ts; lib/db/email-templates.ts; lib/mail/email-template-facts.ts; lib/mail/email-template-render.ts; lib/mail/email-template-test.ts; lib/mail/domain-check.ts; lib/mail/domain.ts; lib/mail/outbound.ts; lib/mail/providers/resend.ts; supabase/migrations/20261215012000_email_templates.sql; supabase/migrations/20261218020000_email_template_invoice_kind.sql; supabase/migrations/20261223150000_email_images_bucket.sql; supabase/migrations/20261223180000_email_design.sql",
    labels: [
      "Settings",
      "Email",
      "Open Email templates",
      "Email templates",
      "How your emails look",
      "Sender name",
      "Reply-to address",
      "Signature",
      "Save email settings",
      "From line",
      "Signature at the foot",
      "That does not look like an email address.",
      "The email settings were not saved.",
      "Only the owner can change email settings.",
      "Your templates",
      "Start from a sample",
      "New template",
      "Search templates",
      "Template name or subject",
      "Template kind",
      "All kinds",
      "No templates yet. Start from a sample or press New template.",
      "No templates match that search.",
      "No templates of this kind yet.",
      "Use this template",
      "Starter designs",
      "Use design",
      "Simple invoice",
      "Friendly reminder",
      "Quote follow up",
      "Plain receipt",
      "Replace the blocks?",
      "Replace blocks",
      "Template name",
      "Kind",
      "Subject",
      "Design",
      "Page background",
      "Content background",
      "Text colour",
      "Button colour",
      "Reset to default",
      "The text may be hard to read on the content background.",
      "App sans",
      "Serif",
      "Mono",
      "Rounded sans",
      "Narrow (600)",
      "Wide (640)",
      "Font",
      "Sender",
      "Templates",
      "Recap",
      "Edit block",
      "Heading text",
      "Blocks",
      "Heading",
      "Text",
      "Button",
      "Logo",
      "Image",
      "Spacer",
      "Divider",
      "Footer",
      "Button label",
      "Button link",
      "Choose image",
      "Alternative text",
      "Width",
      "Full width",
      "Half width",
      "Image link",
      "Size",
      "Small",
      "Medium",
      "Large",
      "Image missing",
      "The image file is missing or deleted. Press Choose image to add it again.",
      "Tags",
      "Insert",
      "Preview",
      "Preview width",
      "Phone",
      "Desktop",
      "Merge fields",
      "Customer name",
      "Customer email",
      "Business name",
      "Business phone",
      "Business email",
      "Booking link",
      "Payment amount",
      "Payment plan",
      "Payment date",
      "Saving the email template...",
      "Deleting the email template...",
      "Template deleted",
      "Long subject. Shorten it if you can.",
      "Subject and body update as you edit. Click a block in the preview to edit it.",
      "Sample details are used: Maria Santos, Northline Studio.",
      "No value for",
      "No template selected.",
      "This template is empty.",
      "Duplicate template",
      "Copying the template...",
      "Template copied",
      "Copy of",
      "That email template is not available.",
      "The email template was not copied. Try again.",
      "Save template",
      "Send test email",
      "Delete template",
      "Template saved",
      "Sending the test email...",
      "Test email sent",
      "Test not sent",
      "A test email goes only to you, not to a customer.",
      "Only the business owner can change email templates. You can read and preview them.",
      "You already have a template with this name.",
      "The email preview could not be built. Check the template and try again.",
      "Sending is paused for this business. Nothing was sent. Turn it back on, then try again.",
      "Test email is not set up yet. Ask pr-axis to add the sender address.",
      "Delete this template?",
      "General message",
      "New leads notice",
      "Payment receipt",
      "Invoice email",
      "An invoice email",
      "A new lead notice",
      "A quote or follow-up",
      "A payment receipt",
      "We found 12 new places near you with no website.",
      "{{customer.name}}",
      "{{customer.email}}",
      "{{business.name}}",
      "{{business.phone}}",
      "{{business.email}}",
      "{{business.booking_link}}",
      "{{payment.amount}}",
      "{{payment.plan}}",
      "{{payment.date}}",
      "Invoice number",
      "Invoice amount",
      "Invoice link",
      "Quote number",
      "Quote amount",
      "Quote link",
      "{{invoice.number}}",
      "{{invoice.amount}}",
      "{{invoice.link}}",
      "{{quote.number}}",
      "{{quote.amount}}",
      "{{quote.link}}",
      "Email sends from PR-AXIS with the business name until your domain",
    ],
    routes: ["/settings", "/settings/emails"],
  },

  {
    topic: "account",
    slug: "weekly-recap",
    section: "Your business",
    title: "Get the weekly recap email",
    answer:
      "The **Weekly recap email** is one short email to you each Monday morning with last week's numbers: new leads, quotes sent, quotes accepted, quotes waiting on a reply, money received, what is still owed and how much is overdue, and tasks due this week. It goes to the address on your account. You turn it on or off in **Settings**, **Email**, **Recap**.",
    steps: [
      {
        text: "Open **Settings**, choose the **Email** tab, press **Open Email templates**, then open the **Recap** tab.",
        see: "The card **Weekly recap email** with the line **One short email each Monday morning with your week.**, the link **How the weekly recap works**, and one switch.",
      },
      {
        text: "Press the switch to turn the recap on or off.",
        see: "The switch moves at once and the toast reads **Saving the recap setting...** until the server confirms, then **Recap setting saved**. When the save fails, the switch goes back, the toast reads **Not saved** and a plain line says why. Staff who are not the owner read **Ask the business owner to change this setting.** and cannot move the switch.",
      },
      {
        text: "Read the email when it arrives, and check the line under the switch to see whether it is on: **Recap emails are on.** or **Recap emails are off.**",
        see: "One short email with the range in words, such as **8 to 14 December**, then **New leads**, **Quotes sent**, **Quotes accepted** with their value, **Quotes waiting on a reply**, **Money received**, **Still owed now**, **Late invoices** with their amount, and **Tasks due in the next 7 days**. When the week has nothing to report, the email says **Nothing new came in last week, and nothing is waiting on you.** instead of a list of zeros.",
      },
      {
        text: "Press one of the links at the foot of the email to open the page behind the numbers: **Open Reports** for money, **Open Quotes**, **Open Tasks** or **Open Leads**.",
        see: "The page opens on the reports, quotes, tasks or leads list for this business.",
      },
      {
        text: "It arrives on Monday morning, at 8 or later in your business time zone, and it never sends twice for the same week.",
        see: "One email for each week. If sending is paused, the plan daily email limit is reached or the sender address is not set, nothing is sent, one health event records the reason, and the same week is not tried again. The next email comes on the next Monday.",
      },
    ],
    ifThisDoesNotWork: [
      "If no email came on Monday, open the **Recap** tab and check the switch reads **Recap emails are on.** The email needs an owner address on the account, a sender address on the platform, and sending that is not paused.",
      "If the toast reads **Not saved**, the switch moved back and nothing changed. Reload the page and press the switch again.",
      "If staff cannot move the switch, only the business owner can change it. Ask the owner to turn it on.",
    ],
    whatHappensNext:
      "Read [[account/email-templates]] to set the sender name, reply-to address and signature the recap uses, or [[account/activity-log]] to see what happened in the business each day.",
    related: ["account/email-templates", "account/activity-log"],
    source:
      "lib/weekly-recap.ts; lib/weekly-recap-send.ts; lib/db/weekly-recap.ts; components/client/WeeklyRecapCard.tsx; app/(client)/settings/emails/page.tsx; app/(client)/settings/emails/recap-actions.ts; app/api/cron/invoice-reminders/route.ts; supabase/migrations/20261222130000_weekly_recap.sql",
    labels: [
      "Weekly recap email",
      "One short email each Monday morning with your week.",
      "How the weekly recap works",
      "Recap",
      "Recap emails are on.",
      "Recap emails are off.",
      "Saving the recap setting...",
      "Recap setting saved",
      "Not saved",
      "Ask the business owner to change this setting.",
      "New leads",
      "Quotes sent",
      "Quotes accepted",
      "Quotes waiting on a reply",
      "Money received",
      "Still owed now",
      "Late invoices",
      "Tasks due in the next 7 days",
      "Nothing new came in last week, and nothing is waiting on you.",
      "Open Reports",
      "Open Quotes",
      "Open Tasks",
      "Open Leads",
    ],
    routes: ["/settings/emails", "/reports", "/quotes", "/tasks", "/leads"],
  },

  {
    topic: "account",
    slug: "fields",
    section: "Your fields",
    title: "Your fields",
    answer:
      "**Your fields** holds the facts your business tracks on a person that the app does not ask for, such as a bike size or a serial number. Add up to 20 fields, set one aside to hide it, or restore it within 30 days.",
    steps: [
      {
        text: "Open **Settings**, choose the **Business** tab, and press **Open Your fields**.",
        see: "The **Your fields** page with **Keep the facts you already track on a person, inside the CRM.** and a counter such as **0 of 20 fields used.**",
      },
      {
        text: "Read the field list under **Your fields**.",
        see: "**Facts you track that the app does not ask for. Everyone in your business sees every field.** Each field shows its name, its type and whether it is **Required**. When none is there, read **No field yet. Press Add a field to keep one of your own facts on a person.**",
      },
      {
        text: "Under **Add a field**, type a **Field name** and choose a **Type**: **Text**, **Number**, **Money**, **Date**, **Yes or no** or **Pick one**.",
        see: "For **Pick one**, add one choice on each line in **Choices**, up to 20. Tick **This field is required** when every person must have a value.",
      },
      {
        text: "Press **Add a field**. The toast reads **Field added** and the field shows on every person's card and in the edit form.",
      },
      {
        text: "To hide a field, press **Set aside** beside it, then confirm **Set it aside**. Press **Keep the field** to stop.",
        see: "Confirming reads **The field leaves every person card. Its values rest here for 30 days, then they are removed. You can restore the field in that time.** The toast reads **Field set aside**.",
      },
      {
        text: "To bring a set-aside field back within 30 days, find it under **Set aside** and press **Restore**.",
        see: "**Values rest for 30 days. Restore the field in that time.** The toast reads **Field restored**.",
      },
    ],
    ifThisDoesNotWork: [
      "You cannot add a field for health or identity information, such as Blood type or MyKad number. The app refuses it. The line under the form reads The field named Blood type was not added. This kind of information is not kept.",
      "If the form says **This business has 20 fields for a person. Set one aside to add another.**, set a field aside before you add another.",
      "If the line reads **Your role cannot change your fields.**, ask the business owner to add or change the field.",
      "If a save fails, read **Check the field name and the type, then try again.** and press **Add a field** again.",
      "**A custom field never holds health or identity data. Keep those in your own systems.**",
    ],
    whatHappensNext:
      "Read [[contacts-companies/the-contact-page]] to see the fields on a person, or [[contacts-companies/import-people]] to fill fields from a file.",
    related: ["contacts-companies/the-contact-page", "contacts-companies/import-people", "account/settings"],
    source:
      "app/(client)/settings/fields/page.tsx; app/(client)/settings/fields/actions.ts; components/client/fields/FieldsEditor.tsx; lib/db/custom-fields.ts; lib/fields-words.ts",
    labels: [
      "Settings",
      "Business",
      "Your fields",
      "Add a field",
      "Field name",
      "Type",
      "Text",
      "Number",
      "Money",
      "Date",
      "Yes or no",
      "Pick one",
      "Choices",
      "This field is required",
      "Required",
      "Set aside",
      "Restore",
      "Field added",
      "Field set aside",
      "Field restored",
      "No field yet. Press Add a field to keep one of your own facts on a person.",
      "Keep the field",
      "Set it aside",
      "Values rest for 30 days. Restore the field in that time.",
      "A custom field never holds health or identity data. Keep those in your own systems.",
      "Your role cannot change your fields.",
      "Check the field name and the type, then try again.",
      "Open Your fields",
    ],
    routes: ["/settings/fields", "/settings", "/contacts/[id]"],
  },

  {
    topic: "account",
    slug: "plans-and-limits",
    section: "Plan and bill",
    title: "Plans and limits",
    answer:
      "Each plan sets how many businesses, team seats, contacts, custom fields, files, emails and daily searches you get. You can always read and export everything you already have.",
    steps: [
      {
        text: "Open **Settings**, choose the **Money** tab, and press **Plan and payment**.",
        see: "The **Plan and payment** page with **Current plan** and **Plans**.",
      },
      {
        text: "Read the **Plans** cards to see what each plan sets: how many businesses, team seats, contacts, custom fields, files, emails and daily searches you get.",
        see: "Each plan card shows its price in USD and PHP, who it fits, and what it includes. The plan you are on reads **Current plan**.",
      },
      {
        text: "When you pass a ceiling, adding stops and you read one line saying what is full and which plan raises it.",
        see: "The line names what is full and the plan that raises it, such as **You have used all 200 contacts on Starter; upgrade to Growth for 2,000 contacts.** When a higher plan exists, the line offers **Upgrade** to open **Plan and payment**.",
      },
      {
        text: "You can always read and export everything you already have.",
        see: "A full ceiling stops a new record. It does not hide your existing records.",
      },
    ],
    ifThisDoesNotWork: [
      "If you do not see **Plan and payment**, ask the business owner. Only the owner can pay for the business.",
      "If a line says **contact pr-axis to raise it**, the plan you have cannot raise that ceiling. Ask pr-axis support for help.",
    ],
    whatHappensNext:
      "Read [[account/plan-and-payment]] to pay for a higher plan, or [[businesses/how-many-businesses]] to add a business with a slot.",
    related: ["account/plan-and-payment", "businesses/how-many-businesses", "account/fields"],
    source:
      "lib/limits.ts; components/shared/PlanLimitLine.tsx; lib/plans.ts; lib/payments/words.ts; agents/specs/plan-limits.md; D-384; owner request 15 Dec 2026",
    labels: [
      "Settings",
      "Money",
      "Plan and payment",
      "Current plan",
      "Plans",
      "Upgrade",
    ],
    routes: ["/settings", "/settings/plan"],
  },
  {
    topic: "account",
    slug: "plan-and-payment",
    section: "Plan and bill",
    title: "Pay for a plan",
    answer:
      "Open **Settings**, choose the **Money** tab, and press **Plan and payment** to see your plan and pay. Your account panel and sidebar show the plan for the business you are on, such as Growth plan. If a plan change is scheduled, it shows the new plan and date, such as Starter from 16 January. Owners can select the plan to open Plan and billing. You pay by card. Your card details go to the payment provider, never to this app. A paid plan starts as soon as the payment is confirmed.",
    steps: [
      {
        text: "Read your plan in the account panel or the sidebar.",
        see: "Such as Growth plan, or the new plan and date such as Starter from 16 January when a change is scheduled. Owners can select the plan to open the **Plan and payment** page. Staff see the plan without the link.",
      },
      {
        text: "Open **Settings**, choose the **Money** tab, and press **Plan and payment**.",
        see: "The **Plan and payment** page with **Current plan**, **Plans**, and **Extra business slot**.",
      },
      {
        text: "Under **Plans**, choose the plan you want.",
        see: "Each plan shows its price in USD and PHP, who it fits, and what it includes. The plan you are on reads **Current plan**. A higher plan shows **Upgrade**. A lower plan shows **Move to Starter** or **Switch to Growth**.",
      },
      {
        text: "Press **Upgrade** to pay by card, or press **Move to Starter** or **Switch to Growth** to schedule a lower plan.",
        see: "**Opening checkout** shows while the page opens the payment provider. You pay by card. Your card details go to the payment provider, never to this app. A lower plan opens a confirmation first and changes at the end of the paid month.",
      },
      {
        text: "After you schedule a lower plan, read the current plan card.",
        see: "A scheduled move shows on the current plan card as **Scheduled: Starter starts on 16 January.** Nothing changes today. The account becomes the lower plan on that date.",
      },
      {
        text: "Finish the payment on the provider page, then return to the app.",
        see: "A paid plan starts as soon as the payment is confirmed. If the page reads **We are still confirming your payment…**, wait for the payment to be confirmed. The new plan then shows as **Current plan**.",
      },
    ],
    ifThisDoesNotWork: [
      "If the page says **Payments are not set up yet.** or **No payment method is turned on.**, ask the platform admin to turn on a payment method.",
      "If you see **Only the owner can pay for this business.**, ask the business owner to pay.",
      "If the payment was not started, read the line on the page. Nothing was charged. Try again.",
    ],
    whatHappensNext:
      "Read [[account/plans-and-limits]] to see what your plan sets, or [[account/settings]] to change your business details.",
    related: ["account/plans-and-limits", "account/settings", "businesses/what-a-slot-costs"],
    source:
      "app/(client)/settings/plan/page.tsx; components/client/PlanPaymentPanel.tsx; components/shared/WorkspaceShell.tsx; components/client/ClientAppFrame.tsx; lib/plans.ts; lib/payments/words.ts; lib/payments/methods.ts; lib/payments/grace.ts; agents/specs/payments.md; owner request 15 Dec 2026; D-485",
    labels: [
      "Settings",
      "Money",
      "Plan and payment",
      "Current plan",
      "Plans",
      "Extra business slot",
      "Upgrade",
      "Move to Starter",
      "Switch to Growth",
      "Scheduled",
      "Opening checkout",
      "We are still confirming your payment…",
      "Payments are not set up yet.",
      "No payment method is turned on.",
      "Only the owner can pay for this business.",
    ],
    routes: ["/settings", "/settings/plan"],
  },
  {
    topic: "account",
    slug: "billing-history",
    section: "Plan and bill",
    title: "Billing history",
    answer:
      "**Billing history** lists the payments this business made to pr-axis: plan charges, extra business slots and module purchases. It is separate from **Invoices**, which lists the bills you send to your customers. Only the business owner can see **Billing history**.",
    steps: [
      {
        text: "Open **Settings**, choose the **Money** tab, and press **Plan and payment**.",
        see: "The **Plan and payment** page with **Current plan**, **Plans**, **Extra business slot** and **Billing history**.",
      },
      {
        text: "Read **Billing history**. The newest payment is first.",
        see: "Each row shows the date, what it was for, the amount with currency, and the status **Paid**, **Pending** or **Failed**. A plan charge shows the plan name, an extra slot shows **Extra business slot**, and a module shows the module name.",
      },
      {
        text: "Press **Open receipt** on a paid row.",
        see: "The receipt page with the date, what it was for, the amount with currency and the status **Paid**. A pending or failed payment has no **Open receipt** link.",
      },
      {
        text: "When no payment exists, read **No payments yet.**",
      },
    ],
    ifThisDoesNotWork: [
      "If you do not see **Billing history**, ask the business owner. Only the owner can see the payments for this business.",
      "If a payment is missing, check that you are in the right business. Each business has its own **Billing history**.",
      "If a payment shows **Pending**, wait for the payment provider to confirm it. The row changes to **Paid** or **Failed** after the server confirms the result.",
    ],
    whatHappensNext:
      "Read [[account/plan-and-payment]] to change your plan, or [[calendar-reviews/invoices-page]] to see the bills you send to your customers.",
    related: ["account/plan-and-payment", "account/plans-and-limits", "calendar-reviews/invoices-page"],
    source:
      "app/(client)/settings/plan/page.tsx; app/(client)/settings/plan/receipt/[id]/page.tsx; components/client/BillingHistory.tsx; lib/db/payments.ts; lib/payments/billing-history.ts; owner request 17 Dec 2026",
    labels: [
      "Settings",
      "Money",
      "Plan and payment",
      "Current plan",
      "Plans",
      "Extra business slot",
      "Billing history",
      "Paid",
      "Pending",
      "Failed",
      "Open receipt",
      "No payments yet.",
      "Invoices",
    ],
    routes: ["/settings", "/settings/plan", "/invoices"],
  },
  {
    topic: "account",
    slug: "module-store",
    section: "Plan and bill",
    title: "Buy a one-time module",
    answer:
      "**Module store** lists the one-time modules for the whole account. The store has a search field, category tabs, and two sections: **In your plan or owned** and **Available to buy**. A bought module stays after a plan change. **AI** and **SMS** are never one-time modules.",
    steps: [
      {
        text: "Open **Module store** from the left menu, or open **Settings**, choose the **Money** tab, and press **Open Module store**.",
        see: "The **Module store** header with the line **Modules are bought once for the whole account and stay even if the plan changes. AI and SMS are never one-time.**, the **Search modules** field, and the category tabs starting with **All**.",
      },
      {
        text: "Type a module name or word in **Search modules**, or press a category tab to narrow the grid. Press **All** to see every module again.",
        see: "Two sections with counts: **In your plan or owned** and **Available to buy**. Each section hides when it has no matching modules. If nothing matches, read **No modules match your search.** and press **Clear search and category**.",
      },
      {
        text: "Read each module card. The card shows the module's letter tile in your business accent colour, name, category, one line of benefit, and a badge in the corner: **Included in your plan**, **Owned**, or the one-time price in dollars with the pesos under it. A module in your plan or owned has no buy press.",
        see: "The module name, its category such as **Payments** or **Automations**, one plain line on what it adds, and the corner badge. A module for sale has a **Buy once** press. A module that cannot be bought shows why, such as **Not available on Starter**.",
      },
      {
        text: "Press a module card to open its detail view. Read the full benefit, **What you get**, the **Plan** line when the module is included, the **One-time price** in dollars and pesos, and the line **Stays yours after a plan downgrade.** Press **Close** to return to the grid with your search and category still in place.",
        see: "The module detail panel on desktop, or full sheet at 320 px, with the module name, category, full benefit, **What you get**, **Plan**, **One-time price**, and **Buy once** when the module is for sale.",
      },
      {
        text: "Press **Buy once** on a module for sale, on the card or in its detail. Check the module name and price, then press **Continue to payment**.",
        see: "The **Buy [module name]** dialog with the module name and the exact price. After **Continue to payment**, the loading toast **Buying the module...** with a spinner on the **Buy once** button while the app starts the payment page.",
      },
      {
        text: "Finish the payment on the payment provider page in the new tab.",
        see: "The toast **Checkout opened**. Your card details go to the payment provider, never to this app.",
      },
      {
        text: "Return to the **Module store** tab. The page refreshes and the module shows **Owned** after the payment is confirmed.",
        see: "**Owned** beside the module name, with **Bought once and kept for good.** The module is now on for this account and stays after a plan change.",
      },
    ],
    ifThisDoesNotWork: [
      "If **Buy once** is missing, read the badge on the card. **Included in your plan** and **Owned** modules have no buy press. **Not available on Starter** means a Starter plan cannot buy modules; upgrade to Growth first. Other lines say why that module cannot be bought now.",
      "If the search finds nothing, read **No modules match your search.** and press **Clear search and category**, or press **All**.",
      "If the toast reads **Not saved**, the checkout did not start and nothing was charged. Read the sentence on the page and press **Buy once** again.",
      "If a payment is still being confirmed, wait a moment and return to the **Module store** tab. The status changes to **Owned** when the server confirms the payment.",
      "If the module still shows **Buy once** after payment, read [[account/plan-and-payment]] and check the payment status.",
    ],
    whatHappensNext:
      "A bought module is owned by the whole account. Read [[account/plans-and-limits]] to see what your plan includes, or [[account/settings]] to change your business details.",
    related: ["account/plan-and-payment", "account/plans-and-limits", "account/settings"],
    source:
      "app/(client)/settings/store/page.tsx; app/(client)/settings/store/actions.ts; components/client/ModuleStore.tsx; components/client/ModuleStoreView.tsx; lib/module-store.ts; lib/payments/module-store.ts; lib/db/module-store.ts; lib/modules.ts; owner request 17 Dec 2026; module store redesign 23 Dec 2026",
    labels: [
      "Module store",
      "Open Module store",
      "Buy",
      "Buy once",
      "In your plan",
      "Bought",
      "Owned",
      "Available",
      "In your plan or owned",
      "Available to buy",
      "Not available on Starter",
      "Search modules",
      "All",
      "Payments",
      "Automations",
      "Messaging",
      "Pipeline",
      "More modules",
      "No modules match your search.",
      "Clear search and category",
      "Continue to payment",
      "Buying the module...",
      "What you get",
      "Included in your plan",
      "Plan",
      "Bought once and kept for good",
      "One-time price",
      "Stays yours after a plan downgrade.",
      "Checkout opened",
      "Not saved",
      "No modules to show",
      "Modules are bought once for the whole account and stay even if the plan changes. AI and SMS are never one-time.",
    ],
    routes: ["/settings/store", "/settings", "/settings/plan"],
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
      "**Calendar** shows the bookings you take and the money dates around them. Read a month or a week, open a day, see invoices, quotes, projects and repeating expenses on the day they fall due, and copy your booking link so a customer can pick a time.",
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
        see: "The date range changes with the bookings. In **Month**, the grid appears at once and a month you have not opened yet fills in with its bookings.",
      },
      {
        text: "Press a day to read its bookings.",
        see: "The day with its times, the customer and the service, and every money or project date on that day.",
      },
      {
        text: "In **Month**, read the small markers on each day.",
        see: "**Invoice due** for a sent invoice that still has money owed, **Quote expires** for a quote that was not accepted, **Project due** for a project due that day, and **Repeating expense** when the next copy of a repeating expense falls that day. Each marker shows the amount in your business currency and opens the invoice, quote, project or expense. An invoice past its due day shows **Overdue by ...** in the existing overdue words.",
      },
      {
        text: "When a day holds more than three markers, press **+2 more** in the day cell.",
        see: "The month cell shows the first three markers and one **+... more** line. Press that line, or press the day, to open the day list with every marker for the day, with the same labels and amounts.",
      },
      {
        text: "A person who cannot see money still sees bookings and project dates.",
        see: "Money markers stay hidden without permission to see money. Bookings and **Project due** markers still show.",
      },
      {
        text: "In **Month**, read **Upcoming bookings** under the grid.",
        see: "The next five bookings, or **No upcoming bookings**.",
      },
      {
        text: "Open **Visits** to see every visit coming up and every visit before today.",
        see: "**Upcoming** lists today and later, **Earlier** lists earlier visits, and the filters narrow by the person who serves it or by service. Read [[calendar-reviews/visits]].",
      },
      {
        text: "Press **Add visit** and choose **Customer**, **Service**, **Date and time**, **Handled by** and **How it happens**.",
        see: "**How it happens** offers **In person**, **Video call** and **Phone**. A **Place**, **Meeting link** or **Phone number** field appears for the choice you pick. The form description reads The customer, the service, the time, how it happens and the person who handles it.",
      },
      {
        text: "To make a visit repeat, choose **Repeats** and **How many visits**, then press **Add visit** to save them all.",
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
      "If a money date is missing, check that Quotes or Projects is on for your business, or that Expenses is on when a repeating expense should appear. A quote that was accepted does not show an expiry marker.",
      "If the month reads **No bookings this month**, no booking falls in it. Press the arrow to the next month, or share your booking link.",
      "If the page says **Connect your calendar to sync bookings.**, the sync is off. Press **Connect**.",
      "If you save a visit for a service that is no longer offered, the app refuses the save and says **That service is no longer offered. Choose another one.** Pick another service.",
    ],
    whatHappensNext:
      "Read [[calendar-reviews/visits]] to find a visit, [[calendar-reviews/reviews]] to ask for a review after a job, or [[booking/the-booking-page]] to see the page a customer books on.",
    related: ["calendar-reviews/visits", "calendar-reviews/reviews", "booking/the-booking-page", "account/settings"],
    source:
      "app/(client)/calendar/page.tsx; app/(client)/calendar/actions.ts; components/client/AppointmentMonth.tsx; components/client/AppointmentDayPanel.tsx; components/client/calendar/CalendarMarkerItem.tsx; components/client/calendar/CalendarContent.tsx; components/client/VisitDialog.tsx; lib/calendar-markers.ts; lib/db/calendar-markers.ts; lib/db/calendar-month.ts; supabase/migrations/20261225010000_calendar_money_markers.sql; app/(client)/expenses/page.tsx; components/client/expenses/ExpensesPanel.tsx; lib/visit-method.ts; lib/visits-words.ts; D-538",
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
      "Edit visit",
      "Customer",
      "Choose a customer",
      "Service",
      "No service",
      "Date and time",
      "Handled by",
      "Nobody yet",
      "How it happens",
      "In person",
      "Video call",
      "Phone",
      "Place",
      "Meeting link",
      "Phone number",
      "Repeats",
      "Does not repeat",
      "Every week",
      "Every 2 weeks",
      "Every 4 weeks",
      "How many visits",
      "The customer, the service, the time, how it happens and the person who handles it.",
      "Visits",
      "Upcoming",
      "Earlier",
      "Connect",
      "Connect your calendar to sync bookings.",
      "Google Calendar connected.",
      "Settings",
      "Connections",
      "Visit saved",
      "Visits added",
      "Invoice due",
      "Quote expires",
      "Project due",
      "Repeating expense",
      "Money and project dates",
      "No value",
    ],
    routes: ["/calendar", "/settings", "/visits"],
  },

  {
    topic: "calendar-reviews",
    slug: "visits",
    section: "Visits",
    title: "Visits",
    answer:
      "**Visits** lists every visit today and later under **Upcoming**, and every visit before today under **Earlier**. Use the top cards and filters to read a range, or open one visit on the calendar.",
    steps: [
      {
        text: "Open **Visits** in the menu, or open it from **Calendar**.",
        see: "The page title follows the business word for the work, for example **Visits**. **Upcoming** is first, with a description such as Every visit today and later, and every visit before today.",
      },
      {
        text: "Read the day headings inside **Upcoming**. Visits group under **Today**, **Tomorrow**, then the date, such as Mon 22 Dec. Each heading shows how many visits that day holds in muted text.",
        see: "**Upcoming** lists today and later, nearest first. A day with no visits has no heading.",
      },
      {
        text: "Press **Earlier** to open the visits before today, newest first.",
        see: "The heading reads **Earlier visits, 12** and the section stays closed at first, so the page opens on what still matters. Each earlier day also has a day heading with its visit count.",
      },
      {
        text: "Read the top cards above the list.",
        see: "The top cards show visits completed, visits coming up, cancelled visits, and visit value for the range and filters you pick. Use **Status** and **Date range** to narrow the list; **Service** shows when you have more than one service. Each row links the person and their company, and opens on the calendar.",
      },
      {
        text: "Narrow the list with **Search visits** or **Handled by**, and use **Status**, **Date range** or **Service**.",
        see: "The search matches a name or service. **Handled by** lists **Everyone** and your people. **Status** lists **All statuses**, **Completed**, **Coming up** and **Cancelled**. **Date range** lists **All dates**, **This month**, **Last month**, **This quarter** and **This year**. **Service** lists **All services** and the offered services, and shows only when you have more than one service.",
      },
      {
        text: "Read a row: **Day and time**, **Person**, **Service**, **Price**, **State** and **Handled by**.",
        see: "**No price** when no price is set and **Nobody yet** when no one handles it. The person and their company are links. A cancelled visit stays visible with **Cancelled** in **State**. A summary line adds the visits and money in the list.",
      },
      {
        text: "Press a row or **Open on calendar** to see the visit on the calendar.",
        see: "The calendar opens on that day with the visit's form. Press the person's name to open the contact, or the company name to open the company page.",
      },
      {
        text: "To add a visit, open **Calendar**, press **Add visit**, and fill the form.",
        see: "**Customer**, **Service**, **Date and time**, **Handled by**, **How it happens** (**In person**, **Video call** or **Phone**), and **Place**, **Meeting link** or **Phone number** for the choice you pick.",
      },
      {
        text: "To make the visit repeat, choose **Repeats** and **How many visits**, then press **Add visit**.",
        see: "**Does not repeat**, **Every week**, **Every 2 weeks** or **Every 4 weeks**, and **How many visits** from 2 to 26.",
      },
    ],
    ifThisDoesNotWork: [
      "If **Upcoming** has no visits, the section reads **No upcoming visits.** If **Earlier** has no visits, open it to read **No earlier visits.**",
      "If a date range is set and the filters match nothing, the page reads **No visits match that. Clear the filters to see all of them.** Press **Clear filters**.",
      "If **Status** is **Coming up** and **Date range** is set, the empty line reads \"No visits coming up in this range.\"",
      "If **Status** is **Completed** and **Date range** is set, the empty line reads \"No visits completed in this range.\"",
      "If **Status** is **Cancelled** and **Date range** is set, the empty line reads \"No cancelled visits in this range.\"",
      "If **Service** is chosen and **Date range** is set, the empty line reads \"No visits for this service in this range.\"",
      "If the business has no visits yet, **Upcoming** reads **No upcoming visits.** and **Earlier** reads **No earlier visits.**",
      "If you save a visit for a service that was set aside or removed while the form was open, the app refuses the save and says **That service is no longer offered. Choose another one.** Pick another service.",
    ],
    whatHappensNext:
      "Read [[calendar-reviews/your-calendar]] to add a visit from the calendar, or [[account/settings]] to change the word your business uses for the work.",
    related: ["calendar-reviews/your-calendar", "calendar-reviews/reviews", "account/settings"],
    source:
      "app/(client)/visits/page.tsx; components/client/visits/VisitsSummaryCards.tsx; components/client/visits/VisitsContent.tsx; components/client/visits/VisitsEmpty.tsx; components/client/visits/VisitsFilters.tsx; components/client/VisitDialog.tsx; lib/db/visits.ts; lib/visits-words.ts; lib/visit-words.ts; lib/visit-method.ts; app/(client)/calendar/actions.ts; D-496",
    labels: [
      "Visits",
      "Upcoming",
      "Earlier",
      "Today",
      "Tomorrow",
      "Search visits",
      "Handled by",
      "Everyone",
      "Status",
      "All statuses",
      "Completed",
      "Coming up",
      "Cancelled",
      "Date range",
      "All dates",
      "This month",
      "Last month",
      "This quarter",
      "This year",
      "All services",
      "Day and time",
      "Person",
      "Service",
      "Price",
      "State",
      "No price",
      "Nobody yet",
      "Open on calendar",
      "Clear filters",
      "That service is no longer offered. Choose another one.",
      "Add visit",
      "Edit visit",
      "Customer",
      "Choose a customer",
      "No service",
      "Date and time",
      "How it happens",
      "In person",
      "Video call",
      "Phone",
      "Place",
      "Meeting link",
      "Phone number",
      "Repeats",
      "Does not repeat",
      "Every week",
      "Every 2 weeks",
      "Every 4 weeks",
      "How many visits",
      "Visit saved",
      "Visits added",
    ],
    routes: ["/visits", "/calendar"],
  },

  {
    topic: "calendar-reviews",
    slug: "booking-link",
    section: "Booking link",
    title: "Your booking link and public booking page",
    answer:
      "Your booking link is the public page where customers pick a service and a time. The booking link shows your business name, logo, visit length, timezone, and your available hours, and lists upcoming days off. The confirmation shows the booked date and time in your business timezone. Copy it and turn it on or off from **Booking link** on **Settings**, then **Bookings**, or on **Visits**. When the link is off, the public page reads **This booking link is not active.**",
    steps: [
      {
        text: "Open **Settings**, choose the **Bookings** tab, or open **Visits**.",
        see: "The **Booking link** card. It holds the link, **Copy booking link** and the **Booking link active** switch.",
      },
      {
        text: "Press **Copy booking link** to copy the link.",
        see: "The button reads **Copied**.",
      },
      {
        text: "Use the **Booking link active** switch to turn the link on or off. The caption reads **On** or **Off**.",
        see: "Only the business owner can change the switch. When the link is on, anyone with it can see your active services and free times.",
      },
      {
        text: "When the link is off, open it as a customer would.",
        see: "The page reads **This booking link is not active.**",
      },
      {
        text: "When the link is on, the public booking page shows your business name and logo, then your active services under **Choose a service**.",
        see: "Only active services are shown. A service with a price shows its price on the button.",
      },
      {
        text: "The customer picks a service, chooses an available day and time under **Pick a time**, picks **How you'll meet**, and enters **Name**, **Phone** and **Email**. No account is needed.",
        see: "The **Book appointment** press. **Anything to add? (optional)** is there too.",
      },
      {
        text: "Press **Book appointment**.",
        see: "The visit appears in **Visits** with the service and the service price saved on it. The page reads **You are booked** and **Booked. You will get a message from us before the visit.**",
      },
    ],
    ifThisDoesNotWork: [
      "If a time was just taken, the page reads **That time is no longer available. Choose another time.** Pick another time.",
      "If the page reads **No services are open for booking right now.**, no service is marked active.",
      "If the switch is read only, only the business owner can change the booking link.",
    ],
    whatHappensNext:
      "Read [[calendar-reviews/visits]] to find the new visit, or [[calendar-reviews/your-calendar]] to see it on the calendar.",
    related: ["calendar-reviews/visits", "calendar-reviews/your-calendar", "account/settings"],
    source:
      "components/client/BookingLinkCard.tsx; app/(client)/settings/page.tsx; app/(client)/visits/page.tsx; components/booking/BookingForm.tsx; app/booking/[slug]/page.tsx; lib/booking-link.ts; lib/db/booking.ts; commit 9226d3e; D-462; commit 7fda92a; D-483",
    labels: [
      "Booking link",
      "Copy booking link",
      "Copied",
      "Booking link active",
      "Settings",
      "Bookings",
      "Visits",
      "Choose a service",
      "Pick a time",
      "How you'll meet",
      "Name",
      "Phone",
      "Email",
      "Anything to add? (optional)",
      "Book appointment",
      "You are booked",
      "Booked. You will get a message from us before the visit.",
      "This booking link is not active.",
      "That time is no longer available. Choose another time.",
      "No services are open for booking right now.",
    ],
    routes: ["/settings", "/visits", "/booking/[slug]"],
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
      "In **Settings**, on the **Email** tab, the card **Where people leave a review** chooses the page a customer answers on. Pick **Our review page**, or pick **Your Google review page** and paste your link.",
    steps: [
      {
        text: "Open **Settings**, choose the **Email** tab, and find **Where people leave a review**.",
        see: "The card sits under the **Email** tab with your other email settings.",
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
      "Settings",
      "Email",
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
      "**Quotes** holds the prices you give one person for one job. Press **New quote**, add the lines, then press **Send to customer** or **Copy client link**. The customer reads the quote and answers on a private page without signing in.",
    steps: [
      {
        text: "Open **Quotes** and press **New quote**. Read [[calendar-reviews/quotes-page]] to search and filter the list.",
        see: "Each row shows the quote number, title, contact, status, date and total. Unanswered quotes past their end date appear in **Expired**. Type in **Search quotes** or choose a status tab to narrow the list.",
      },
      {
        text: "To see the quotes for one company, open a project for that company and press **Open quotes** under **Quotes**.",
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
        text: "To change a saved draft, open the quote and press **Edit quote**.",
        see: "The same quote form opens with the person, title, valid-until date, note and every line already filled in. Change what you need and press **Save as draft**. The quote page returns with the new values. **Edit quote** shows only on a draft; a sent, accepted, declined or expired quote has no edit press. Editing keeps the quote as a draft and leaves any link it already has alone. If the quote changed or was sent while the form was open, the save is refused with **This quote changed. Reload and try again.**",
      },
      {
        text: "Open the quote to read it. The quote page shows the whole quote in one place.",
        see: "At the top: the quote number, its title, status, valid-until date and total. Open the linked **Contact** and **Company** from the header. Empty linked records read **No contact linked yet.** and **No company linked yet.** **Quote history** lists when the quote was created, sent, accepted or declined, newest first. A quote with no history reads **Nothing has happened with this quote yet.** Quotes do not record views. There is no viewed line.",
      },
      {
        text: "Open the saved quote and press **Send to customer** to email the link, or press **Copy client link** to copy the full link and share it yourself.",
        see: "On a draft, **Send to customer** emails one link and the quote reads **Sent**. On a sent quote with a live link, **Send again** sends the same link, and **Make a new link** replaces it. A draft, answered or expired quote has no live link, and the app refuses to make one. **This quote is closed. Make a new quote to send again.** **Copy client link** copies the full link in one press and reads **Link copied**. If the browser refuses, the page reads **The link could not be copied.** A draft has no link yet; send it first.",
      },
      {
        text: "The customer opens the link without signing in. The page shows the business name and logo, the quote number, the client name, each line with its price, the total, the date it is valid until, and the status line **This quote is waiting for your answer.**",
        see: "No other business data appears on the page, and no account is needed. On an open quote, two buttons sit below the quote: **Accept this quote** and **Not this one**. Decline asks **Decline this quote?** with **Yes** and **No**. Accept asks for a name and a signature first. Press **No** or **Back** to go back. No answer is saved until **Yes** is pressed. While the answer saves, the page reads **Sending your answer...**. After the server confirms, the page reads **Thank you. Your answer is with** the business name, and the quote shows its new status. If the answer does not save, the page reads **Your answer was not saved. Try again.** and the buttons come back. Press **Print or save this quote** to keep a copy or print it.",
      },
      {
        text: "The customer signs to accept. Type **Your full name**, then draw **Your signature** with a finger or the mouse.",
        see: "The signature box has **Clear** and **Continue**. A customer who cannot draw presses **Type my name instead**, and the typed name becomes the signature. **Continue** asks **Accept this quote for** the total, such as **$120.00?**; press **Yes** to save. An empty name reads **Enter your full name to accept this quote.** An empty signature reads **Add your signature to accept this quote.** The quote then shows **Signed by** the name **on** the day, with the signature below, on the quote page and on the printed sheet.",
      },
      {
        text: "The customer's link stays readable after they answer or when the quote passes its end date.",
        see: "An answered quote shows its new status and the line You answered this quote. The business has your answer. A quote past its end date shows the quote and the line This quote has passed its end date. Ask the business for a new one. The answer buttons are gone. A stale second answer is refused with **This quote has already been answered. Ask the business if you need a new one.**",
      },
      {
        text: "If a customer opens a wrong or old link, the page shows one plain line.",
        see: "The page reads **This quote is not available.** The same page appears for any link that does not match a current quote. It never says whether a quote exists.",
      },
      {
        text: "Read the answer on the quote page in the app when it comes back.",
        see: "**The customer answered this quote on** with the day and the time. **The customer answered this quote. The accepted and declined buttons are closed so their answer stands.** You can still press **Mark accepted** or **Mark declined** on a quote that is waiting for an answer.",
      },
      {
        text: "The customer can press **Print or save this quote** on the link to keep a copy or print it.",
        see: "The printed sheet shows the business, quote number and title, the dates, the customer, the lines with quantity, unit price and amount, the total and the state: **Open**, **Accepted**, **Declined** or **Expired**.",
      },
      {
        text: "When the quote is accepted, press **Make an invoice** above the quote.",
        see: "A draft invoice opens straight away under the next invoice number with every line copied: description, quantity and unit price. The quote number is copied into the invoice note. The quote stays **Accepted** and nothing else is copied. On a sent quote, the same press asks **This quote has not been accepted yet. Make an invoice anyway?**. A declined quote has no press, and a quote that already has an invoice shows **This quote already has an invoice.** with a link to it.",
      },
      {
        text: "Open the quote again to see the invoice it made.",
        see: "The quote page reads **Invoice made: INV-0007.** with a link to the invoice and keeps its status. One quote makes one invoice.",
      },
      {
        text: "To quote the same work again, press **Make a copy** on the quote page or in the quote list.",
        see: "A new draft opens with the same customer, lines and note, under a new quote number. The first quote stays as it was. Change the lines, then send the copy.",
      },
      {
        text: "Choose the **Needs a nudge** tab above the list to see quotes that need a follow-up.",
        see: "The tab shows how many quotes need one. Each row says why in words, for example the past valid-until day or how many days a sent quote has waited with no answer. The tab is hidden when no quote needs a nudge.",
      },
    ],
    ifThisDoesNotWork: [
      "If the send says **This person has no email address. Add one before you send.**, add the email on the person's card first.",
      "If the send says **We could not check the sending limit, so nothing was sent. Ask pr-axis to set the mail limits.**, send pr-axis that line. The quote stays a draft until a send works.",
      "If the send says **The mail service refused this message. Nothing was sent. Try again in a minute, then ask pr-axis to check it.**, send again in a minute. Write down the time in case the same line comes back.",
      "If a quote is past its end date, it reads **Expired** and the presses close. Make a new quote for the customer.",
      "If a quote is answered, declined or past its end date, the send press goes away and the page reads **This quote is closed. Make a new quote to send again.**",
      "If the customer's link stays open on an answered or ended quote, the page shows the quote and its status line, and the answer buttons are gone. Read the saved answer on the quote in the app.",
      "If the customer presses an answer after someone else already answered or the quote ended, the page reads **This quote has already been answered. Ask the business if you need a new one.** or **This quote has ended. Ask the business for a new one.** and the answer is not saved.",
      "If **Needs a nudge** shows no quotes, the page reads **No quotes need a nudge** and **Nothing is waiting on you. Every quote is answered or still in time.**",
      "If **Edit quote** is not on the quote page, the quote is not a draft or your role cannot change quotes. A sent, accepted, declined or expired quote cannot be edited.",
      "If saving a draft says **This quote changed. Reload and try again.**, the quote changed or was sent while the form was open. Reload the quote and check it first.",
    ],
    whatHappensNext:
      "Open **Services** and select a name in **Service catalog** to check the description, price and length. When bookings are on, check the status chart and recent bookings. The booking value adds the price saved on each visit this year and includes cancellations. Choose a service on a new quote to fill its first line.",
    related: ["calendar-reviews/quotes-page", "calendar-reviews/reviews", "contacts-companies/the-companies-page"],
    source:
      "app/(client)/quotes/; app/q/[token]/; app/(client)/projects/[id]/page.tsx; components/client/quotes/; components/quote/; components/shared/BusinessLogo.tsx; lib/quotes-words.ts; lib/quote-client-link.ts; lib/quote-history.ts; lib/db/quotes.ts; lib/db/quote-links.ts; lib/quote-sheet.ts; lib/mail/quote-send.ts",
    labels: [
      "Quotes",
      "New quote",
      "Quote history",
      "Contact",
      "Company",
      "No contact linked yet.",
      "No company linked yet.",
      "Nothing has happened with this quote yet.",
      "Quote created",
      "Quote sent",
      "Quote accepted",
      "Quote declined",
      "All",
      "Search quotes",
      "No quotes need a nudge",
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
      "Copy client link",
      "Link copied",
      "The link could not be copied.",
      "This quote is waiting for your answer.",
      "This quote is not available.",
      "Accept this quote",
      "Not this one",
      "Your full name",
      "Your signature",
      "Type my name instead",
      "Clear",
      "Continue",
      "Signed by",
      "Accept this quote for",
      "Decline this quote?",
      "Sending your answer...",
      "Thank you. Your answer is with",
      "Your answer was not saved. Try again.",
      "This quote has already been answered. Ask the business if you need a new one.",
      "This quote has ended. Ask the business for a new one.",
      "Send again",
      "Make a new link",
      "Mark sent",
      "Mark accepted",
      "Mark declined",
      "Expired",
      "You answered this quote. The business has your answer.",
      "This quote has passed its end date. Ask the business for a new one.",
      "Print or save this quote",
      "Open",
      "Accepted",
      "Declined",
      "This quote is closed. Make a new quote to send again.",
      "Make a copy",
      "Edit quote",
      "This quote changed. Reload and try again.",
      "Make an invoice",
      "This quote has not been accepted yet. Make an invoice anyway?",
      "This quote already has an invoice.",
      "Invoice made:",
      "Needs a nudge",
      "Nothing is waiting on you. Every quote is answered or still in time.",
      "The customer answered this quote on",
      "The customer answered this quote. The accepted and declined buttons are closed so their answer stands.",
      "Open quotes",
      "Quotes for this company.",
    ],
    routes: ["/quotes", "/quotes/new", "/quotes/[id]", "/quotes/[id]/edit", "/q/[token]", "/services"],
  },
  {
    topic: "calendar-reviews",
    slug: "quotes-page",
    section: "Quotes",
    title: "The Quotes page",
    answer:
      "Use the **Quotes** page to find, check and chase quotes. The strip at the top shows four money numbers in your business currency: **Waiting for an answer**, **Accepted this month**, **Declined or expired this month** and **Drafts**. Each number is a press that filters the list below; press it again to clear the filter. The active filter stays in the address, so a reload keeps it. Type a quote number, title or contact name in **Search quotes**, or choose one of the tabs: **All**, **Draft**, **Sent**, **Accepted**, **Declined** or **Expired**. **Needs a nudge** also shows as a tab when a quote needs another message from you. Each row shows the quote number, title, how long it has been waiting, contact, status, date and total. A sent quote that is not answered and not expired has **Chase it**, which sends one follow-up email on the quote's own link. A quote can be chased once per day. If nothing matches, the page says **No quotes match that search.** or a plain empty line for the filter.",
    steps: [
      {
        text: "Open **Quotes**.",
        see: "The strip at the top, then **Search quotes**, the count, the tabs and **New quote**. Use the tabs **All**, **Draft**, **Sent**, **Accepted**, **Declined** and **Expired**. **Needs a nudge** also shows as a tab when at least one quote needs another message from you, with the number of quotes on it.",
      },
      {
        text: "Read the four numbers in the strip at the top of the page.",
        see: "**Waiting for an answer** is the total of sent quotes that are not answered and not expired. **Accepted this month** is the total of quotes accepted this month in your time zone. **Declined or expired this month** is the total of quotes declined this month and quotes whose **Valid until** day passed this month. **Drafts** is the total of draft quotes still in date. Each number is in your business currency, and a zero number still shows.",
      },
      {
        text: "Press one of the four strip numbers to filter the list below.",
        see: "The list shows only the quotes for that number. A line above the list reads **Showing:** and the filter name, with **clear the filter**. The filter stays in the address, so a reload keeps it. Press the same number again to clear it.",
      },
      {
        text: "Read the count to see how many quotes are listed.",
        see: "The count reads **12 quotes** when all quotes show. After a search, a tab or a strip filter, it shows how many match out of all quotes, such as **3 of 12 quotes**, then **Newest first**.",
      },
      {
        text: "Type a quote number, title or contact name in **Search quotes**.",
        see: "The box shows **Quote number, title or contact name** until you type. The list narrows as you type. Press **Clear search** to show all quotes again.",
      },
      {
        text: "Choose a tab: **All**, **Draft**, **Sent**, **Accepted**, **Declined**, **Expired**, or **Needs a nudge** when it shows.",
        see: "**Needs a nudge** shows quotes that need another message from you. Each quote there says why in words. It says if the quote passed its **Valid until** day, or how many days ago it was sent with no answer. The tab does not show when no quote needs another message from you.",
      },
      {
        text: "Read each row. It shows the quote number and title, how long it has been waiting, the contact, the status, the date and the total.",
        see: "Under the quote title, a muted line reads **Sent 4 days ago** for a sent quote, **Not sent** for a draft, **Accepted** and the accepted date, **Declined** and the declined date, or **Expired** when the quote is past its **Valid until** day with no answer. A chased quote also shows a quiet line, **Last chased today** or the date it was last chased. The row headings are **Quote**, **Customer**, **Status**, **Date** and **Total**. The date reads **Valid until** and the end date, **Sent** and the day it was sent, or **No end date**. The customer reads **No person** when no contact is linked.",
      },
      {
        text: "Press **Chase it** on a sent quote that is not answered and not expired to send one follow-up email.",
        see: "The loading toast says **Sending the follow-up email…**. After the server agrees, the toast reads **Follow-up email sent to the customer.** The email uses the quote's own page link and your business sender line. It uses the app's follow-up words, or your saved **Quote follow up** template when you have one. The row then shows **Last chased today** or the date. A quote can be chased once per day.",
      },
      {
        text: "Read the plain line when a chase is refused or fails.",
        see: "A second chase the same day reads **This quote was already chased today. Try again tomorrow.** An answered quote reads **This quote is already answered. It cannot be chased.** An expired quote reads **This quote has expired. It cannot be chased.** A failed send reads **The follow-up email did not send. Nothing was sent and the quote did not change. Try again, then ask pr-axis.**",
      },
      {
        text: "Press the contact name to open the contact, or press the row to open the quote.",
        see: "The contact name opens the contact page. The row opens the quote page. Each row has a menu with **Open quote**, **Make a copy** and **Copy quote number**.",
      },
      {
        text: "If a filter or search finds nothing, read its empty line.",
        see: "A zero strip number still shows; press it and the list reads its empty line: **No quotes are waiting for an answer.**, **No quotes were accepted this month.**, **No quotes were declined or expired this month.** or **No draft quotes.** Press the filter again or **clear the filter** to show all quotes. A search with no match reads **No quotes match that search.** and says **Try another quote number, title or contact name, or clear the search.** Press **All quotes** to see every quote. With no quotes, the page reads **No quotes yet**. A tab with no quotes reads **No matching quotes**. **Needs a nudge** with no quotes reads **No quotes need a nudge**.",
      },
    ],
    ifThisDoesNotWork: [
      "If a search finds nothing, read **No quotes match that search.** Check the quote number, title or contact name, or press **Clear search**.",
      "If pressing a strip number shows an empty list, read the empty line. Press the same number again or **clear the filter** to see all quotes.",
      "If **Chase it** does not show on a quote, the quote is not in the sent state with no answer and no passed end date. Check the status and the **Valid until** date.",
      "If a chase is refused, read the line under **Chase it**. It says if the quote was already chased today, already answered, or expired.",
      "If a row reads **Expired**, the quote is past its **Valid until** day with no answer. Make a new quote for the customer.",
      "If **Needs a nudge** does not show, no quote needs another message from you.",
      "If **New quote** does not show, your role cannot create quotes. Ask the business owner.",
    ],
    whatHappensNext:
      "Read [[calendar-reviews/quotes]] to make a quote and send it to the customer, or [[calendar-reviews/services]] to check your services and prices.",
    related: ["calendar-reviews/quotes", "calendar-reviews/services", "contacts-companies/the-contact-page"],
    source:
      "app/(client)/quotes/page.tsx; components/client/quotes/QuoteListSummary.tsx; components/client/quotes/ChaseItButton.tsx; components/client/quotes/QuotesSearch.tsx; app/(client)/quotes/chase.ts; lib/quote-list.ts; lib/quotes-words.ts; lib/mail/quote-send.ts; lib/db/quote-chase.ts; lib/list-count.ts; supabase/migrations/20261223280000_quote_chase.sql; owner request 23 Dec 2026",
    labels: [
      "Quotes",
      "All",
      "Draft",
      "Sent",
      "Accepted",
      "Declined",
      "Expired",
      "Needs a nudge",
      "Search quotes",
      "Quote number, title or contact name",
      "Clear search",
      "New quote",
      "Quote",
      "Customer",
      "Status",
      "Date",
      "Total",
      "Valid until",
      "No end date",
      "No person",
      "Newest first",
      "Waiting for an answer",
      "Accepted this month",
      "Declined or expired this month",
      "Drafts",
      "Showing:",
      "clear the filter",
      "No quotes yet.",
      "Not sent",
      "Sent today",
      "Last chased today",
      "Chase it",
      "Sending the follow-up email…",
      "Follow-up email sent to the customer.",
      "Quote follow up",
      "This quote was already chased today. Try again tomorrow.",
      "This quote is already answered. It cannot be chased.",
      "This quote has expired. It cannot be chased.",
      "The follow-up email did not send. Nothing was sent and the quote did not change. Try again, then ask pr-axis.",
      "Open quote",
      "Make a copy",
      "Copy quote number",
      "No quotes match that search.",
      "Try another quote number, title or contact name, or clear the search.",
      "All quotes",
      "No quotes yet",
      "No matching quotes",
      "No quotes need a nudge",
      "No quotes are waiting for an answer.",
      "No quotes were accepted this month.",
      "No quotes were declined or expired this month.",
      "No draft quotes.",
    ],
    routes: ["/quotes", "/quotes/new", "/quotes/[id]", "/contacts/[id]"],
  },

  {
    topic: "calendar-reviews",
    slug: "services",
    section: "Services",
    title: "The Services page",
    answer:
      "The count line shows how many services you have. After you search or pick an availability, it shows how many match. A line above the table names the best earning service and its share of billed money on Sent and Paid invoices in the last 12 months, or reads No billed money yet. when nothing has been billed. Each row shows the name, price, length, availability, how many times it appears on invoices in the last 12 months and the money billed for it, with plain zeros when it has never been used, and how many completed bookings the service had this month. Open the row to see the service. Use Edit to change it.",
    steps: [
      {
        text: "Open **Services**.",
        see: "**Service catalog** with the count line at the top, then the earning line above the table, **Search services**, **Availability**, and **Clear filters** when a search or filter is set.",
      },
      {
        text: "Read the line above the table for the best earning service.",
        see: "It reads **Best earning service: Website care, 42% of billed money.** The share counts Sent and Paid invoice lines in the last 12 months as billed money. When nothing has been billed it reads **No billed money yet.**",
      },
      {
        text: "Type a service name in **Search services** to find one.",
        see: "The list and the count line show how many services match. Press **Clear filters** to show all services again.",
      },
      {
        text: "Choose **Offered** or **No longer offered** in **Availability** to narrow the list.",
        see: "Pick **All** to see every service. **No services match that search.**, **No services are offered yet.** and **No services are marked no longer offered.** say why a list is empty.",
      },
      {
        text: "Read a row: the name, **Price**, length, availability, **Completed this month**, and the muted line with its invoice count and billed money.",
        see: "The muted line reads **2 times on invoices in the last 12 months, $420.00 billed** or **1 time on invoices in the last 12 months, $120.00 billed**. A service never used reads **0 times on invoices in the last 12 months, $0.00 billed**. Only Sent and Paid invoices in the last 12 months count.",
      },
      {
        text: "A service is matched by the name saved on each invoice line.",
        see: "If you rename a service, old invoice lines keep the old name and no longer count for the renamed service. Enter the exact service name on the quote line so the invoice line keeps the match.",
      },
      {
        text: "Open the row to see the service.",
        see: "The service page shows the full description, price, length and the bookings for the service.",
      },
      {
        text: "Press **Edit** to change a service.",
        see: "The **Edit** dialog with **Name**, **Price**, **Length in minutes**, **Description** and **Still offered**. Press **Save** to keep the change.",
      },
    ],
    ifThisDoesNotWork: [
      "If the line above the table reads **No billed money yet.**, no Sent or Paid invoice line in the last 12 months matches a service name. Check that the invoice line description uses the exact service name. A renamed service loses its old history.",
      "If no service matches the search, read **No services match that search.** Press **Clear filters** to show all services again.",
      "If the **Offered** filter shows nothing, read **No services are offered yet.**",
      "If the **No longer offered** filter shows nothing, read **No services are marked no longer offered.**",
      "To add a service, press **Add a service** at the top of the page.",
    ],
    whatHappensNext:
      "Choose a service on a new quote or booking so the price and length fill in. Read [[calendar-reviews/quotes]] and [[calendar-reviews/visits]].",
    related: ["calendar-reviews/quotes", "calendar-reviews/visits"],
    source:
      "app/(client)/services/page.tsx; components/client/services/ServicesContent.tsx; components/client/services/ServicesToolbar.tsx; components/client/services/ServiceDialog.tsx; lib/db/services.ts; lib/services-words.ts",
    labels: [
      "Services",
      "Service catalog",
      "Search services",
      "Service name",
      "Availability",
      "All",
      "Offered",
      "No longer offered",
      "Clear filters",
      "Service",
      "Price",
      "Completed this month",
      "Bookings this year",
      "Booking value",
      "Add a service",
      "Edit",
      "Save",
      "Still offered",
      "No services match that search.",
      "No services are offered yet.",
      "No services are marked no longer offered.",
      "No billed money yet.",
      "Best earning service:",
      "on invoices in the last 12 months",
      "of billed money",
    ],
    routes: ["/services"],
  },
  {
    topic: "calendar-reviews",
    slug: "invoices",
    section: "Invoices",
    title: "Make an invoice from an accepted quote",
    answer:
      "**Invoices** holds the bills you make from accepted quotes. Press **Make an invoice** on an accepted quote to copy its lines, or on a sent quote and confirm that it has not been accepted yet. The number is given when the invoice is made, not when it is sent. A quote has one invoice. Press **Send this invoice** to email the customer a link and mark it sent. The app does not take money.",
    steps: [
      {
        text: "Open **Quotes**, then open a quote that reads **Accepted** or **Sent**.",
        see: "The quote page shows **Make an invoice** above the quote. A declined quote does not show it, and a quote that already has an invoice shows **This quote already has an invoice.** with a link to it.",
      },
      {
        text: "Press **Make an invoice**. On a sent quote, confirm **This quote has not been accepted yet. Make an invoice anyway?**.",
        see: "The page reads **Making the invoice...** and then opens a draft invoice under the next invoice number, for example **INV-0007**, with the customer, company, lines and prices copied and the quote number in the invoice note. The number is given when the invoice is made, not when it is sent. The issue day is today and the due day is 14 days later. The quote keeps its status and is not changed. Returning to the quote shows **Invoice made: INV-0007.** with a link to the invoice.",
      },
      {
        text: "Press **Send this invoice** when the invoice goes to the customer.",
        see: "The customer gets an email with a link to the invoice page and a PDF copy attached. The state reads **Sent** and the page shows the day it went out. The invoice stays open for payment. If the customer has no email, add one to the person first. If the mail service refuses the address, the invoice stays a draft and the mail is kept as a failed message and in Held mail so you can try again.",
      },
      {
        text: "The customer opens the link without signing in.",
        see: "The page shows the business logo when one is saved and the business name as text. The amount still owed sits in large type with the due day in words, such as **Due in 6 days** or **Overdue by 6 days**, and a part-paid invoice shows **Paid $500.00 of $2,000.00**. When the business owner has set **How to pay** in **Settings**, **Money**, the page shows a **How to pay** section under the amount due with those words, **Use INV-0007 as the payment reference.** and a **Copy details** control. The words keep their line breaks. When no How to pay text is set, the section is hidden. **Payment history** lists each payment with its date, amount and **Balance after: $1,500.00**, or says **No payment is recorded on this invoice yet.** The items, note and footer line **This invoice was sent by PR-AXIS CRM.** follow. A paid invoice says **This invoice is paid. Thank you.** A cancelled invoice says **This invoice was cancelled. You do not need to pay it.** Press **Print or save this invoice** for one tidy page with the logo, amount owed, items and how to pay.",
      },
      {
        text: "Press **Mark as sent** if you sent the invoice yourself.",
        see: "The state reads **Sent** and the page shows the day it went out. The invoice stays open for payment.",
      },
      {
        text: "Press **Record a payment** to record money the customer has paid, in part or in full.",
        see: "The **Record a payment** dialog with **Amount** filled with what is left, **Day it arrived**, **How it arrived** and **Note (optional)**. Choose **Bank transfer**, **Card**, **Cash**, **Cheque** or **Other**, then press **Record payment**. The toast reads **Payment recorded** and **The amount still owed is lower.** A part payment leaves the invoice open, and **Still owed** shows what is left. Read [[calendar-reviews/invoice-page]].",
      },
      {
        text: "Press **Mark as paid** when the customer pays the whole invoice without recorded payments.",
        see: "The state reads **Paid**. The app does not take money. Mark as paid only records what you tell it. A paid invoice cannot go back.",
      },
      {
        text: "Press **Void this invoice** to close an invoice you will not collect.",
        see: "The state reads **Void** and the invoice stays in the list. A void invoice cannot go back or be deleted, and a sent invoice is never deleted. The customer's link stops working.",
      },
      {
        text: "Open **Invoices** to see every invoice, newest first.",
        see: "Each row shows the number, customer, issue day, due day, total, **Still owed** and status. Choose **All**, **Draft**, **Sent**, **Paid** or **Void** to filter the list, or type an invoice number or customer name in **Search invoices** to find one. The summary line adds only open invoices, for example **4 open, $5,200 unpaid. 2 sent past the due day.** A sent invoice with money still owed shows **Overdue by 6 days** on its page and in the list. A draft is never overdue.",
      },
      {
        text: "Open an invoice to read the quote it came from, its payments, and what is still owed.",
        see: "**From quote** with a link back to the quote, **Payments**, **Record a payment** and **Still owed**. A quote has one invoice.",
      },
    ],
    ifThisDoesNotWork: [
      "If **Make an invoice** is missing, the quote is declined, expired or a draft, or it already has an invoice. Open an accepted or sent quote instead.",
      "If **Send this invoice** says the customer has no email, add one on the person's card first.",
      "If **Send this invoice** fails, the invoice stays a draft. Check the customer's email address and try again.",
      "If a paid or void invoice shows no presses, that is expected. The invoice cannot go back.",
      "If **Record a payment** is missing, the invoice is **Paid** or **Void**, or nothing is still owed. A paid invoice shows **This invoice is paid. A paid invoice takes no more payments.** A void invoice shows **This invoice is void. A void invoice takes no payments.**",
      "If the amount is refused, read the line beside **Amount**: **The amount is zero. Enter an amount above zero, up to what is still owed.** or **That amount is above what is still owed. Enter the amount still owed or less.**",
      "If the customer's link says **This invoice was cancelled. You do not need to pay it.**, the invoice is void or the link is wrong. Send a valid invoice again.",
    ],
    whatHappensNext:
      "Press **Send this invoice** to email the customer a link. When the customer pays in part or in full, press **Record a payment** on the invoice, or **Mark as paid** for the whole invoice. When a sent invoice is late, open it and press **Send a reminder now**. Read [[calendar-reviews/invoices-page]], [[calendar-reviews/invoice-page]] and [[calendar-reviews/payments-page]].",
    related: ["calendar-reviews/invoices-page", "calendar-reviews/invoice-page", "calendar-reviews/payments-page", "calendar-reviews/quotes", "contacts-companies/the-companies-page"],
    source:
      "app/(client)/invoices/; app/(client)/quotes/[id]/page.tsx; app/i/[token]/; components/client/invoices/; components/invoice/; lib/invoice-words.ts; lib/db/customer-invoices.ts; lib/db/customer-invoice-links.ts; lib/invoice-sheet.ts; supabase/migrations/20261215001000_customer_invoices.sql; supabase/migrations/20261215004000_customer_invoices_send.sql; supabase/migrations/20261215005000_customer_invoice_payments.sql; supabase/migrations/20261216000000_invoice_payment_instructions.sql",
    labels: [
      "Invoices",
      "Make an invoice",
      "This quote has not been accepted yet. Make an invoice anyway?",
      "This quote already has an invoice.",
      "Invoice made:",
      "Send this invoice",
      "Send a reminder now",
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
      "Invoice status",
      "Accepted quotes",
      "Record a payment",
      "Record payment",
      "Amount",
      "Day it arrived",
      "How it arrived",
      "Note (optional)",
      "Bank transfer",
      "Card",
      "Cash",
      "Cheque",
      "Other",
      "Payments",
      "Payment recorded",
      "The amount still owed is lower.",
      "Remove",
      "Remove payment",
      "Still owed",
      "This is what you were billed. Contact the business to pay.",
      "This invoice is paid. Thank you.",
      "This invoice was cancelled. You do not need to pay it.",
      "Print or save this invoice",
      "The app does not take money. Mark as paid only records what you tell it.",
      "How to pay",
      "Copy details",
      "Details copied",
      "Copy failed",
      "Payment history",
      "No payment is recorded on this invoice yet.",
      "Balance after:",
      "This invoice was sent by PR-AXIS CRM.",
    ],
    routes: ["/invoices", "/invoices/[id]"],
  },
  {
    topic: "calendar-reviews",
    slug: "invoices-page",
    section: "Invoices",
    title: "The Invoices page",
    answer:
      "**Invoices** lists what you have billed your customers and where each invoice stands, including **Still owed**. The four cards at the top show what is waiting for payment and what is overdue per currency, what was paid this month, and how many drafts you have. Use it to search, filter by status or card, read the count, and open one invoice.",
    steps: [
      {
        text: "Open **Invoices**.",
        see: "**Quotes** at the top, the four cards **Waiting for payment**, **Overdue**, **Paid this month** and **Drafts**, the invoice status filters **All**, **Draft**, **Sent**, **Paid** and **Void**, the count line such as **18 invoices** with **Newest first**, the search box, and a summary line such as **4 open, $5,200 unpaid. 2 sent past the due day.**",
      },
      {
        text: "Read the four cards at the top of the page. **Waiting for payment** adds the unpaid balance on sent invoices per currency, with the invoice count. **Overdue** adds the unpaid balance on sent invoices past the due day per currency, with the count. **Paid this month** adds the payments received in this business month per currency, and **Drafts** counts unsent invoices with the total they would bill.",
        see: "Zero numbers still show such as **$0.00** and **0 invoices**, each currency on its own line, and **Would bill** on a draft total. The day and month boundaries use your business time zone. An invoice is overdue only after its due day has passed in that time zone.",
      },
      {
        text: "Press a card to filter the list.",
        see: "The list shows only the invoices for that card, the card is marked active, and the filter stays in the address so a reload keeps it. A line under the cards reads **Showing:** with the card name and **clear the filter**. Press the active card again or press **clear the filter** to show every invoice. **Download CSV** follows the active card and the other filters.",
      },
      {
        text: "Open one age group from **Reports**, such as **1 to 7 days late**, **8 to 30 days late** or **More than 30 days late**.",
        see: "The list shows only sent invoices with a balance that are due in that window. **Showing:** names the group. A line above the list counts it, such as **3 invoices, $2,400 owed** in your business currency, and it shows only while no company, contact or search narrows the list. **Download CSV** exports the same rows the list shows, search and filters included. **Download CSV** exports only those invoices and names the file **invoices-1-to-7-days-late.csv**, **invoices-8-to-30-days-late.csv** or **invoices-more-than-30-days-late.csv**. Press **clear the filter** to show every invoice. When no invoice is in the window, the count line is not shown.",
      },
      {
        text: "Type an invoice number or customer name in **Search invoices**.",
        see: "The list shows only matching invoices and the count line shows how many match, for example **4 of 18 invoices**. Press **Clear search** to show all invoices again.",
      },
      {
        text: "Under **Automatic reminders**, choose **Off** (default), **Remind me to send a nudge**, or **Send one reminder 3 days after the due day**, then press **Save reminder setting**.",
        see: "The line reads **Off by default. A reminder uses the same invoice link and counts as email use.** When you choose **Remind me to send a nudge**, the card counts the late invoices that need a nudge. The toast reads **Reminder setting saved**.",
      },
      {
        text: "Read a row: **Number**, **Customer**, **Issue day**, **Due day**, **Total**, **Still owed** and **Status**.",
        see: "**No customer** when the person is missing. Due dates use your business time zone. A sent invoice with money still owed shows **Overdue by 6 days** under the due day. The line shows **Overdue by 1 day** for one day late. A sent invoice with money still owed also has **Record a payment** in its row. It opens the same payment dialog as the invoice page, with the amount already filled. After the payment is saved, the row shows the lower **Still owed** and the count line above the list changes. Draft, void and paid invoices have no such press.",
      },
      {
        text: "Choose a status filter to narrow the list to one status.",
        see: "Only invoices in that status show, and the card filter clears. The summary line still counts open invoices, and a sent invoice past the due day shows **Overdue by 6 days**.",
      },
      {
        text: "Press an invoice number to open the invoice, or use the row menu for **Open invoice** or **Copy invoice number**.",
        see: "The invoice page with its lines, payments and status presses. Read [[calendar-reviews/invoice-page]].",
      },
      {
        text: "When a search finds nothing, read **No invoices match that search.** Press **All invoices** to clear the search and filters. When a status filter leaves the list empty, read **No matching invoices** and **Choose another status or open all invoices.**",
        see: "When a card has no invoices, read **No invoices are waiting for payment.**, **No invoices are overdue.**, **No payments were received this month.** or **No draft invoices.** Press **clear the filter** or **All invoices** to see every invoice. When no invoice has been made, the page reads **No invoices yet** and offers **Accepted quotes**.",
      },
    ],
    ifThisDoesNotWork: [
      "If a row shows **Still owed** equal to the total, no payment is recorded yet. Open the invoice and press **Record a payment**.",
      "If a card filter is on, read **Showing:** above the list. Press the active card again or **clear the filter** to show every invoice.",
      "If an invoice is missing from the list, clear the search, status filter or card filter. A paid or void invoice stays in the list under its status.",
      "If the summary says no invoice is open, every invoice is **Paid** or **Void**. Choose **All** to see them.",
    ],
    whatHappensNext:
      "Read [[calendar-reviews/invoice-page]] to record a payment or press **Send a reminder now**, [[calendar-reviews/payments-page]] to see every payment in one list, or [[calendar-reviews/invoices]] to make an invoice from an accepted quote.",
    related: ["calendar-reviews/invoices", "calendar-reviews/invoice-page", "calendar-reviews/payments-page", "calendar-reviews/quotes"],
    source:
      "app/(client)/invoices/page.tsx; app/(client)/invoices/actions.ts; components/client/invoices/InvoiceReminderSetting.tsx; components/client/invoices/InvoicesListSummary.tsx; components/client/invoices/InvoicesSearch.tsx; components/client/invoices/InvoiceRecordPaymentButton.tsx; lib/invoice-list.ts; lib/invoice-words.ts; lib/report-owed.ts; lib/db/customer-invoices.ts; lib/db/invoices-summary.ts; lib/db/reports-owed.ts; lib/db/list-export.ts; lib/strip-money.ts; supabase/migrations/20261215005000_customer_invoice_payments.sql; supabase/migrations/20261223360000_invoices_strip_summary.sql; supabase/migrations/20261226010000_reports_owed_by_age.sql; D-560",
    labels: [
      "Invoices",
      "What you have billed your customers, and where each invoice stands.",
      "Quotes",
      "Waiting for payment",
      "Overdue",
      "Paid this month",
      "Drafts",
      "Would bill",
      "Showing:",
      "clear the filter",
      "No invoices are waiting for payment.",
      "No invoices are overdue.",
      "No payments were received this month.",
      "No draft invoices.",
      "No invoice matches this filter. Press the filter again to clear it.",
      "1 to 7 days late",
      "8 to 30 days late",
      "More than 30 days late",
      "All",
      "Draft",
      "Sent",
      "Paid",
      "Void",
      "Invoice status",
      "Search invoices",
      "Invoice number or customer name",
      "Clear search",
      "Number",
      "Customer",
      "Issue day",
      "Due day",
      "Total",
      "Still owed",
      "Status",
      "Overdue by 1 day",
      "Open invoice",
      "Copy invoice number",
      "Record a payment",
      "Automatic reminders",
      "When an invoice is late",
      "Off",
      "Remind me to send a nudge",
      "Send one reminder 3 days after the due day",
      "Save reminder setting",
      "Reminder setting saved",
      "Send a reminder now",
      "No invoices yet",
      "No invoices match that search.",
      "No matching invoices",
      "Choose another status or open all invoices.",
      "Accepted quotes",
      "All invoices",
      "No customer",
    ],
    routes: ["/invoices"],
  },
  {
    topic: "calendar-reviews",
    slug: "expenses",
    section: "Invoices",
    title: "What a job cost you",
    answer:
      "**Expenses** is the page that records what you paid out, so a job shows what it really earned. Every row has a receipt and, when you pick one, the project or customer it belongs to. A strip at the top shows four totals in the business currency.",
    steps: [
      {
        text: "Open **Expenses** in the menu and read the strip at the top of the page.",
        see: "Four numbers in the business currency: **This month** with the total spent and the count of expenses, **Last month** with the total spent, **Missing a receipt** with the total of expenses with no receipt attached, and **Recurring** with the count of repeat rules that still run and their value each month. The **Top categories this month** card sits below the strip and lists up to three categories with their sums.",
      },
      {
        text: "Press one number in the strip to filter the list below.",
        see: "The list shows only the expenses for that number, and the filter stays in the address so a reload keeps it. A line under the strip reads **Showing:** and the filter name, with a **clear the filter** link beside it. Press the same number again, or press **clear the filter**, to clear the filter.",
      },
      {
        text: "Read the strip when every number is zero, and press a zero number.",
        see: "All four numbers still show. The list under the strip shows a plain empty line such as **No expenses this month.**, **No expenses last month.**, **No expenses are missing a receipt.** or **No repeat rules yet.** instead of a blank page.",
      },
      {
        text: "Check the month numbers against your own day.",
        see: "**This month** and **Last month** turn on the business time zone, not UTC. The two month numbers and the **Missing a receipt** total count only expenses in the business currency. **Recurring** counts the original rules that are still running, not the copies, and a rule that is stopped is not in the count. A rule every 3 months or every year is shown at its value each month.",
      },
      {
        text: "Press **Add an expense**.",
        see: "The **Add an expense** dialog with **Date paid**, **Paid to**, **Amount**, **Currency**, **Category**, **Project (optional)**, **Customer (optional)**, **Note (optional)** and **Receipt (optional)**. The currency starts on the business currency.",
      },
      {
        text: "Pick a **Category**: **Software and tools**, **Hosting and domains**, **Ads**, **Subcontractor**, **Stock images and fonts**, **Hardware**, **Office**, **Travel** or **Other**.",
        see: "The category is saved with the row and counted in **Top categories this month**.",
      },
      {
        text: "Add a receipt if you have one, then press **Save expense**.",
        see: "A PDF, PNG, JPEG or CSV up to 10 MB. The toast **Expense saved** appears only after the server agrees. A refusal keeps the dialog open with the plain reason.",
      },
      {
        text: "Press **Open receipt** on a row to read the file in a new tab.",
        see: "A short-lived link opens the file. Press **Download** to save it with a plain name like **receipt-2026-12-23-hosting.pdf**. If the file is gone from storage, the row says **The receipt file is gone from storage. Add it again on this expense.** Only people who may change money see these presses.",
      },
      {
        text: "Pick a **Repeat this expense** choice if the cost comes back: **Does not repeat**, **Every month**, **Every 3 months** or **Every year**. Then press **Save expense**.",
        see: "The daily check makes the next copy on its day with the same paid to, category, amount, currency, project, customer and note. A copy is a normal expense, so it counts once in the month totals and in **Recurring**. A day a short month does not have lands on that month's last day, and the day of the month never drifts. A copy has no receipt, and the row says so.",
      },
      {
        text: "Read the repeat line on a row, and press **Stop repeating** or **Restart repeating**.",
        see: "An active rule reads **Every month, next on 5 Jan** or **Every 3 months, next on 5 Apr**. A stopped rule reads **Every month. Stopped.** and makes no more copies. **Restart repeating** continues from the first day after today and does not fill the days it was stopped. Only people who may change money see the press. Deleting the original stops it too, and the copies already made stay.",
      },
      {
        text: "Press **Export** above the list to save every expense as a spreadsheet file.",
        see: "One row per expense with the date, paid to, category, project, customer, amount, currency, note and receipt file name. The file lands the same way the other list downloads do, and a toast names the file.",
      },
      {
        text: "Read the list: date, who you paid, the category, the project or customer, and the amount.",
        see: "The newest expense is first. **Total:** under the card title adds the rows on this page in the business currency. The pager appears when there is more than one page.",
      },
      {
        text: "Press **Edit** to change a row, or **Delete** and confirm.",
        see: "**Delete this expense?** names the amount and the person, then **Delete expense**. The row goes at once. If the server refuses, the row comes back and a plain line says it was not deleted. Each add, change and delete writes one row on the **Activity** page.",
      },
    ],
    ifThisDoesNotWork: [
      "If **Expenses** is missing from the menu, the owner has to switch the Expenses module on for this business in **Settings**, **Modules**. Staff never see the presses.",
      "If a strip number does not load, this part of the page shows **This part of the page did not load.** with **Try again**. The rest of the page still works.",
      "If a receipt does not upload, check that it is a PDF, PNG, JPEG or CSV of 10 MB or less.",
      "If the totals look wrong, check the currency on the row. A row in another currency is not added to the business currency total.",
      "If last month's copy did not arrive, the daily job has not run yet that day. It runs once a day, and the copy lands after it runs.",
    ],
    whatHappensNext:
      "Read [[calendar-reviews/invoice-page]] to record what a customer paid, then compare it with what the job cost.",
    related: [],
    source:
      "app/(client)/expenses/page.tsx; app/(client)/expenses/actions.ts; components/client/expenses/ExpensesPanel.tsx; components/client/expenses/ExpenseListSummary.tsx; lib/expenses.ts; lib/expense-list.ts; lib/db/expenses.ts; supabase/migrations/20261223300000_expense_strip_totals.sql; lib/modules.ts",
    labels: [
      "Expenses",
      "Add an expense",
      "Add an expense",
      "Date paid",
      "Paid to",
      "Amount",
      "Currency",
      "Category",
      "Project (optional)",
      "Customer (optional)",
      "Note (optional)",
      "Receipt (optional)",
      "Save expense",
      "Expense saved",
      "Edit",
      "Delete",
      "Delete this expense?",
      "Delete expense",
      "Repeat this expense",
      "Does not repeat",
      "Every month",
      "Every 3 months",
      "Every year",
      "Stop repeating",
      "Restart repeating",
      "Stopped",
      "From a repeat.",
      "This month",
      "Last month",
      "Missing a receipt",
      "Recurring",
      "Showing:",
      "clear the filter",
      "No expenses this month.",
      "No expenses last month.",
      "No expenses are missing a receipt.",
      "No repeat rules yet.",
      "This part of the page did not load.",
      "Top categories this month",
      "Software and tools",
      "Hosting and domains",
      "Ads",
      "Subcontractor",
      "Stock images and fonts",
      "Hardware",
      "Office",
      "Travel",
      "Other",
    ],
    routes: ["/expenses"],
  },
  {
    topic: "calendar-reviews",
    slug: "invoice-page",
    section: "Invoices",
    title: "One invoice and its payments",
    answer:
      "Open an invoice to read its header, customer copy, payment history, recent activity and reminders, use its actions in one place, record payments in parts, and see what is still owed. The app records what you tell it and does not take money.",
    steps: [
      {
        text: "Open **Invoices** and press an invoice number.",
        see: "The invoice page with its header card: the invoice number, a state badge such as **Draft** or **Sent**, the issue and due dates, **Total**, **Amount paid**, **Remaining balance**, and links to **Contact**, **Company** and **From quote**. Empty links read **No contact linked yet.**, **No company linked yet.** or **No quote linked yet.**",
      },
      {
        text: "Read the customer copy: the customer, **Issue day**, **Due day**, the lines with **Work**, **Quantity**, **Unit price** and **Line total**, and **Total**.",
        see: "The customer's name, or **No customer**, and **No lines are on this invoice.** when it has no lines. A sent invoice with money still owed shows **Overdue by 6 days** on its page and in the list.",
      },
      {
        text: "On a **Draft** invoice, press **Edit invoice** beside **Add tracked time** to change the note, the dates and the lines.",
        see: "The **Edit invoice** page with **Issue date**, **Due date**, **Note** and **Lines**. Staff who cannot change invoices sees no press.",
      },
      {
        text: "Change the lines with **Add line**, the **Line**, **Quantity** and **Unit price** fields, and the remove button beside a line.",
        see: "The total under the lines follows what you type. The server works out the final total from the lines, and the amount is rounded once per line. A line cannot be empty, a quantity must be more than zero, and a unit price takes up to two decimals such as 25.00.",
      },
      {
        text: "Press **Save invoice**. The invoice keeps its number, and a removed line gives its tracked hours back to unused.",
        see: "The loading toast **Saving the invoice...**, then **Invoice saved** only after the server confirms, and the invoice page with the new lines and total. If the save fails, the form goes back to the saved draft and a plain line says why. When someone else changed the invoice first, it reads **This invoice changed. Reload and try again.** A sent, paid or void invoice has no **Edit invoice** press and refuses the save on the server.",
      },
      {
        text: "When the business owner has set **How to pay**, read the small **How to pay** block beside **Total**.",
        see: "The block shows the same words the customer reads on the invoice link, with line breaks kept. It is hidden when no How to pay text is set.",
      },
      {
        text: "Read **Recent activity** in the right column.",
        see: "Up to eight entries, newest first, such as **Invoice created**, **Invoice sent**, **Invoice paid**, **Part payment recorded**, **Reminder sent** and **Invoice cancelled**, each with who did it and its time. The card description also reads **Invoice history**. When there is nothing yet, it reads **Nothing has happened with this invoice yet.**",
      },
      {
        text: "Read the **Payment history** section under the total.",
        see: "A server balance line such as **Paid $500 of $1,200. $700 still owed.**, then each payment with its amount, **How it arrived**, its day and **Recorded by** the person who entered it, or **Team member** when no name is set, plus any note. With no payment rows, the line reads **No payment is recorded yet.** The balance comes from the server.",
      },
      {
        text: "Use the **Actions** card in the right column for every invoice press.",
        see: "The business owner sees **Send this invoice** on a draft, **Mark as sent**, **Mark as paid**, **Void this invoice**, **Record a payment** and **Send a reminder now** in one place. Staff sees only the state line and no presses. A final money state changes only after the server confirms; while it runs, a loading toast reads **Marking the invoice paid...** or the matching label, and a refusal leaves the invoice as it was.",
      },
      {
        text: "Press **Record a payment** in **Actions** when the customer has paid part or all of the invoice.",
        see: "The **Record a payment** dialog with **Amount** filled with what is left, **Day it arrived**, **How it arrived** and **Note (optional)**. Choose **Bank transfer**, **Card**, **Cash**, **Cheque** or **Other**, then press **Record payment**. The loading toast reads **Recording the payment...**. The toast reads **Payment recorded** and **The amount still owed is lower.** The invoice total and state wait for the server.",
      },
      {
        text: "If a payment was put in by mistake, press **Remove** beside it and confirm **Remove payment**.",
        see: "**Remove this payment?** names the payment and what changes. A payment recorded on a **Paid** invoice sends the invoice back to **Sent** when it is removed. An invoice marked paid by hand stays **Paid**. The loading toast reads **Removing the payment...** and the toast reads **Payment removed**.",
      },
      {
        text: "Press **Send this invoice** on a draft to email the customer a link, or **Mark as sent** if you sent it yourself.",
        see: "The customer gets an email with a link to the invoice page and a PDF copy attached. The state reads **Sent** and the page shows the day it went out. The invoice stays open for payment. The loading toast reads **Sending the invoice...** or **Marking the invoice sent...**.",
      },
      {
        text: "To share the link yourself, press **Copy client link** beside the invoice actions while the invoice has a link.",
        see: "One press copies the full customer link and reads **Link copied**. If the browser refuses, the page reads **The link could not be copied.** A draft has no link yet; send it or mark it sent first.",
      },
      {
        text: "On any unpaid invoice that is a draft, sent or overdue, press **Send a reminder now** in **Actions**.",
        see: "A small confirm reads **Send a reminder for $450 to buyer@example.com?** with **Yes** and **Cancel**, naming the amount still owed rather than the full total. If the client has no email address, it reads **This client has no email address. Add one first.** with a link to the contact. Press **Yes**: a loading toast reads **Sending the reminder...**. When the mail provider accepts, the toast reads **Reminder sent to buyer@example.com.** with the day and time under it, and the page shows **Last reminder: Dec 21, 3:04 PM.** and a small history of the last three reminders, each with its time and **Sent by hand** or **Sent by automatic schedule**. Nothing reloads. If it fails, a plain line names the reason, such as **Mail is paused right now. No reminder was sent.** or **The mail provider refused the reminder. No reminder was sent.**, and the button stays usable. A second hand-sent reminder within ten minutes reads **You just sent a reminder. Wait a few minutes before sending another.** A paid or void invoice refuses on the server too, and a client marked as bounced or unsubscribed refuses plainly. The reminder uses the same email, sender name, reply-to and signature from **Settings**, **Email**, and writes one row in the contact Timeline.",
      },
      {
        text: "On a **Draft** or **Sent** invoice, press **Repeat this invoice** in the **Repeats** card to make the same invoice again on a schedule.",
        see: "The **Repeat this invoice** dialog with **How often** (**Every week**, **Every N weeks**, **Every month**, **Every 3 months**, **Every year**), **First day** and **Last copy (optional)**. With **Every N weeks**, a small **Number of weeks** box takes a whole number from 1 to 52, so 3 makes a copy every 3 weeks. Leave **Last copy** empty to repeat until you stop it. The line under the choices says what will repeat. Each new invoice opens as a draft, and nothing is sent on its own.",
      },
      {
        text: "Read the quiet line under the rule: **Repeats monthly. Next copy on 2027-01-22.** A rule set to every 3 weeks reads **Repeats every 3 weeks. Next copy on 2027-01-22.**",
        see: "The next copy date, the count such as **3 copies made.**, and **Why it paused** when a rule paused. A copy keeps the customer, the note, the lines, the prices and the currency, the issue day becomes the copy day, and the due day keeps the same number of days after the issue day as this invoice.",
      },
      {
        text: "Press **Pause** to hold the schedule, **Resume** to start it again, or **Stop** to end it for good.",
        see: "A paused rule makes no copy until you resume it; the resume moves the next date to the first date after today. A stopped rule cannot start again. A rule pauses by itself when the business is not active, when this invoice is void, or when the invoice has no lines; **Why it paused** says which.",
      },
      {
        text: "Press **Mark as paid** in **Actions** when the whole invoice was paid without recorded payments.",
        see: "The state reads **Paid**. The app does not take money. Mark as paid only records what you tell it. A paid invoice cannot go back.",
      },
      {
        text: "Press **Void this invoice** in **Actions** to close an invoice you will not collect.",
        see: "A confirmation reads **Void this invoice?** and **Voiding closes the invoice and keeps it in the list. A void invoice cannot go back.** The state reads **Void** and **Recent activity** shows **Invoice cancelled** with who cancelled it and when.",
      },
      {
        text: "On a **Draft** invoice, press **Add tracked time** beside the business name to bill the hours logged for this customer.",
        see: "The **Add tracked time** dialog with **Range**, the hours list, **Invoice lines**, **Hours rate** and the total. The list holds the logged hours of the invoice's company, or of its contact when no company is linked. A running timer never appears.",
      },
      {
        text: "Pick **This week**, **Last week**, **This month** or **Custom** with a start and end day, then tick the rows to add.",
        see: "Each row shows the day, the project, the task, the person, the note and the duration. Tick **Show hours already on a draft** to see those rows greyed out and unticked, so you can see where they went. The same hours cannot land on two invoices.",
      },
      {
        text: "Choose **One line per project** or **One line per entry**, type the hours rate, then press **Add to invoice**.",
        see: "**One line per project** sums the hours of each project into one line with the project name and the hours. **One line per entry** writes one line for each ticked row with the project, the task, the hours and the note. The amount is hours times the rate, rounded once per line, and **Total to add** shows it before you press. The loading toast reads **Adding the tracked time...**, then **Tracked time added** after the server confirms, and the new lines show without a reload.",
      },
      {
        text: "The customer opens the invoice link without signing in.",
        see: "The page shows the business name and logo, invoice number, customer name, each line with its price, the total, the amount already paid, the amount still owed, the due date and one plain status line: **This invoice is waiting for payment.**, **This invoice is paid.** or **This invoice is overdue.** No other business data appears on the page. When **How to pay** is set in **Settings**, **Money**, a **How to pay** section under the amount due shows those words with line breaks kept, the invoice reference and **Copy details**. When it is empty, the section is hidden. Press **Print or save this invoice** to keep a copy. A wrong, void or draft link reads **This invoice is not available.**",
      },
    ],
    ifThisDoesNotWork: [
      "If **Actions** shows only the state line, the role is staff. Only the business owner can change an invoice. If **Record a payment** is missing, the invoice is **Paid** or **Void**, the role cannot change invoices, or nothing is still owed. A paid invoice shows **This invoice is paid. A paid invoice takes no more payments.** A void invoice shows **This invoice is void. A void invoice takes no payments.**",
      "If the amount is refused, read the line beside **Amount**: **The amount is zero. Enter an amount above zero, up to what is still owed.** or **That amount is above what is still owed. Enter the amount still owed or less.**",
      "If **Send this invoice** says the customer has no email, add one on the person's card first. If sending fails, the invoice stays a draft.",
      "If a paid or void invoice shows no state presses, that is expected. The invoice cannot go back.",
      "If **Send a reminder now** is missing, the invoice is **Paid** or **Void** or nothing is still owed. If the customer has no email, add one on the person's card first. A second hand-sent reminder within ten minutes reads **You just sent a reminder. Wait a few minutes before sending another.** A client marked as bounced or unsubscribed cannot be reminded.",
      "If the customer's link says **This invoice is not available.**, the invoice is void or the link is wrong. Send a valid invoice again.",
    ],
    whatHappensNext:
      "Read [[calendar-reviews/invoices-page]] to set **Automatic reminders** or find another invoice, [[calendar-reviews/payments-page]] to see every payment in one list, [[calendar-reviews/invoices]] to make one from an accepted quote, or [[account/settings]] to set **How to pay** in **Settings**, **Money**.",
    related: ["calendar-reviews/invoices-page", "calendar-reviews/invoices", "calendar-reviews/payments-page", "calendar-reviews/quotes"],
    source:
      "app/(client)/invoices/[id]/page.tsx; components/client/invoices/InvoiceHeaderCard.tsx; components/client/invoices/InvoiceHistoryCard.tsx; components/client/invoices/InvoiceActionsCard.tsx; components/client/invoices/InvoiceStateButtons.tsx; components/client/invoices/InvoiceRecordPaymentButton.tsx; components/client/invoices/InvoicePayments.tsx; components/client/invoices/InvoiceReminders.tsx; components/client/invoices/InvoiceReminderSendButton.tsx; app/(client)/invoices/actions.ts; app/(client)/settings/actions.ts; components/client/HowToPayCard.tsx; components/client/quotes/CopyClientLinkButton.tsx; components/invoice/InvoiceSheetView.tsx; app/i/[token]/page.tsx; lib/invoice-words.ts; lib/invoice-sheet.ts; lib/invoice-history.ts; lib/invoice-reminders.ts; lib/invoice-reminder-contact.ts; components/client/invoices/InvoiceReminderProvider.tsx; lib/db/customer-invoices.ts; lib/db/customer-invoice-links.ts; lib/db/customer-invoice-reminders.ts; lib/db/invoice-overview.ts; lib/db/profile-names.ts; lib/db/customer-invoice-payment-instructions.ts; lib/mail/invoice-send.ts; lib/quote-client-link.ts; supabase/migrations/20261215004000_customer_invoices_send.sql; supabase/migrations/20261215005000_customer_invoice_payments.sql; supabase/migrations/20261218060000_how_to_pay_limit.sql; supabase/migrations/20261223010000_invoice_reminder_chase_now.sql; DECISIONS.md",
    labels: [
      "Draft",
      "Sent",
      "Paid",
      "Void",
      "From quote",
      "Contact",
      "Company",
      "No contact linked yet.",
      "No company linked yet.",
      "No quote linked yet.",
      "Amount paid",
      "Remaining balance",
      "Invoice history",
      "Nothing has happened with this invoice yet.",
      "Invoice sent",
      "Invoice marked paid",
      "Invoice voided",
      "Recent activity",
      "Invoice created",
      "Invoice paid",
      "Part payment recorded",
      "Invoice cancelled",
      "Payment history",
      "Recorded by",
      "Team member",
      "Actions",
      "Last reminder:",
      "Sent by hand",
      "Sent by automatic schedule",
      "Sending the invoice...",
      "Marking the invoice sent...",
      "Marking the invoice paid...",
      "Recording the payment...",
      "Removing the payment...",
      "Sending the reminder...",
      "Reminder sent to",
      "This client has no email address. Add one first.",
      "You just sent a reminder. Wait a few minutes before sending another.",
      "Mail is paused right now. No reminder was sent.",
      "The mail provider refused the reminder. No reminder was sent.",
      "Issue day",
      "Due day",
      "Work",
      "Quantity",
      "Unit price",
      "Line total",
      "Total",
      "No customer",
      "No lines are on this invoice.",
      "Payments",
      "Record a payment",
      "Record payment",
      "Amount",
      "Day it arrived",
      "How it arrived",
      "Note (optional)",
      "Bank transfer",
      "Card",
      "Cash",
      "Cheque",
      "Other",
      "Payment recorded",
      "The amount still owed is lower.",
      "Remove",
      "Remove this payment?",
      "Remove payment",
      "Payment removed",
      "No payment is recorded yet.",
      "Send this invoice",
      "Send a reminder now",
      "Reminders",
      "Reminder sent",
      "Open contact",
      "Mark as sent",
      "Mark as paid",
      "Void this invoice",
      "Void this invoice?",
      "Voiding closes the invoice and keeps it in the list. A void invoice cannot go back.",
      "This invoice is paid. A paid invoice takes no more payments.",
      "This invoice is void. A void invoice takes no payments.",
      "The amount is zero. Enter an amount above zero, up to what is still owed.",
      "That amount is above what is still owed. Enter the amount still owed or less.",
      "How to pay",
      "Still owed",
      "This is what you were billed. Contact the business to pay.",
      "This invoice is paid. Thank you.",
      "This invoice was cancelled. You do not need to pay it.",
      "This invoice is waiting for payment.",
      "This invoice is paid.",
      "This invoice is overdue.",
      "This invoice is not available.",
      "Copy client link",
      "Link copied",
      "The link could not be copied.",
      "Print or save this invoice",
      "The app does not take money. Mark as paid only records what you tell it.",
    ],
    routes: ["/invoices/[id]", "/invoices", "/i/[token]"],
  },
  {
    topic: "calendar-reviews",
    slug: "payments-page",
    section: "Invoices",
    title: "The Payments page",
    answer:
      "**Payments** lists every payment recorded on your invoices in one place. Use it to see the month strip and **Still owing**, filter by month, date, method or search, read the count and total, open the invoice, or download the filtered list as a CSV file. The month strip adds only the payments you record on an invoice, on the **Day it arrived** you enter for each one.",
    steps: [
      {
        text: "Open **Payments** in the sidebar.",
        see: "The title **Payments**, the line **Money received on your invoices, with who recorded it.**, the month strip above the list, and the **Still owing** block under the strip.",
      },
      {
        text: "Record a payment on the invoice a customer paid. Open the invoice and press **Record a payment**.",
        see: "The dialog asks for **Amount**, **Day it arrived**, **How it arrived** and **Note (optional)**. Press **Record payment**. The payment is saved on that invoice, so it always has the invoice number and the client, and it shows on **Payments** and in the month strip. The note you type shows in the **Reference** column, or **No reference** when it is empty. **Mark as paid** changes the invoice state and records no payment, so the strip does not change.",
      },
      {
        text: "Read the month strip: **Received this month**, **Received last month** and **Change from last month**.",
        see: "Each figure adds the payments recorded on this business's sent or paid invoices, in your business currency, on the **Day it arrived** you entered. It does not read your bank. So a payment you have not recorded yet, a payment you recorded on another day, a payment on a draft or void invoice, and a payment in another currency do not count. A rise shows a plus amount such as **+$250.00** with **25% more than last month**, and a fall shows a minus amount with **25% less than last month**. **$0.00** with **Same as last month** when the two months match, **About the same as last month** when the change is under one percent, or **No payments last month** when last month had none. If a figure cannot be read, it shows **Could not load** and the rest of the page still works.",
      },
      {
        text: "Read **Still owing** under the strip for the total unpaid on invoices past their due date and how many invoices that is.",
        see: "For example **$2,500 unpaid on 2 overdue invoices.** The three oldest overdue invoices are listed with the invoice number, customer or company, due date, days late and amount owed. Press one to open that invoice. When nothing is overdue, read **No invoices are overdue.**",
      },
      {
        text: "Narrow the list with the range buttons **This month**, **Last month**, **This quarter**, **This year** and **All time**, or with **Search payments**, **How it arrived**, **Month**, **Paid from** and **Paid through**. Choose one month or **All months**, and choose a method such as **Bank transfer**, **Card**, **Cash**, **Cheque** or **Other**, or choose **All methods**.",
        see: "The line under the strip names the active range, such as **Showing: This month**, and the count and total update at once. The address keeps the filters, so a link opens the same filtered list. Choosing a month clears the date boxes and the range buttons. Press **Clear filters** to remove every filter.",
      },
      {
        text: "Read the summary line for the current filter. It shows the number of payments and the total amount.",
        see: "For example **1 payment, $500 total.** or **0 payments, $0 total.**",
      },
      {
        text: "Open an invoice and press **View all payments** in **Payment history** to see only the payments for that invoice.",
        see: "**Payments** opens with a **For invoice** chip. Press **Clear** to remove that filter, or **Clear filters** to remove every filter.",
      },
      {
        text: "Read a row: **Date**, **Client**, **Invoice**, **Amount**, **Method**, **Reference**, **Company** and **Recorded by**.",
        see: "**No contact** or **No company** when that fact is missing, **No reference** when the note is empty, and **Team member** when no name is set. Press the invoice number to open the invoice. Rows show newest first.",
      },
      {
        text: "Press **Download CSV** to download the filtered list. The file uses the same filters and rows as the list.",
        see: "A file such as **payments-2026-12-01-to-2026-12-31.csv**, or **payments-all-time.csv** when no dates are set, with the columns **Date**, **Amount**, **Method**, **Reference**, **Client**, **Company**, **Invoice number** and **Recorded by**.",
      },
      {
        text: "When no payments match, read the plain line and use **Clear filters**.",
        see: "**No payments recorded yet.** with **Record a payment on an invoice to see it here.** and **Invoices** when there are no payments. **No payments in this date range.** when the date range or chosen month hides every payment. **No payments match these filters.** or **No payments recorded on this invoice yet.** when another filter hides every payment.",
      },
    ],
    ifThisDoesNotWork: [
      "If the month strip does not match your bank, check the **Day it arrived** and the invoice. The strip adds only payments you recorded on an invoice, in your business currency, on that day. A payment you have not recorded yet, one you recorded on another day, one on a draft or void invoice, and one in another currency do not count. Open the invoice and press **Record a payment** to add a missing payment.",
      "If **Payments** is missing from the sidebar, the Invoices part is off for the business. Ask the owner to turn it on.",
      "If the start date is after the end date, read **Choose an end date on or after the start date.** and change one of the dates.",
      "If a figure shows **Could not load**, refresh the page to try again. The rest of the page keeps working.",
      "If a total is hidden, your role cannot see money totals. Ask the owner if you need to see them.",
      "If a payment is missing, clear the month, date range, method, search and invoice filter. Only recorded payments show here. A hand-paid invoice with no recorded payment does not show.",
    ],
    whatHappensNext:
      "Open an invoice from its number to record another payment, or read [[calendar-reviews/invoice-page]] and [[calendar-reviews/invoices-page]].",
    related: ["calendar-reviews/invoice-page", "calendar-reviews/invoices-page", "calendar-reviews/invoices"],
    source:
      "app/(client)/payments/page.tsx; components/client/payments/PaymentsFilters.tsx; components/client/payments/StillOwingCard.tsx; components/client/invoices/InvoicePayments.tsx; lib/payment-list.ts; lib/db/customer-payments.ts; lib/db/money.ts; lib/db/list-export.ts; app/(client)/export/route.ts; supabase/migrations/20261220010000_payments_page.sql; supabase/migrations/20261215008000_customer_invoice_money.sql",
    labels: [
      "Payments",
      "Money received on your invoices, with who recorded it.",
      "Received this month",
      "Received last month",
      "Change from last month",
      "Still owing",
      "Could not load",
      "About the same as last month",
      "Payment range",
      "This month",
      "Last month",
      "This quarter",
      "This year",
      "All time",
      "Client",
      "Reference",
      "No reference",
      "Day it arrived",
      "Note (optional)",
      "Record payment",
      "Month",
      "All months",
      "No invoices are overdue.",
      "No payments last month",
      "Same as last month",
      "Search payments",
      "Contact, company, or invoice number",
      "Paid from",
      "Paid through",
      "How it arrived",
      "All methods",
      "Bank transfer",
      "Card",
      "Cash",
      "Cheque",
      "Other",
      "Clear filters",
      "Clear",
      "For invoice",
      "View all payments",
      "Payment history",
      "Date",
      "Amount",
      "Method",
      "Contact",
      "Company",
      "Invoice",
      "Recorded by",
      "No contact",
      "No company",
      "Team member",
      "Newest first",
      "Download CSV",
      "Invoice number",
      "No payments recorded yet.",
      "Record a payment on an invoice to see it here.",
      "No payments in this date range.",
      "No payments match these filters.",
      "No payments recorded on this invoice yet.",
      "Choose an end date on or after the start date.",
      "Invoices",
    ],
    routes: ["/payments", "/invoices/[id]", "/invoices"],
  },
  {
    topic: "projects",
    slug: "the-projects-page",
    section: "Projects",
    title: "The Projects page",
    answer:
      "**Projects** lists work that runs for a while, with its stage, due date and hours logged. Filter by stage, change a stage from the row, or press **Add project** to add one.",
    steps: [
      {
        text: "Open **Projects**.",
        see: "**The work that runs for a while, with its stage and due date.** The stage filters show counts such as **All (3)** and **In progress (1)**, and **Add project** sits at the top.",
      },
      {
        text: "Read a row: **Project**, **Company**, **Person**, **Stage**, **Value**, **Hours**, **Start** and **Due**.",
        see: "**No company**, **No person**, **No value**, **No start date** or **No due date** when that fact is empty. The stage shows as **Plan**, **In progress**, **Review**, **Done** or **Cancelled**.",
      },
      {
        text: "Read **Hours** in a project row: the total logged hours and this week's hours, both to one decimal.",
        see: "**No time yet** when the project has no logged time. When time is logged, the total shows beside this week's hours, such as **3.0 h total** and **2.5 h this week**. A running timer counts only after you stop it. Hours follow the stage filter and the page you are on. Open the project to read its **Time** card and press **Show more** for older entries.",
      },
      {
        text: "Read the four-number strip above the list: **Active**, **Hours this week**, **Job profit this month** and **Over estimate**.",
        see: "**Active** counts the projects in progress. **Hours this week** shows the hours tracked Monday through today in the business time zone and how many people tracked them. **Job profit this month** adds the **Left** figure from each project's **Job profit** card for projects that start this month, in the business currency. **Over estimate** counts projects whose logged hours are above their estimated hours.",
      },
      {
        text: "Press a number in the strip to filter the list, or press the same number again to clear the filter.",
        see: "The list narrows to that filter and the address keeps the filter, so a reload shows the same list. A line under the strip reads **Showing:** with the active filter and **clear the filter**. Press **clear the filter** to show all projects. When nothing matches, read the plain line: **No projects are in progress.**, **No time tracked this week.**, **No job profit this month.** or **No project is over its estimate.**",
      },
      {
        text: "Read the quiet line under a project name.",
        see: "**Over estimate:** shows when the project's logged hours are above its **Estimated hours**. **Job profit:** shows the project's **Left** figure when the project has invoices or costs. A row with neither shows no line.",
      },
      {
        text: "Choose a stage filter to see only projects in that stage, or choose **All** to see every project.",
        see: "The list narrows to that stage. When nothing matches, read **No matching projects** and **Choose another stage or open all projects.** Press **All projects**.",
      },
      {
        text: "Change a project's stage in its **Stage** list. The change saves at once.",
        see: "The toast **Stage changed** with the project name and its new stage.",
      },
      {
        text: "Press **Add project** and fill the project form.",
        see: "**Project name**, **Start from a template**, **Company**, **Person**, **Value**, **Estimated hours**, **Stage**, **Start date**, **Due date** and **Notes**. The description reads **The work, where it stands and when it is due.** **Estimated hours** is optional and reads **Optional. The hours you expect the job to take.**",
      },
      {
        text: "Choose **Start from a template** to add its steps with the project, or leave **No template**.",
        see: "**No template** adds no tasks and is the default. **Website project** adds Brief, Deposit invoice, Design, Build, Content, Review, Launch and Handover. **Social media month** adds Content plan, Shoot or assets, Schedule, Publish and Report. **Maintenance retainer** adds Monthly check, Updates, Backup and Report. Each task is due after the one before, starting on the project start date or today. The hint lists the tasks the chosen template adds.",
      },
      {
        text: "Press **Add project** in the dialog to save.",
        see: "The toast **Project added** and the new row in the list. With a template, the project page opens with its tasks already in the list and the toast says the project was added with its tasks. If the project saves but its tasks do not, the dialog reads **The project was made without its steps.** and offers **Add the steps again**.",
      },
      {
        text: "Use the row menu for **Open project** or **Edit project**.",
        see: "**Open project** opens the project page. **Edit project** opens the same form with **Save changes** and saves with the toast **Project updated**.",
      },
    ],
    ifThisDoesNotWork: [
      "If the list is empty, read **No projects yet** and **Projects hold the work that runs for a while, like a website build or a monthly retainer. Add the first one to get started.** Press **Add project**.",
      "If the form reads **Add a name for this project.**, type a project name before you save.",
      "If the form reads **The due date must be on or after the start date.**, choose an earlier due date or a later start date.",
      "If the form reads **Enter a value of zero or more.**, clear the value or type zero or more.",
      "If the form reads **Enter an estimate above zero.**, clear **Estimated hours** or type an estimate above zero.",
      "If the project saves but the steps do not, read **The project was made without its steps.** in the dialog and press **Add the steps again**. If you close the dialog first, open the project and use the actions on the empty Tasks card.",
    ],
    whatHappensNext:
      "Read [[projects/one-project]] to open one project, or [[contacts-companies/the-companies-page]] to add a project from a company page.",
    related: ["projects/one-project", "contacts-companies/the-companies-page", "contacts-companies/the-contact-page"],
    source:
      "app/(client)/projects/page.tsx; app/(client)/projects/actions.ts; components/client/projects/ProjectDialog.tsx; components/client/projects/ProjectHoursCell.tsx; components/client/projects/ProjectListSummary.tsx; components/client/projects/ProjectRowLine.tsx; components/client/projects/ProjectRowActions.tsx; components/client/projects/ProjectStageSelect.tsx; lib/projects.ts; lib/project-list.ts; lib/project-templates.ts; lib/db/projects.ts; lib/db/project-templates.ts; lib/db/time-entries.ts; lib/db/reports-time.ts; lib/time-entries.ts; lib/report-time.ts; supabase/migrations/20261223310000_project_strip.sql",
    labels: [
      "Projects",
      "The work that runs for a while, with its stage and due date.",
      "Add project",
      "Project stage",
      "All",
      "Plan",
      "In progress",
      "Review",
      "Done",
      "Cancelled",
      "Project",
      "Company",
      "Person",
      "Stage",
      "Value",
      "Hours",
      "No time yet",
      "Start",
      "Due",
      "No company",
      "No person",
      "No value",
      "No start date",
      "No due date",
      "No projects yet",
      "Projects hold the work that runs for a while, like a website build or a monthly retainer. Add the first one to get started.",
      "No matching projects",
      "Choose another stage or open all projects.",
      "All projects",
      "Open project",
      "Edit project",
      "Project name",
      "Add a project",
      "The work, where it stands and when it is due.",
      "Value",
      "Start date",
      "Due date",
      "Notes",
      "Save changes",
      "Project added",
      "Project updated",
      "Stage changed",
      "Add the steps for a website project",
      "Add the steps for a social media month",
      "Add the steps for a maintenance retainer",
      "Add steps",
      "Tasks added",
      "This project already has tasks, so the steps were not added.",
      "Job profit",
      "Invoiced",
      "Paid",
      "Costs",
      "Left",
      "Open expenses",
      "No costs on this project yet.",
      "Add a name for this project.",
      "Enter a value of zero or more.",
      "The due date must be on or after the start date.",
      "Start from a template",
      "No template",
      "Website project",
      "Social media month",
      "Maintenance retainer",
      "The project was made without its steps.",
      "Add the steps again",
      "Active",
      "Hours this week",
      "Job profit this month",
      "Over estimate",
      "Showing:",
      "Press the filter again to clear it, or",
      "clear the filter",
      "No projects are in progress.",
      "No time tracked this week.",
      "No job profit this month.",
      "No project is over its estimate.",
      "Over estimate:",
      "Job profit:",
      "Estimated hours",
      "Optional. The hours you expect the job to take.",
      "Enter an estimate above zero.",
    ],
    routes: ["/projects"],
  },
  {
    topic: "projects",
    slug: "one-project",
    section: "Projects",
    title: "One project",
    answer:
      "Open one project to read its client, company, status, dates and value, then its money, tasks, time, visits, recent activity, quotes and notes. Change the stage in place or press **Edit project** to change the rest.",
    steps: [
      {
        text: "Open **Projects** and press a project name.",
        see: "The project name in the header card, the stage list and **Edit project** at the top.",
      },
      {
        text: "Read the header card: **Client**, **Company**, **Status**, **Start date**, **Target date** and **Project value**.",
        see: "The client and company link to their pages when set. A missing fact reads **No client**, **No company**, **No start date**, **No target date** or **No value**.",
      },
      {
        text: "Read the **Money** card.",
        see: "**Total invoiced**, **Total paid** and **Still owed** from invoices linked to the project by company or client. Each number links to **Invoices**. With no invoices, read **No invoices on this project.**",
      },
      {
        text: "Read the **Job profit** card under the Money card.",
        see: "**Invoiced** and **Paid** from this project's invoices, then **Costs** from the expenses filed on this project and **Left**, which is **Paid** minus **Costs**. A draft or void invoice adds nothing, and a recorded payment counts once. Only the business currency is added to **Costs**; other currencies keep their own line under the list.",
      },
      {
        text: "Read the line under the four numbers: the hours logged on this project and what is left per hour.",
        see: "For example **40h logged on this project. 26,000 left over 40h, 650 an hour.** With no hours, read **No hours logged on this project yet, so there is no hourly figure.** The card also says plainly that **Left** does not pay your own hours.",
      },
      {
        text: "Read the last three expenses on this project, newest first, then press **Show more** for the next three.",
        see: "Each row shows the date, who you paid, the category and the amount. Press a row to open **Expenses**. With no expenses, read **No costs on this project yet.** and press **Open expenses** to add one.",
      },
      {
        text: "Read the **Tasks** card when Tasks is on.",
        see: "Tasks linked to this project in **Overdue**, **Today**, **This week**, **Later** and **Done** groups, or **No task is linked to this project yet.** Add a task from the card to link work to the project.",
      },
      {
        text: "When the task list is empty, choose **Add the steps for a website project**, **Add the steps for a social media month** or **Add the steps for a maintenance retainer**.",
        see: "Each action adds the template's tasks to this project. A confirm asks first with **Add steps**, then the toast **Tasks added** and the new tasks in their due groups. The tasks are due one after the other, starting on the project start date or today. If the project already has tasks, the app refuses with **This project already has tasks, so the steps were not added.**",
      },
      {
        text: "To start a timer, open a task row or the task panel and press **Start**. The row shows the running time and a **Stop** press.",
        see: "The running time counts up. Press **Stop** to write the worked minutes and today's date to the task. If you are already timing another task, the app asks **You are already timing <task>. Stop it and start this one?** before it stops that timer and starts this one.",
      },
      {
        text: "To log time by hand, press **Log time** on the **Time** card or choose **Log time** in a task row menu. Type the **Duration** like 1h 30m, 90m or 1.5h, check the **Date**, add a one-line **Note**, then press **Save**.",
        see: "The **Date** defaults to today in your business time zone. While it saves the toast reads **Logging the time...**, then **Time logged** with the saved line.",
      },
      {
        text: "Read the **Time** card on the project page: **Total logged** and **This week** show hours to one decimal, and the table lists the newest 20 entries with **Person**, **Task**, **Date**, **Duration** and **Note**. Press **Show more** to load the next 20.",
        see: "A running timer shows on its task row or task panel, not as a logged entry until you press **Stop**. **Total logged** and **This week** include logged entries only.",
      },
      {
        text: "To remove an entry, find it in the **Time** table and press its delete button. Confirm with **Delete entry**.",
        see: "Anyone may delete their own entry, and an owner may delete any entry in the business. The entry leaves the table at once and the totals go down.",
      },
      {
        text: "Read the visits card for work linked to this project's client, newest first.",
        see: "Each visit shows its day, time, status and service or title. Press a visit to open it. When none, read **No visits on this project.**",
      },
      {
        text: "Read **Recent activity** for the last five changes to this project.",
        see: "Each row shows the change, who made it and when, or **No activity recorded yet.**",
      },
      {
        text: "Read the **Quotes** card when Quotes is on.",
        see: "Each quote with its title, number, status and total, or **No quote is linked to this project yet.** Press **Open quotes** for the full list, or press a row to open it.",
      },
      {
        text: "Read and edit **Notes**. Type the notes, then press **Save notes**.",
        see: "The **Notes** field and a line with **Last saved** and its day, or **Not saved yet.** The button reads **Saving** while it saves, then the toast **Notes saved**.",
      },
      {
        text: "Choose a stage in the **Stage** list at the top if the work moved on.",
        see: "The change saves at once and the toast reads **Stage changed** with the project name and its new stage. A failed change shows **Not saved** and leaves the old stage.",
      },
      {
        text: "If the project has no company, press **Add company** on the card under the header card.",
        see: "**No company is linked to this project yet.** Press **Add company**, choose the company and press **Save changes**. The toast reads **Project updated**.",
      },
      {
        text: "Press **Edit project** to change the name, company, person, value, stage, dates or notes, then press **Save changes**.",
        see: "The toast **Project updated** and the changed facts on the page.",
      },
    ],
    ifThisDoesNotWork: [
      "If the stage list does not keep a change, reload the page and try again. A failed change shows **Not saved** and leaves the old stage.",
      "If the project page cannot be found, return to [[projects/the-projects-page]] and open it from the list.",
      "If **Edit project** does not save, read the line in the dialog. **Add a name for this project.**, **The due date must be on or after the start date.** or **Enter a value of zero or more.** tells you what to fix.",
      "If **Save notes** does not save, the notes stay as they were and a toast offers **Try again**.",
      "If **Add steps** says **This project already has tasks, so the steps were not added.**, reload the page to see the tasks already linked to the project.",
      "If the time form reads **Type the time, like 1h 30m, 90m or 1.5h.** or **Use a time from 1 minute to 24 hours.**, check the duration and try again.",
      "If a timer or **Log time** says **That project is not in this business.**, **That task is not in this business.**, **That task is not in this project.**, **That person is not in this business.** or **That company is not in this business.**, reload the page and open the record from your own business.",
      "If deleting says **That time entry is not in this business.** or **You can only delete your own time entry.**, reload the page. Only the person who logged the time or an owner may delete it.",
      "If a running timer cannot be changed, read **A running timer cannot be edited. Stop it first.** and press **Stop**.",
      "If time tracking is off for your business, the **Time** card, timer and **Log time** do not appear. Ask pr-axis to turn on Projects.",
      "If **Costs** and **Left** are missing from **Job profit**, the Expenses module is off for this business. The card reads **Costs are switched off for this business.** Turn the module on in **Settings**, **Modules**.",
    ],
    whatHappensNext:
      "Read [[projects/the-projects-page]] to add another project, or [[contacts-companies/the-contact-page]] to see the project block on a person.",
    related: ["projects/the-projects-page", "contacts-companies/the-contact-page", "contacts-companies/the-companies-page"],
    source:
      "app/(client)/projects/[id]/page.tsx; app/(client)/projects/actions.ts; app/(client)/time/actions.ts; components/client/projects/ProjectHeaderCard.tsx; components/client/projects/ProjectMoneyCard.tsx; components/client/projects/ProjectVisitsCard.tsx; components/client/projects/ProjectActivityCard.tsx; components/client/projects/ProjectTimeCard.tsx; components/client/projects/ProjectDialog.tsx; components/client/projects/ProjectTemplateActions.tsx; components/client/projects/ProjectStageSelect.tsx; components/client/projects/ProjectNotesForm.tsx; components/client/projects/ProjectsBlock.tsx; components/client/tasks/TaskTimerControl.tsx; components/client/tasks/TaskTimerPanel.tsx; components/client/time/LogTimeDialog.tsx; lib/projects.ts; lib/project-templates.ts; lib/time-entries.ts; lib/db/projects.ts; lib/db/project-templates.ts; lib/db/time-entries.ts; lib/db/contact-visits.ts; lib/db/timeline-shared.ts; supabase/migrations/20261222100000_time_entries.sql",
    labels: [
      "Projects",
      "Client",
      "Company",
      "Status",
      "Start date",
      "Target date",
      "Project value",
      "No client",
      "No company",
      "No start date",
      "No target date",
      "No value",
      "Invoices",
      "Money",
      "Total invoiced",
      "Total paid",
      "Still owed",
      "No invoices on this project.",
      "Tasks",
      "Overdue",
      "Today",
      "This week",
      "Later",
      "Done",
      "No task is linked to this project yet.",
      "Time",
      "Start",
      "Stop",
      "You are already timing",
      "Stop it and start this one?",
      "Log time",
      "Duration",
      "Date",
      "Note",
      "Save",
      "Logging the time...",
      "Time logged",
      "Total logged",
      "This week",
      "Person",
      "Task",
      "Duration",
      "Note",
      "Show more",
      "Delete entry",
      "Type the time, like 1h 30m, 90m or 1.5h.",
      "Use a time from 1 minute to 24 hours.",
      "That project is not in this business.",
      "That task is not in this business.",
      "That task is not in this project.",
      "That person is not in this business.",
      "That company is not in this business.",
      "That time entry is not in this business.",
      "You can only delete your own time entry.",
      "A running timer cannot be edited. Stop it first.",
      "Visits",
      "No visits on this project.",
      "Recent activity",
      "No activity recorded yet.",
      "Quotes",
      "Open quotes",
      "No quote is linked to this project yet.",
      "Notes",
      "Last saved",
      "Save notes",
      "Saving",
      "Notes saved",
      "Not saved yet.",
      "Stage",
      "Stage changed",
      "Edit project",
      "Add company",
      "No company is linked to this project yet.",
      "Save changes",
      "Project updated",
      "Not saved",
      "Project name",
      "Project added",
      "Add a name for this project.",
      "Enter a value of zero or more.",
      "The due date must be on or after the start date.",
    ],
    routes: ["/projects/[id]", "/projects", "/invoices", "/companies/[id]", "/contacts/[id]", "/quotes", "/tasks", "/tasks/[id]"],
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
        text: "Type in **Search deals**. The box reads **Deal title or contact name**.",
        see: "The cards or rows that match the words.",
      },
      {
        text: "Press **Filters**, then pick an **Owner** (shown when your business has more than one member), a **Source**, a **Tag**, an **Activity** or a **Stage**.",
        see: "The board with only the deals that match, each active filter shown as a chip. Press **Hide filters** to put the fields away.",
      },
      {
        text: "Pick a pipeline in the **Pipeline** list when your plan holds more than one. The default pipeline carries **(default)**.",
        see: "The columns of the pipeline you picked.",
      },
      {
        text: "Drag a card to another column. On a touch screen, drag it from the grip handle on the card.",
        see: "The card moves at once, the two column counts and stage money lines change at once, and a quiet **Saving...** line with a spinner shows on the card.",
      },
      {
        text: "Or focus the **Move to stage** button on a card and pick a stage from the menu.",
        see: "A menu that lists every stage. The same move runs as a drag.",
      },
      {
        text: "Wait for the server to confirm the move.",
        see: "The **Saving...** line goes away and the toast **Stage changed** reads **Name moved to Stage.** If the move fails, the card goes back to its old column, the counts go back, and a plain line reads **That deal did not move. Try again.**",
      },
    ],
    ifThisDoesNotWork: [
      "If the board reads **No leads on the board**, no open deal matches. Clear the filters or the search first.",
      "If a card moves back to its old column, the save failed and the app reads **That deal did not move. Try again.**",
      "If the columns are empty, open **Leads** and win or move a person onto the board.",
      "A stage with no deal in it reads **No deals in this stage yet.**",
      "If you are the owner, **Archived deals** opens the deals that left the board.",
    ],
    whatHappensNext:
      "Read [[pipeline/the-deal-page]] to read one deal, [[pipeline/the-columns-and-stages]] to learn each column, or [[pipeline/won-and-lost]] to close a deal.",
    related: ["pipeline/the-deal-page", "pipeline/the-columns-and-stages", "pipeline/won-and-lost"],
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
      "Search deals",
      "Deal title or contact name",
      "Filters",
      "Hide filters",
      "Owner",
      "Source",
      "Tag",
      "Activity",
      "Stage changed",
      "Move to stage",
      "Saving...",
      "That deal did not move. Try again.",
      "No leads on the board",
      "No deals in this stage yet.",
      "Not saved",
      "Retry",
      "Archived deals",
      "(default)",
    ],
    routes: ["/pipeline", "/pipeline/archive", "/leads"],
  },

  {
    topic: "pipeline",
    slug: "the-deal-page",
    section: "One deal",
    title: "The deal page",
    answer:
      "The deal page shows the whole deal in one place: its header facts, one **Actions** card, stage history, quotes and invoices, tasks and visits, recent activity, the next action, deal facts, notes and custom fields. Each empty section gives a plain line. Open a deal the same way as before, from a card on the board or from **Open deal** in **List**.",
    steps: [
      {
        text: "Open **Pipeline**, then open a deal card or a row in **List** with **Open deal**.",
        see: "The header shows the title, the stage, the value or **No value is set on this deal.**, **Owner**, **Expected close**, **Created**, and links to **Contact** and **Company**. Empty values read **No owner is set.**, **No expected close date is set.**, **No contact linked.** or **No company linked.** The edit action stays on the board card menu and the list row, where it was.",
      },
      {
        text: "Use the **Actions** card to change the deal.",
        see: "**Stage** with **Move deal**, the follow-up editor, **Lead status** with **Mark won**, **Mark lost** and **Set later**, and **Archive** or **Remove**. Moving the stage shows **Moving the deal...** while the server works. If it fails, the stage rolls back and a plain line says why. **Archive** and **Remove** ask you to confirm first. A person who cannot change deals sees **You can read this deal but you cannot change it.**",
      },
      {
        text: "Read **Stage history**.",
        see: "Each stage change with the old stage, the new stage, the person and the time, newest first and oldest last. The app records the stage events, and the person comes from the nearest **deal.updated** row in the deal activity log. When no row matches, the person reads **Team member**. When no change is recorded yet, it reads **No stage changes yet.**",
      },
      {
        text: "Read **Quotes** and **Invoices** when your plan includes them.",
        see: "Each quote and invoice shows its number, status, amount and date, and links to the record. These lists are read only. Empty lists read **No quotes linked yet.** and **No invoices linked yet.**",
      },
      {
        text: "Read **Tasks** and **Visits** when those features are on.",
        see: "**Tasks** lists the open tasks for this deal with the due date and owner. **Visits** lists the visits linked to this deal's contact with the day, time and status. Each row links to the task or visit detail. Empty lists read **No open tasks for this deal yet.** and **No visits are linked to this contact yet.**",
      },
      {
        text: "Read **Recent activity**.",
        see: "The last five activity log rows for this deal, newest first, with who made the change and when. When empty, it reads **No activity is recorded for this deal yet.**",
      },
      {
        text: "Read **Next action**.",
        see: "The next step, **Due** and **Owner**. Empty values read **No next step**, **No due date is set.**, or **No one is assigned this next step.**",
      },
      {
        text: "Read the **Deal** card for extra facts.",
        see: "**Last activity** and **Tags**. Empty values read **No activity has been recorded for this deal.** and **No tag is set on this deal.**",
      },
      {
        text: "Read **Notes**.",
        see: "The saved note and the date it was last saved. When empty, it reads **No note has been saved for this deal.**",
      },
      {
        text: "Read **Your fields** for custom fields.",
        see: "Each custom field with its value. The card shows only when the deal has a saved custom field value.",
      },
    ],
    ifThisDoesNotWork: [
      "If **Move deal** is disabled, pick a different stage first, or the deal is closed.",
      "If **Quotes** or **Invoices** do not show, your plan does not include quotes.",
      "If **Tasks** or **Visits** do not show, that feature is off for this business.",
      "If a section is empty, read its plain empty line, such as **No stage changes yet.**",
    ],
    whatHappensNext:
      "Read [[pipeline/what-the-board-shows]] to see deals on the board, [[contacts-companies/the-contact-page]] for the linked person, or [[contacts-companies/the-company-page]] for the linked company.",
    related: [
      "pipeline/what-the-board-shows",
      "contacts-companies/the-contact-page",
      "contacts-companies/the-company-page",
    ],
    source:
      "app/(client)/pipeline/[id]/page.tsx; components/client/pipeline/DealHeaderCard.tsx; components/client/pipeline/DealActionsCard.tsx; components/client/pipeline/DealDetailSections.tsx; components/client/pipeline/DealWorkSections.tsx; components/client/pipeline/DealActivityCard.tsx; components/client/ContactFields.tsx; components/shared/LinkedRecordLists.tsx; lib/db/opportunities.ts; lib/db/deal-overview.ts; lib/deal-words.ts; D-489",
    labels: [
      "Pipeline",
      "List",
      "Open deal",
      "Contact",
      "Company",
      "No value is set on this deal.",
      "No contact linked.",
      "No company linked.",
      "Owner",
      "Expected close",
      "Created",
      "No owner is set.",
      "No expected close date is set.",
      "Actions",
      "Stage",
      "Move deal",
      "Moving the deal...",
      "Lead status",
      "Mark won",
      "Mark lost",
      "Set later",
      "Archive",
      "Remove",
      "You can read this deal but you cannot change it.",
      "Stage history",
      "Team member",
      "No stage changes yet.",
      "Quotes",
      "Invoices",
      "No quotes linked yet.",
      "No invoices linked yet.",
      "Tasks",
      "Visits",
      "No open tasks for this deal yet.",
      "No visits are linked to this contact yet.",
      "Recent activity",
      "No activity is recorded for this deal yet.",
      "Next action",
      "Due",
      "No next step",
      "No due date is set.",
      "No one is assigned this next step.",
      "Deal",
      "Last activity",
      "Tags",
      "No activity has been recorded for this deal.",
      "No tag is set on this deal.",
      "Notes",
      "No note has been saved for this deal.",
      "Your fields",
    ],
    routes: [
      "/pipeline",
      "/pipeline/[id]",
      "/contacts/[id]",
      "/companies/[id]",
      "/tasks/[id]",
      "/quotes/[id]",
      "/invoices/[id]",
    ],
  },

  {
    topic: "reports",
    slug: "reports-page",
    section: "Reports",
    title: "The Reports page",
    answer:
      "**Reports** shows how the business is doing beyond today. Every block reads the records for this business, and money uses the business currency. The **Time** tab shows logged hours by project and by person when Projects is on.",
    steps: [
      {
        text: "Open **Reports**.",
        see: "The **Overview** and **Clients** tabs, then on **Overview** the summary line, the **Money this month** block and the nine blocks: **Quotes and money**, **Still owed**, **Money owed to you by age**, **How many quotes you win**, **Money in by month**, **Visits**, **Deals**, **Top services**, **Who your money comes from** and **Bookings and pipeline**.",
      },
      {
        text: "Pick a range on **Overview**: **This month**, **Last month**, **This quarter** or **This year**.",
        see: "**This month** is the default. The range is a full calendar period in the business time zone, and the dates show under the buttons.",
      },
      {
        text: "Press **Clients** to see who pays. The tab always covers the last 12 months, not the range.",
        see: "One line with the share of your paid money from the top five clients, such as **The top 5 clients bring in 62% of your paid money.** When nothing is paid yet, it reads **No paid invoices yet.**",
      },
      {
        text: "Read the clients table: **Client**, **Paid in the last 12 months**, **Still owed** and **Invoices**.",
        see: "The clients with the most money paid first. Ten rows at most, with **Showing the top 10 of 40 clients.** under the table when more clients have invoices. Press a name to open its contact page. When no client has an invoice, the table reads **No clients with invoices yet.**",
      },
      {
        text: "Read **Owing money, with nothing paid yet** under the table.",
        see: "Clients with a sent invoice that has a balance and no payment in the last 12 months, with the amount still owed. This list is hidden when no client is in it.",
      },
      {
        text: "Press **Owed to you** to see who owes money and for how long. The tab shows only when Invoices is on.",
        see: "Three numbers first: **Total still owed**, **Late** with the count of late invoices, and **Average days late** of the late ones. When nothing is owed it says **Nothing is owed right now.** with a link to **Invoices**.",
      },
      {
        text: "Read the four bands: **Not yet due**, **1 to 30 days late**, **31 to 60 days late** and **More than 60 days late**.",
        see: "Each sent invoice with a balance goes in one band by its due date in the business time zone, counted from today. An invoice due today is **Not yet due**. An invoice with no due date uses its issue date. Each band shows the number of invoices and the total still owed.",
      },
      {
        text: "Read a row of the list under the bands.",
        see: "One row per unpaid invoice, oldest due first: the client or company name links to the invoice, then the invoice number, the due date, the days late and the amount still owed. A part payment lowers the amount still owed; an invoice paid in full and a cancelled or void invoice are not in the list. **Show more** loads the next 25 rows.",
      },
      {
        text: "Press **Time** to read logged hours by project and by person. The tab shows when Projects is on.",
        see: "Three numbers at the top: **Total hours**, **People with hours** and **Projects with hours**. Below them, **By project** lists each project with its hours to one decimal and the number of people who logged time. **By person** lists each person with their hours to one decimal and the number of projects. Each group is sorted by hours, highest first. Press a project name to open its project page.",
      },
      {
        text: "Pick a range on **Time**: **This week**, **Last month** or **Custom dates**.",
        see: "**This week** is the default and runs Monday through today in the business time zone. **Last month** is the whole calendar month before this one. **Custom dates** shows **Start date** and **End date** fields and an **Apply** button. Both dates are included. The dates show under the range buttons.",
      },
      {
        text: "Press **Show more** under a group to load the next 25 rows.",
        see: "Each group shows 25 rows at a time. **Show more** loads 25 more rows in that group on the server. When nothing was logged in the range, read **No time in this range.** and a line tells you to change the dates.",
      },
      {
        text: "Read the summary line under the range buttons.",
        see: "One sentence from the numbers on the page, such as **12 quotes sent, 4 accepted, $6,400 collected.** When no quote was sent, it starts with **No quotes sent**.",
      },
      {
        text: "Read **Quotes and money**.",
        see: "**Average accepted value**, **Total accepted value** with the accepted quote count under it, and **Collected this range**. When none was accepted it says **No accepted quote in this range yet.** The quote counts and the win rate are in **How many quotes you win**.",
      },
      {
        text: "Read **Still owed**.",
        see: "Sent invoices that still have a balance as of today, split into **Not yet due**, **1 to 30 days late** and **More than 30 days late**, with a count and amount on each row and the total at the top. An invoice due today counts as not yet due. Press a row to open the unpaid invoices list. When none has a balance, it says **No sent invoice has a balance.**",
      },
      {
        text: "Read **Money owed to you by age**.",
        see: "It splits what customers still owe past the due day into three age groups: **1 to 7 days late**, **8 to 30 days late** and **More than 30 days late**. The figure beside the title is the total, and each row shows how many invoices and how much is in that group. Press a row to open **Invoices** showing exactly those invoices, marked **Showing:** with the group name and a **clear the filter** link. Under the rows, read the oldest one, such as **The oldest is 41 days late.** Only sent invoices with money still owed count, so drafts, void and paid invoices never appear. Days are counted from the due day in your business time zone. When nothing is past due, the block reads **Nothing is overdue right now.**",
      },
      {
        text: "Read **How many quotes you win**.",
        see: "**Quotes sent** and **Accepted** in the range, then one line with the rate and both counts, such as **4 of 10 accepted, 40%**. Under it, one line for the money still waiting, such as **$2,400 waiting on a reply from 3 quotes**, or **No quote is waiting on a reply.** A quote counts on the day it was sent, in your business time zone. Drafts do not count. A quote that became an invoice counts as accepted. When none was sent, it says **No quotes were sent in this range.**",
      },
      {
        text: "Read **Money this month** under the range buttons. Its title follows the range, so a quarter range reads **Money this quarter**.",
        see: "Three numbers: **Money in** from the payments you recorded in the range, **Money out** from the expenses recorded in the range, and **Left over**, which is money in minus money out. Under each number is the count it came from, such as **From 3 payments.**, with **View payments** and **View expenses** opening the matching list. When expenses are bigger, **Left over** shows a minus amount and **Down. You spent more than came in.** When nothing was recorded in the range, it reads **No payments or expenses in this range.**",
      },
      {
        text: "Read the currency of each number when your records use more than one.",
        see: "One group for each currency, with the business currency first. Each currency is counted on its own and two currencies are never added together. A currency with only expenses still shows, with **No payments yet.** under **Money in**.",
      },
      {
        text: "Read **Money in by month**.",
        see: "Payments received in the range, month by month as bars, with **View payments** under them. The range total sits in **Money this month**. When there are none, it says **No payments received in this range.**",
      },
      {
        text: "Read **Visits**.",
        see: "**Completed visits** in the range and **Booking value** from the price saved on each visit, not today's service price. When there are none, it says **No completed visits in this range.**",
      },
      {
        text: "Read **Deals**.",
        see: "**Won** and **Lost** deals in the range, each with a count and total value, and **Open pipeline** at the end of the range. When no deal was won or lost, it says **No deal was won or lost in this range.**",
      },
      {
        text: "Read **Top services**.",
        see: "The five services with the most completed visit value in the range. Each row shows the value and the visit count, and pressing a name opens the visits list for that service. When no service has one, it says **No service has a completed visit in this range.**",
      },
      {
        text: "Read **Who your money comes from**.",
        see: "The five clients who paid the most in the range, each with the amount paid, the invoice count and the share of the range income, such as **3 invoices · 38% of income**. A line under the rows adds everyone else, such as **Everyone else: $3,100 from 9 clients**. Press a name to open its contact or company page. When no money came in, it says **No money came in during this range.** Only payments in your business currency on sent or paid invoices count, on the day it arrived in your business time zone. Payments in another currency are not counted and no amount is converted, so a business with no currency set shows **No money came in during this range.**",
      },
      {
        text: "Read **Bookings and pipeline**.",
        see: "**Completed visits**, **Bookings made** and **Open pipeline** in the range. When all three are empty, it says **No bookings or open pipeline in this range yet.** Press **View completed visits** to open the visits list for the range.",
      },
      {
        text: "Press a link under a block to open the related list for the same range. For example, **View won deals** opens **Pipeline** with the won deals for the range, and **View payments** opens **Invoices** with the payments for the range.",
        see: "The list with the report range and filter active. Press **Download CSV** on the list to download the rows as a CSV file.",
      },
    ],
    ifThisDoesNotWork: [
      "If a block shows its empty line, there are no matching records in that range. Pick another range to check a different period.",
      "**Still owed** always shows the balance as of today, so changing the range does not change it.",
      "**Clients** always covers the last 12 months and does not follow the range buttons.",
      "If **Time** reads **No time in this range.**, pick **Last month** or **Custom dates** to check another period.",
      "If money shows in the wrong currency symbol, check the business currency in Settings.",
    ],
    whatHappensNext:
      "Read [[calendar-reviews/invoices-page]] for invoices and payments, or [[pipeline/what-the-board-shows]] for open deals.",
    related: [
      "calendar-reviews/invoices-page",
      "pipeline/what-the-board-shows",
      "calendar-reviews/your-calendar",
    ],
    source:
      "app/(client)/reports/page.tsx; lib/db/reports.ts; lib/report-clients.ts; components/shared/ComparisonBars.tsx; components/client/reports/ReportTimeTab.tsx; components/client/reports/MoneySummaryCard.tsx; lib/report-money.ts; lib/db/reports-money.ts; lib/report-time.ts; lib/db/reports-time.ts; supabase/migrations/20261222150000_reports_time.sql; supabase/migrations/20261223380000_reports_money_summary.sql; supabase/migrations/20261226010000_reports_owed_by_age.sql; lib/report-owed.ts; lib/db/reports-owed.ts; lib/invoice-list.ts; lib/report-income.ts; lib/report-quotes.ts; lib/invoice-words.ts; lib/quotes-words.ts; D-460; D-493; D-520; D-530; D-559; D-561",
    labels: [
      "Reports",
      "Overview",
      "Clients",
      "Owed to you",
      "Money owed to you by age",
      "How many quotes you win",
      "Quotes sent",
      "Accepted",
      "No quotes were sent in this range.",
      "No quote is waiting on a reply.",
      "waiting on a reply from",
      "1 to 7 days late",
      "8 to 30 days late",
      "Nothing is overdue right now.",
      "clear the filter",
      "Time",
      "Total hours",
      "People with hours",
      "Projects with hours",
      "By project",
      "By person",
      "Custom dates",
      "Start date",
      "End date",
      "Apply",
      "No time in this range.",
      "Money this month",
      "Money in",
      "Money out",
      "Left over",
      "View expenses",
      "Money in by month",
      "Total still owed",
      "Late",
      "Average days late",
      "1 to 30 days late",
      "31 to 60 days late",
      "More than 60 days late",
      "Show more",
      "Nothing is owed right now.",
      "Client",
      "Paid in the last 12 months",
      "No clients with invoices yet.",
      "Owing money, with nothing paid yet",
      "This month",
      "Last month",
      "This quarter",
      "This year",
      "Money in",
      "No payments received in this range.",
      "Still owed",
      "Not yet due",
      "Overdue",
      "No sent invoice has a balance.",
      "Visits",
      "Completed visits",
      "Booking value",
      "No completed visits in this range.",
      "Deals",
      "Won",
      "Lost",
      "Open pipeline",
      "No deal was won or lost in this range.",
      "Top services",
      "No service has a completed visit in this range.",
      "Who your money comes from",
      "No money came in during this range.",
      "Everyone else",
      "of income",
      "Payments in another currency are not counted.",
      "Bookings and pipeline",
      "Bookings made",
      "No bookings or open pipeline in this range yet.",
      "View completed visits",
      "View won deals",
      "View payments",
      "Pipeline",
      "Invoices",
      "Download CSV",
    ],
    routes: ["/reports", "/pipeline", "/invoices"],
  },

  {
    topic: "booking",
    slug: "booking-hours",
    section: "Booking hours",
    title: "Booking hours",
    answer:
      "Set the days and times you accept bookings, the visit length, a buffer after each booking, minimum notice, and any days off. The public booking link only shows times that fit these rules.",
    steps: [
      {
        text: "Open **Settings**, choose the **Bookings** tab, and find the **Booking link** card.",
        see: "The **Availability** section under the booking link, with **Visit length**, **Buffer after each booking**, **Minimum notice**, **Days and hours you accept bookings**, and **Days off**.",
      },
      {
        text: "Tick each day you accept bookings and set its start and end time.",
        see: "Only ticked days count. Leave a day unticked to close it.",
      },
      {
        text: "Choose **Visit length**, **Buffer after each booking**, and **Minimum notice**.",
        see: "Visit length is 30 or 60 minutes. A buffer adds time after each booking. Minimum notice stops a booking too soon from now.",
      },
      {
        text: "To block a day, choose a date under **Days off**, add an optional note, then press **Add day off**.",
        see: "The day joins the list. Press the remove button beside a day to take it off. When the list is empty, it reads **No days off added.**",
      },
      {
        text: "Press **Save hours**.",
        see: "While it saves, the button reads **Saving** and the toast reads **Saving your hours...**. When it works, the toast reads **Your hours are saved**.",
      },
    ],
    ifThisDoesNotWork: [
      "If nothing is set yet, the line reads **Nothing is set yet, so the booking link still uses your opening hours.**",
      "If you cannot change availability, the page reads **Only the business owner can change availability.**",
      "If a time does not show on the public booking link, check the day and hours, **Days off**, **Visit length**, **Buffer after each booking**, and **Minimum notice**.",
    ],
    whatHappensNext:
      "Read [[calendar-reviews/your-calendar]] to see the bookings you take, or [[account/settings]] to change your business details.",
    related: ["account/settings", "calendar-reviews/your-calendar", "setup/set-your-time-zone"],
    source:
      "components/client/BookingAvailabilitySection.tsx; components/client/BookingLinkCard.tsx; app/(client)/booking/actions.ts; lib/booking.ts; lib/booking-settings.ts; owner request 18 Dec 2026",
    labels: [
      "Settings",
      "Bookings",
      "Booking link",
      "Availability",
      "Visit length",
      "Buffer after each booking",
      "Minimum notice",
      "Days and hours you accept bookings",
      "Days off",
      "Add day off",
      "No days off added.",
      "Save hours",
      "Saving",
      "Saving your hours...",
      "Your hours are saved",
      "Nothing is set yet, so the booking link still uses your opening hours.",
      "Only the business owner can change availability.",
    ],
    routes: ["/settings", "/booking", "/booking/[slug]"],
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

/** The article before and after this one in its own topic, with its tree position. */
export function articleNeighbours(article: HelpArticle): {
  previous?: HelpArticle;
  next?: HelpArticle;
  position: number;
  total: number;
} {
  const order = articleOrder().filter((entry) => entry.topic === article.topic);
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
