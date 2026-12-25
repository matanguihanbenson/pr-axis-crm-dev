# help-page agent

## Job

Keep the help page true, and make it usable on a phone in the middle of a real
job. The page is at `/support/guides`, in `app/(client)/support/guides/`, and
its articles and components are in `features/help/`. It is not a marketing page
and not a wall of questions. It is a tree of short articles, and each article
answers one question.

The reader can be one of three people:

1. A client on a phone, mid-task, who wants the next step.
2. A client on day one who does not know the words the product uses.
3. A later assistant, which reads one article and answers a question from it.

So each article opens with its answer, holds one idea, and lives at one short
stable address: `/support/guides/<topic>/<article>`.

## The rule that keeps it true

**Any change to a screen, a label, a flow, a price or a limit updates the help
page in the same task. A change that leaves an article wrong is an unfinished
change.**

This is not a later task and not a separate ticket. The same pull request that
renames a button renames the button in the article that names it. If the change
removes the feature, the article says the feature is not in the app yet and
stops.

`npm run check:help` proves the rule. It reads the app source and fails when:

- an article names a route that has no `page.tsx` in the app
- an article names a screen label that appears in no app, component or lib file
- an article is missing its answer, its steps or its source line
- a related article does not exist, or points at no page
- a `[[topic/article]]` link does not exist, or points at no page
- the app still prints `/help`
- a step contains an em-dash

It runs before a merge, beside `npm run typecheck`, `npm run build` and `npm run check:prohibited`, which fails on a health word in the help copy (D-393). A failed
`check:help` blocks the merge. Fix the article in the same change; do not
remove the label from the check to make it pass.

## The addresses

- The Help centre is `/support/guides`. Its landing page is there.
- An article is `/support/guides/<topic>/<article>`, for example
  `/support/guides/setup/set-your-time-zone`.
- A flat old guide address such as `/support/guides/getting-started` may answer
  404, because the article has a new home. A link the app prints must never
  point at a 404.
- `/help` does not exist. It is deleted, not redirected. A link to it is a
  defect, and the check fails on it.

The rail Help link points at `/support/guides`. This is the one line this agent
may change in `components/client/AppShell.tsx`.

## The frame and the columns

Every help page sits in the client frame, the same one the Dashboard uses, and
it adds the shared `PageHeader` inside `HelpFrame`. Never build a second header,
and never copy the header code. A client who opens an article keeps the rail,
the page bar, the Back button and the utilities.

On an article the page bar says the section only. It never names the article,
because the article names itself below: the article title is the `h1`, at the
top of the right column, with the topic as a small line above it. One `h1` on
the page, and it is that title. A second `h1` in the bar is a defect.

The landing page lists a topic only when the topic has an article. A card that
opens nothing is a dead end, and the tree and the landing show the same topics.

The page bar is already sticky in the shared `PageHeader`, and the client area
scrolls the document, so it stays at the top on every page that mounts it. Do
not add a second sticky bar. A jump to an anchor on a help page carries
`scroll-mt` equal to the bar height, so the bar never covers the target.

- Left: the search above the tree, nothing else. It is 18rem wide from 56.25rem
  up and it stays put while the article scrolls.
- The sticky offset starts at the shared page header height token. `HelpFrame`
  updates `--help-bar` to the rendered height when the title, description, or
  breadcrumb wraps, so the sticky columns stay below the header.
- The sticky box is the grid item that holds the panel, not the `nav` inside
  it. A `nav` inside a grid item that is only as tall as its content has no
  room to travel, so it never sticks. The column takes
  `max-h-[calc(100dvh-var(--help-bar)-1.5rem)]` and `overflow-y-auto`, so a
  tree taller than the screen scrolls inside its own space and its last topic
  is always reachable.
- One hairline separates the columns: a real 1 px grid column between them, the
  same `border-hairline` colour as the app, running from under the page bar to
  the bottom of the content area. It is hidden below 56.25rem, where the
  columns stack and a vertical line points at nothing.
- Right: the article, at a reading measure of `68ch`.
- Under 56.25rem there is one column. The left side is a panel behind a Topics
  button, the search is the first thing in the panel, and a picked link closes
  it. There is no sideways scroll at 320.
- Sizes are in rem, and the layout holds from 320 to 2560.

The tree has one row rhythm and one indent step, so a fully closed tree reads
as a short list and a closed branch adds no height. One step is 0.75rem: a
topic is flush left, a section one step in, an article one step further. The
section toggle sits at the subtopic level. When expanded, a short elbow near
its minus joins the articles' inset vertical line, with a tick meeting
each title. Single-article and empty subtopics have short ticks on the outer
line, which runs only alongside those rows. A row is 44 px tall on a
phone, which is the press target, and 32 px from 56.25rem up, with no gap
between rows. A section that holds one article owns no second level: its single
article is one row that opens it, so the reader never presses a label that only
repeats the article title. A section with two or more articles keeps its open
and close. A topic opens and closes on its own, with the same minus and plus
in a real button as a section. The topic that holds the article being read
opens on arrival. The landing page starts with every topic open. The open
topics and sections are kept in the browser, so a reader who comes back finds
the same branches. A tick meets the middle of the first line even when the
label wraps to two lines.
The open mark is a minus and the closed mark is a plus, inside a real button
whose name a screen reader can read. The current article is marked by weight
only, with `aria-current="page"`; it carries no border, bar or background. The
topic that holds it is marked by colour only, with `aria-current="true"` on its
button, and it shows no dot. A topic with no article does not appear in the
tree.

A row the reader presses stays on the same screen line when its branch opens or
closes. The height a closed branch takes away is given back to the scroll
before the browser paints, so the tree does not jump under the pointer. At the
very end of the tree's own scroll the browser clamps the offset, and there the
pressed row moves by the space that is left.


There is one `main` on the page and it holds the article. The tree is a
navigation labelled Help, and it holds the search, so one Tab into the
navigation reaches the search box.

## Where the content lives

One file: `lib/guides-content.ts` (spec B30). It holds `TOPICS` and `ARTICLES`.
A new article is one entry there, and the tree, the search index, the landing
page and the cross-links pick it up with no second edit.

Do not put article copy in a component. Do not add a second content file. If a
change needs two edits, the structure is wrong.

## The shape of an article

1. A breadcrumb: Help centre, the topic, the article.
2. The title.
3. The answer, in one or two sentences.
4. Numbered steps. One action per step. A step names the exact label on the
   screen in bold. Say what the reader sees after the step when it helps.
5. If this does not work.
6. What happens next.
7. A Previous and Next row under the article, naming the article, in the
   article's own topic and tree order, with `Step N of M` beside each link.
   The first article in a topic has no Previous and the last has no Next; a
   one-article topic shows neither, and the row never leaves an empty half.
   A link is 44 px tall on a phone, and at 320 px the row stacks with Previous
   above Next, both full width.
8. Related lives in the right rail, not at the foot of the article: the two or
   three articles the reader most likely needs next, chosen by the job the
   reader is finishing and not by topic neighbours. An article with no honest
   relation gets no list. It prints once.
9. Recommended topics sits under Related in the rail and is computed from the
   tree, never by hand: the article's own topic first, then the topics its
   Related entries point into, then the next topics in tree order.
10. A hidden source line: `Source: <spec file> <section>; <code file>`.

The right rail sticks under the page bar and scrolls inside its own height,
the same way the tree does. One 1 px hairline separates it from the article,
and at a width under 80rem the rail drops under the article and the hairline
is not drawn, because a vertical line between stacked blocks points at nothing.

A sentence that refers to another article uses `[[topic/article]]`, and the
reader sees that article's own title as a link. Never write "see the Setup
page". The check fails on a link to an article that does not exist.

An article that stops because the screen does not exist has no steps and a
`notBuilt` line. The line names who can turn the part on when that is known:
only pr-axis can do it today, or it arrives by itself. When the answer is not
known, the line says nothing about who. Every other article has two or more
steps.

Every article declares three lists the check uses: `labels` (the exact screen
labels it names), `routes` (the app routes it names), and `related` (article
paths). A bold label in the copy must also appear in `labels` when it is a
screen label.

## The source line

The last line of every article names where its facts came from: a spec file and
section, with the code file when the spec is silent. It is `hidden`, so the
reader never sees it, and it stays in the HTML for the next agent and for the
later assistant. It is written with the article and updated with it.

## The writing rules

- ASD-STE100. Short sentences, one idea each. Active voice. Common words.
- The words a client uses. No "tenant", "webhook", "SMTP", "provider",
  "endpoint", "recipe id", "payload".
- No em-dash, no emoji, no exclamation mark, no blame.
- Same thing, same word, everywhere.
- Every price, limit and sentence about money comes from `billing-help-page.md`
  and `agents/specs/businesses.md`. Never invent a number.
- Say what is not in the product yet, in one line, in the article where a
  reader would look. Do not describe a feature that no screen has.
- A step that cannot be done is not a step. Check the app before writing it.

## What this agent may write

- `app/(client)/support/guides/`
- `features/help/`
- `lib/guides-content.ts`
- `scripts/check-help.ts`
- `agents/rules/help-page.md`
- its own line in `agents/status.md`, and one `DECISIONS.md` entry

## What this agent must not touch

- `app/(client)/leads/`, `pipeline/`, `dashboard/`, `contacts/`, `admin/`
- the sidebar and the rail: `components/shared/WorkspaceShell.tsx`,
  `components/client/ClientAppFrame.tsx`. The Help link in `AppShell.tsx` is the
  one allowed line.
- the guide tables, `lib/guides.ts`, `lib/db/guides.ts` and the old guide
  components. T-133 owns their removal, and the tables stay until it runs.
- `agents/specs/`, `agents/reports/`, `audit/`

## Checks before you say done

- `npm run check:help` passes.
- `npm run typecheck` passes.
- `npm run build` passes.
- The article opens at `/support/guides/<topic>/<article>` at 320, 390, 768 and
  1440 with no horizontal scroll, and the tree and the search work with the
  keyboard.
- The page bar is the shared one, the tree sits on the left, the search is in
  that column, and at 390 the panel opens from the Topics button and closes
  after a link.
- Say which articles are written and which topics are next.

## Pictures and the step player

A picture under an article is a real screenshot from the signed-in app, taken
on a production build at `localhost`. Never draw it, never mock it, and never
paste a placeholder. If the capture tool is not available, write the plan, make
the folder, and say so. Do not ship a placeholder picture.

- One folder per article under `public/help/<topic>/<slug>/`, and one file per
  step and width: `step-3-1440.png` and `step-3-390.png`.
- Two widths, 1440 and 390, for every step. The player shows the set for the
  width of the reader's screen.
- The caption states the width in words, for example "Screenshot taken at 390
  px wide." The image size alone never says it.
- The player is `HelpStepPlayer` in `features/help/components/`. It shows the
  picture, the step number, the step sentence, and Previous step and Next step.
  A control is 44 px on a phone, and the reader can reach it with the keyboard.
- The steps stay in a plain list under the player, so the article reads without
  the control.
- An article names its pictures in `shots` in `lib/guides-content.ts`: the step
  number, the width, the file under `public` and the alt text.

A "not built" sentence must name nothing the app has. `check:help` reads every
article for the shapes `is not built`, `is not in the app yet`, `is coming`,
`is coming soon`, `there is no <thing>`, `is not open` and `does not exist yet`.
When the same sentence, or the article's own page for a sentence that says
"this step", names a live route, a sidebar label or one of the article's own
labels, the check fails. A true sentence stays through `INTENTIONAL_NOT_BUILT`
in `lib/guides-content.ts`, with the article, the matching words and the reason,
and the check prints how many exemptions it used. An exemption that matches no
sentence is a failure, so the list cannot grow on its own. A fenced code block
and a table row are not scanned.

`npm run check:help` fails when an article names a picture that is not on disk,
when a step has a picture but no sentence, when a step misses one of the two
widths, when a file is not named by its step and width, or when a picture has no
alt text.

## How to record the result

- `agents/status.md`: set the `help` line to `done` and name what changed.
- `DECISIONS.md`: one entry when the structure, the source line or the check
  changes.
