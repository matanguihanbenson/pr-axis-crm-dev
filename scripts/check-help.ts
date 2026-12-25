import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import {
  ARTICLES,
  INTENTIONAL_NOT_BUILT,
  TOPICS,
  articleHref,
  articleNeighbours,
  articleOrder,
  firstArticleHref,
  recommendedTopics,
} from "../lib/guides-content";
import {
  ADMIN_ARTICLES,
  ADMIN_INTENTIONAL_NOT_BUILT,
  ADMIN_TOPICS,
  adminArticleHref,
  adminArticleNeighbours,
  adminArticleOrder,
  adminFirstArticleHref,
  adminRecommendedTopics,
  getAdminArticleByPath,
} from "../lib/admin-guides-content";

/**
 * The help page must not go stale. This check fails when an article names a
 * route or a screen label that the app no longer has, when a link points at an
 * article address that does not exist, and when the app still prints the old
 * `/help` address. It reads the app source, so the same task that renames a
 * route or a label fails here.
 */

const problems: string[] = [];

function walk(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      found.push(...walk(path));
    } else {
      found.push(path);
    }
  }
  return found;
}

function toPosix(path: string): string {
  return path.split(sep).join("/");
}

function routeFromPage(file: string): string {
  const route = toPosix(file)
    .replace(/^app/, "")
    .replace(/\/page\.tsx$/, "")
    .split("/")
    .filter((segment) => !(segment.startsWith("(") && segment.endsWith(")")))
    .join("/");
  return route === "" ? "/" : route;
}

const pageRoutes = walk("app")
  .filter((file) => toPosix(file).endsWith("/page.tsx"))
  .map(routeFromPage);

function routeExists(route: string): boolean {
  const wanted = route.split("/").filter(Boolean);
  return pageRoutes.some((pageRoute) => {
    const actual = pageRoute.split("/").filter(Boolean);
    const last = actual[actual.length - 1] ?? "";
    const isCatchAll = last.startsWith("[...") && last.endsWith("]");

    if (isCatchAll) {
      if (wanted.length < actual.length) return false;
      return actual.slice(0, -1).every((segment, index) =>
        segment.startsWith("[") ? true : segment === wanted[index],
      );
    }

    if (wanted.length !== actual.length) return false;
    return actual.every((segment, index) =>
      segment.startsWith("[") ? true : segment === wanted[index],
    );
  });
}

// The help copy lives in lib/guides-content.ts, so it is left out of the label
// corpus: a label must exist somewhere the app actually renders it.
const appSource = walk("app")
  .concat(walk("components"), walk("features"))
  .filter((file) => file.endsWith(".tsx") || file.endsWith(".ts"))
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");
const appLabels = walk("app")
  .concat(walk("components"), walk("lib"))
  .filter(
    (file) =>
      file.endsWith(".tsx") ||
      (file.endsWith(".ts") &&
        !file.endsWith("guides-content.ts") &&
        !file.endsWith("admin-guides-content.ts")),
  )
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");

function labelExists(label: string): boolean {
  return appLabels.includes(label);
}

const seenPaths = new Set<string>();
let routeCount = 0;
let labelCount = 0;
let linkCount = 0;

for (const article of ARTICLES) {
  const path = `${article.topic}/${article.slug}`;
  const where = `article "${path}"`;
  const href = articleHref(article);

  if (seenPaths.has(path)) problems.push(`${where}: the address is used twice`);
  seenPaths.add(path);

  if (!TOPICS.some((topic) => topic.id === article.topic)) {
    problems.push(`${where}: the topic "${article.topic}" is not in TOPICS`);
  }
  if (!article.title.trim()) problems.push(`${where}: no title`);
  if (article.answer.trim().length < 20) problems.push(`${where}: the answer is missing or too short`);
  if (article.steps.length === 0 && !article.notBuilt) {
    problems.push(`${where}: no steps and no "not built" line, so the article gives no action`);
  }
  if (article.steps.length === 1) problems.push(`${where}: one step is not a sequence`);
  if (!article.source.trim()) problems.push(`${where}: no source line`);
  if (!article.whatHappensNext.trim()) problems.push(`${where}: no "What happens next" line`);

  // The page the help page prints for this article must be a real page.
  routeCount += 1;
  if (!routeExists(href)) problems.push(`${where}: its own address ${href} is not in the app`);

  for (const step of article.steps) {
    if (!step.text.trim()) problems.push(`${where}: a step has no text`);
    if (hasEmDash(step.text)) problems.push(`${where}: a step contains an em-dash`);
  }

  for (const line of [
    article.answer,
    ...article.steps.map((step) => `${step.text} ${step.see ?? ""}`),
    ...article.ifThisDoesNotWork,
    article.whatHappensNext,
    article.notBuilt ?? "",
  ]) {
    if (hasEmDash(line)) problems.push(`${where}: an em-dash is in the copy`);
    for (const link of linksIn(line)) {
      linkCount += 1;
      const target = ARTICLES.find((entry) => `${entry.topic}/${entry.slug}` === link);
      if (!target) {
        problems.push(`${where}: the link [[${link}]] does not exist`);
      } else if (!routeExists(articleHref(target))) {
        problems.push(`${where}: the link [[${link}]] points at ${articleHref(target)}, which is not a page`);
      }
    }
  }

  for (const route of article.routes) {
    routeCount += 1;
    if (!routeExists(route)) problems.push(`${where}: the route ${route} is not in the app`);
  }

  for (const label of article.labels) {
    labelCount += 1;
    if (!labelExists(label)) problems.push(`${where}: the label "${label}" is not in the app`);
  }

  for (const related of article.related) {
    const target = ARTICLES.find((entry) => `${entry.topic}/${entry.slug}` === related);
    if (!target) {
      problems.push(`${where}: the related article "${related}" does not exist`);
    } else if (!routeExists(articleHref(target))) {
      problems.push(`${where}: the related article "${related}" points at a page that does not exist`);
    }
  }

  if (article.related.length === 1) {
    problems.push(`${where}: one related article reads as filler; use two or three, or none`);
  }
}

function linksIn(text: string): string[] {
  return Array.from(text.matchAll(/\[\[([^\]]+)\]\]/g), (match) => match[1] ?? "");
}

function hasEmDash(text: string): boolean {
  return text.includes("\u2014");
}

// The app now ships pages that the help once called missing. A sentence that
// says a page is missing must name nothing the app has. A true sentence stays
// only through INTENTIONAL_NOT_BUILT, with its reason.
const NOT_BUILT_SHAPES = [
  "is not built",
  "is not in the app yet",
  "is coming soon",
  "is coming",
  "there is no ",
  "is not open",
  "does not exist yet",
];

// The sidebar labels are module routes, so they are the app's own page names.
const navLabels = Array.from(
  readIfPresent("lib/modules.ts").matchAll(/label:\s*"([^"]{3,40})"/g),
  (match) => match[1] ?? "",
).filter(Boolean);

type NotBuiltLine = {
  sentence: string;
  /** A row of a table, so its cells are one sentence and no single cell is one. */
  fromTable: boolean;
};

/**
 * Sentences that say a thing is missing. Lines inside a paragraph are joined,
 * because a sentence may wrap. A paragraph break stays a break. A fenced block
 * is not scanned. A table row is one sentence, so prose in a cell is read, and
 * a cell that only names a screen is not a sentence on its own.
 */
function notBuiltSentences(text: string): NotBuiltLine[] {
  const found: NotBuiltLine[] = [];
  const withoutFences = text.replace(/```[\s\S]*?```/g, "\n\n");
  const hasShape = (value: string) => {
    const lower = value.toLowerCase();
    return NOT_BUILT_SHAPES.some((shape) => lower.includes(shape));
  };

  for (const paragraph of withoutFences.split(/\n\s*\n/)) {
    const lines = paragraph.split("\n").map((line) => line.trim()).filter(Boolean);
    const prose: string[] = [];
    const flush = () => {
      if (prose.length === 0) return;
      for (const sentence of prose.join(" ").split(/(?<=[.!?])\s+/)) {
        if (hasShape(sentence)) found.push({ sentence: sentence.trim(), fromTable: false });
      }
      prose.length = 0;
    };
    for (const line of lines) {
      if (line.startsWith("|")) {
        flush();
        const row = line
          .split("|")
          .map((cell) => cell.trim())
          .filter(Boolean)
          .join(" ");
        if (hasShape(row)) found.push({ sentence: row, fromTable: true });
        continue;
      }
      prose.push(line);
    }
    flush();
  }
  return found;
}

/**
 * A live route or screen label the sentence names, or nothing. A sentence such
 * as "This step is not in the app yet" names nothing itself, so its subject is
 * the article's own page, and that page is the name it contradicts.
 */
function liveNameIn(
  sentence: string,
  article: { labels: readonly string[]; routes: readonly string[] },
): string | null {
  for (const token of sentence.split(/[\s,;:()[\]"']+/)) {
    const route = token.replace(/[.?!]+$/, "").toLowerCase();
    if (route.startsWith("/") && route.length > 1) {
      const live = pageRoutes.find((page) => page.toLowerCase() === route);
      if (live) return live;
    }
  }
  const names = [...article.labels, ...navLabels];
  for (const name of names) {
    const plural = name.endsWith("y")
      ? `${name.slice(0, -1)}ies`
      : name.endsWith("s")
        ? name
        : `${name}s`;
    const forms = [name, plural].map((form) => form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (new RegExp(`(^|[^A-Za-z])(${forms.join("|")})([^A-Za-z]|$)`, "i").test(sentence)) {
      return name;
    }
  }
  const pointsAtItself = /\b(this step|this page|this screen|this feature|it)\b/i.test(sentence);
  if (!pointsAtItself) return null;
  const own = article.routes.filter((route) => routeExists(route)).sort((a, b) => b.length - a.length);
  return own[0] ?? null;
}

let notBuiltChecked = 0;
const usedExemptions = new Set<number>();
for (const article of ARTICLES) {
  const path = `${article.topic}/${article.slug}`;
  const where = `article "${path}"`;
  const text = [
    article.answer,
    ...article.steps.flatMap((step) => [step.text, step.see ?? ""]),
    ...article.ifThisDoesNotWork,
    article.whatHappensNext,
    article.notBuilt ?? "",
  ].join("\n");

  for (const { sentence } of notBuiltSentences(text)) {
    notBuiltChecked += 1;
    const live = liveNameIn(sentence, article);
    if (!live) continue;
    const exempt = INTENTIONAL_NOT_BUILT.findIndex(
      (entry) => entry.article === path && sentence.includes(entry.match),
    );
    if (exempt >= 0) {
      usedExemptions.add(exempt);
      continue;
    }
    problems.push(
      `${where}: "${sentence}" tells the client a thing is missing, but the app has ${live}`,
    );
  }
}

for (const [index, entry] of INTENTIONAL_NOT_BUILT.entries()) {
  if (!usedExemptions.has(index)) {
    problems.push(
      `the not-built exemption for "${entry.article}" with "${entry.match}" matches no sentence; delete it`,
    );
  }
  if (entry.reason.trim().length < 20) {
    problems.push(`the not-built exemption for "${entry.article}" has no real reason`);
  }
}

// The admin help is a second, separate set. It is checked here so an admin
// article cannot name a route or a label the staff app lost, and so a client
// address cannot reach an admin article or the other way round: a link under an
// admin article is resolved against the admin articles only.
let adminRouteCount = 0;
let adminLabelCount = 0;
let adminLinkCount = 0;
let adminNotBuiltChecked = 0;
let adminShotCount = 0;
const adminSeenPaths = new Set<string>();
const adminUsedExemptions = new Set<number>();

for (const article of ADMIN_ARTICLES) {
  const path = `${article.topic}/${article.slug}`;
  const where = `admin article "${path}"`;
  const href = adminArticleHref(article);

  if (adminSeenPaths.has(path)) problems.push(`${where}: the address is used twice`);
  adminSeenPaths.add(path);
  if (ARTICLES.some((entry) => `${entry.topic}/${entry.slug}` === path)) {
    problems.push(`${where}: the client help uses the same path`);
  }

  if (!ADMIN_TOPICS.some((topic) => topic.id === article.topic)) {
    problems.push(`${where}: the topic "${article.topic}" is not in ADMIN_TOPICS`);
  }
  if (!article.title.trim()) problems.push(`${where}: no title`);
  if (article.answer.trim().length < 20) problems.push(`${where}: the answer is missing or too short`);
  if (article.steps.length === 0) problems.push(`${where}: no steps, so the article gives no action`);
  if (article.steps.length === 1) problems.push(`${where}: one step is not a sequence`);
  if (!article.source.trim()) problems.push(`${where}: no source line`);
  if (!article.whatHappensNext.trim()) problems.push(`${where}: no "What happens next" line`);

  adminRouteCount += 1;
  if (!href.startsWith("/admin/help/")) {
    problems.push(`${where}: its own address ${href} is not under /admin/help`);
  }
  if (!routeExists(href)) problems.push(`${where}: its own address ${href} is not in the app`);

  for (const step of article.steps) {
    if (!step.text.trim()) problems.push(`${where}: a step has no text`);
    if (hasEmDash(step.text)) problems.push(`${where}: a step contains an em-dash`);
  }

  for (const line of [
    article.answer,
    ...article.steps.map((step) => `${step.text} ${step.see ?? ""}`),
    ...article.ifThisDoesNotWork,
    article.whatHappensNext,
    article.notBuilt ?? "",
  ]) {
    if (hasEmDash(line)) problems.push(`${where}: an em-dash is in the copy`);
    for (const link of linksIn(line)) {
      adminLinkCount += 1;
      const target = getAdminArticleByPath(link);
      if (!target) {
        problems.push(`${where}: the link [[${link}]] does not exist in the admin help`);
      } else if (!routeExists(adminArticleHref(target))) {
        problems.push(`${where}: the link [[${link}]] points at a page that does not exist`);
      }
    }
  }

  for (const route of article.routes) {
    adminRouteCount += 1;
    if (!route.startsWith("/admin")) {
      problems.push(`${where}: the route ${route} is not an admin route`);
    }
    if (!routeExists(route)) problems.push(`${where}: the route ${route} is not in the app`);
  }

  for (const label of article.labels) {
    adminLabelCount += 1;
    if (!labelExists(label)) problems.push(`${where}: the label "${label}" is not in the app`);
  }

  for (const related of article.related) {
    const target = getAdminArticleByPath(related);
    if (!target) {
      problems.push(`${where}: the related article "${related}" does not exist in the admin help`);
    } else if (!routeExists(adminArticleHref(target))) {
      problems.push(`${where}: the related article "${related}" points at a page that does not exist`);
    }
  }
  if (article.related.length === 1) {
    problems.push(`${where}: one related article reads as filler; use two or three, or none`);
  }

  const text = [
    article.answer,
    ...article.steps.flatMap((step) => [step.text, step.see ?? ""]),
    ...article.ifThisDoesNotWork,
    article.whatHappensNext,
    article.notBuilt ?? "",
  ].join("\n");

  for (const { sentence } of notBuiltSentences(text)) {
    adminNotBuiltChecked += 1;
    const live = liveNameIn(sentence, article);
    if (!live) continue;
    const exempt = ADMIN_INTENTIONAL_NOT_BUILT.findIndex(
      (entry) => entry.article === path && sentence.includes(entry.match),
    );
    if (exempt >= 0) {
      adminUsedExemptions.add(exempt);
      continue;
    }
    problems.push(
      `${where}: "${sentence}" tells staff a thing is missing, but the app has ${live}`,
    );
  }
}

for (const [index, entry] of ADMIN_INTENTIONAL_NOT_BUILT.entries()) {
  if (!adminUsedExemptions.has(index)) {
    problems.push(
      `the admin not-built exemption for "${entry.article}" with "${entry.match}" matches no sentence; delete it`,
    );
  }
  if (entry.reason.trim().length < 20) {
    problems.push(`the admin not-built exemption for "${entry.article}" has no real reason`);
  }
}

for (const article of ADMIN_ARTICLES) {
  if (adminRecommendedTopics(article).length === 0) {
    problems.push(`${adminArticleHref(article)}: Recommended topics is empty`);
  }
  if (adminRecommendedTopics(article)[0]?.id !== article.topic) {
    problems.push(`${adminArticleHref(article)}: Recommended topics does not start with its own topic`);
  }
}

const adminOrder = adminArticleOrder();
for (const topic of ADMIN_TOPICS) {
  const inTopic = adminOrder.filter((article) => article.topic === topic.id);
  for (const [index, article] of inTopic.entries()) {
    const { previous, next, position, total } = adminArticleNeighbours(article);
    if (position !== index + 1 || total !== inTopic.length) {
      problems.push(`${adminArticleHref(article)}: its admin topic position or total is wrong`);
    }
    if (inTopic.length === 1 && (previous || next)) {
      problems.push(`${adminArticleHref(article)}: a one-article admin topic has a Previous or Next link`);
    }
    if (index === 0 && previous) {
      problems.push(`${adminArticleHref(article)}: the first admin article in its topic has a Previous link`);
    }
    if (index === inTopic.length - 1 && next) {
      problems.push(`${adminArticleHref(article)}: the last admin article in its topic has a Next link`);
    }
    if (index > 0 && !previous) {
      problems.push(`${adminArticleHref(article)}: a middle admin article in its topic has no Previous`);
    }
    if (index < inTopic.length - 1 && !next) {
      problems.push(`${adminArticleHref(article)}: a middle admin article in its topic has no Next`);
    }
    if (previous && previous.topic !== article.topic) {
      problems.push(`${adminArticleHref(article)}: its admin Previous comes from another topic`);
    }
    if (next && next.topic !== article.topic) {
      problems.push(`${adminArticleHref(article)}: its admin Next comes from another topic`);
    }
  }
}
for (const topic of ADMIN_TOPICS) {
  if (!adminFirstArticleHref(topic.id)) {
    problems.push(`the admin topic ${topic.id} has no article`);
  }
}

// The admin pictures follow the client rule: each step that names a picture
// needs both widths, in the article's own folder, named by its step. The count
// is kept apart from the client count so neither can hide the other.
for (const article of ADMIN_ARTICLES) {
  const path = `${article.topic}/${article.slug}`;
  const where = `admin article "${path}"`;
  if (!article.shots) continue;
  const folder = `/help/${article.topic}/${article.slug}/`;
  const widths = new Map<number, Set<number>>();

  for (const shot of article.shots) {
    adminShotCount += 1;
    const step = article.steps[shot.step - 1];
    if (!step) {
      problems.push(`${where}: a picture names step ${shot.step}, which the article does not have`);
    } else if (!step.text.trim()) {
      problems.push(`${where}: step ${shot.step} has a picture but no sentence`);
    }
    if (!shot.alt.trim()) problems.push(`${where}: ${shot.src} has no alt text`);
    if (shot.width !== 1440 && shot.width !== 390) {
      problems.push(`${where}: ${shot.src} is taken at ${shot.width} px; the sets are 1440 and 390`);
    }
    if (!shot.src.startsWith(folder)) {
      problems.push(`${where}: ${shot.src} is not in the article's own folder ${folder}`);
    }
    if (!shot.src.endsWith(`step-${shot.step}-${shot.width}.png`)) {
      problems.push(`${where}: ${shot.src} is not named by its step and width`);
    }
    if (!existsSync(join("public", shot.src.replace(/^\//, "")))) {
      problems.push(`${where}: the picture ${shot.src} does not exist`);
    }
    const steps = widths.get(shot.step) ?? new Set<number>();
    steps.add(shot.width);
    widths.set(shot.step, steps);
  }

  for (let step = 1; step <= article.steps.length; step += 1) {
    const set = widths.get(step);
    if (!set) {
      problems.push(`${where}: step ${step} has no picture`);
      continue;
    }
    for (const width of [1440, 390]) {
      if (!set.has(width)) problems.push(`${where}: step ${step} has no picture at ${width} px`);
    }
  }
}

for (const page of [
  "app/(admin)/admin/help/page.tsx",
  "app/(admin)/admin/help/[...slug]/page.tsx",
]) {
  const source = readIfPresent(page);
  if (!source) {
    problems.push(`an admin help page is missing: ${page}`);
    continue;
  }
  if (!source.includes("PageHeader")) problems.push(`an admin help page lost the header: ${page}`);
  if (!source.includes("HelpFrame")) problems.push(`an admin help page is not in the help frame: ${page}`);
  if (page.endsWith("[...slug]/page.tsx")) {
    if (!source.includes("<HelpArticleNav")) {
      problems.push(`an admin article page does not use the shared Previous and Next row: ${page}`);
    }
    if (/rel="(prev|next)"/.test(source)) {
      problems.push(`an admin article page builds its own Previous and Next links: ${page}`);
    }
  }
  if (/support\/guides/.test(source)) {
    problems.push(`an admin help page names a client address: ${page}`);
  }
}

// A picture set under an admin article needs the step player that shows it.
const adminArticlePage = readIfPresent("app/(admin)/admin/help/[...slug]/page.tsx");
if (adminArticlePage && !adminArticlePage.includes("HelpStepPlayer")) {
  problems.push("the admin article page does not show the step player");
}

// The admin shell holds one Help link, and it stays inside the admin app.
const adminShell = readIfPresent("components/admin/AdminShell.tsx");
if (!adminShell) {
  problems.push("the admin shell is missing: components/admin/AdminShell.tsx");
} else {
  if (!adminShell.includes('href: "/admin/help", label: "Help"')) {
    problems.push("the admin shell has no Help link to /admin/help");
  }
  if (adminShell.includes("/support/guides")) {
    problems.push("the admin shell links to the client help, which a staff session cannot open");
  }
}

// A picture under an article is a real screenshot from the app. The check fails
// when an article names a file that is not there, when a step has no sentence to
// pair with its picture, and when one width of the set is missing.
let shotCount = 0;
for (const article of ARTICLES) {
  const path = `${article.topic}/${article.slug}`;
  const where = `article "${path}"`;
  if (!article.shots) continue;
  const folder = `/help/${article.topic}/${article.slug}/`;
  const widths = new Map<number, Set<number>>();

  for (const shot of article.shots) {
    shotCount += 1;
    const step = article.steps[shot.step - 1];
    if (!step) {
      problems.push(`${where}: a screenshot names step ${shot.step}, which the article does not have`);
    } else if (!step.text.trim()) {
      problems.push(`${where}: step ${shot.step} has a picture but no sentence`);
    }
    if (!shot.alt.trim()) problems.push(`${where}: ${shot.src} has no alt text`);
    if (shot.width !== 1440 && shot.width !== 390) {
      problems.push(`${where}: ${shot.src} is taken at ${shot.width} px; the sets are 1440 and 390`);
    }
    if (!shot.src.startsWith(folder)) {
      problems.push(`${where}: ${shot.src} is not in the article's own folder ${folder}`);
    }
    if (!shot.src.endsWith(`step-${shot.step}-${shot.width}.png`)) {
      problems.push(`${where}: ${shot.src} is not named by its step and width`);
    }
    if (!existsSync(join("public", shot.src.replace(/^\//, "")))) {
      problems.push(`${where}: the picture ${shot.src} does not exist`);
    }
    const steps = widths.get(shot.step) ?? new Set<number>();
    steps.add(shot.width);
    widths.set(shot.step, steps);
  }

  for (let step = 1; step <= article.steps.length; step += 1) {
    const set = widths.get(step);
    if (!set) {
      problems.push(`${where}: step ${step} has no picture`);
      continue;
    }
    for (const width of [1440, 390]) {
      if (!set.has(width)) problems.push(`${where}: step ${step} has no picture at ${width} px`);
    }
  }
}

const stepPlayer = readIfPresent("features/help/components/HelpStepPlayer.tsx");
if (!stepPlayer) {
  problems.push("the step player is missing: features/help/components/HelpStepPlayer.tsx");
} else {
  if (!stepPlayer.includes("Screenshot taken at")) {
    problems.push("the step player does not state the width of the picture in words");
  }
  if (!stepPlayer.includes("min-h-11")) {
    problems.push("a step player control is smaller than 44 px on a phone");
  }
  if (!stepPlayer.includes("All the steps in words")) {
    problems.push("the step player has no plain list of the steps");
  }
}
// One frame and two columns. The pages bring the shared page bar, and the frame
// holds the search and the tree beside the article. A change that drops either
// half leaves the reader without the header or without the tree.
function readIfPresent(file: string): string {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

const helpFrame = readIfPresent("features/help/components/HelpFrame.tsx");
if (!helpFrame) {
  problems.push("the help frame is missing: features/help/components/HelpFrame.tsx");
} else {
  if (!helpFrame.includes("18rem_1px_minmax(0,1fr)")) {
    problems.push("the help frame no longer holds the tree beside the article in two columns");
  }
  // One hairline separates the columns at a width where they sit side by side.
  // A stacked layout gets no vertical line, because it points at nothing.
  if (!helpFrame.includes("bg-hairline")) {
    problems.push("the help columns have no separator at a wide width");
  }
  if (!helpFrame.includes('className="hidden min-[56.25rem]:block')) {
    problems.push("the help separator is drawn at a width where the columns stack");
  }
  if (!helpFrame.includes("min-h-[calc(100dvh")) {
    problems.push("the help columns do not fill the space under the page bar");
  }
  // The sticky box is the grid item, because a nav inside a content-height grid
  // item has nothing to travel in. Its own scroll keeps the last topic reachable.
  if (!helpFrame.includes("min-[56.25rem]:sticky") || !helpFrame.includes("top-[var(--help-bar)]")) {
    problems.push("the help tree is not sticky under the page bar");
  }
  if (!helpFrame.includes("overflow-y-auto") || !helpFrame.includes("max-h-[calc(100dvh")) {
    problems.push("the help tree has no scroll of its own, so its last topic can be out of reach");
  }
}

const helpPanel = readIfPresent("features/help/components/HelpPanel.tsx");
if (!helpPanel) {
  problems.push("the help panel is missing: features/help/components/HelpPanel.tsx");
} else {
  if (!helpPanel.includes('aria-label="Help"')) {
    problems.push("the help search and tree are not inside a navigation labelled Help");
  }
  if (!helpPanel.includes("aria-expanded")) {
    problems.push("the Topics button on a phone has no aria-expanded state");
  }
  if (!helpPanel.includes("onNavigate") || !helpPanel.includes("HelpSearch")) {
    problems.push("the search is no longer in the left column above the tree");
  }
}

for (const page of [
  "app/(client)/support/guides/page.tsx",
  "app/(client)/support/guides/[...slug]/page.tsx",
]) {
  const source = readIfPresent(page);
  if (!source) {
    problems.push(`a help page is missing: ${page}`);
    continue;
  }
  if (!source.includes("PageHeader")) {
    problems.push(`a help page lost the shared header: ${page}`);
  }
  if (!source.includes("HelpFrame")) {
    problems.push(`a help page is not in the help frame: ${page}`);
  }
}

if (readIfPresent("features/help/components/HelpShell.tsx")) {
  problems.push("the old help shell is back; the frame replaces it");
}

// One h1 on an article page, and it is the article title. A title in the page
// bar would print the name twice and leave two h1 headings.
const articlePage = readIfPresent("app/(client)/support/guides/[...slug]/page.tsx");
if (articlePage) {
  if (/<PageHeader[^>]*\stitle=/.test(articlePage)) {
    problems.push("the article page bar names the article; the page bar takes the section only");
  }
  if (!articlePage.includes("<h1")) {
    problems.push("the article page has no h1 for the article title");
  }
}

const landingPage = readIfPresent("app/(client)/support/guides/page.tsx");
if (landingPage && landingPage.includes("Not written yet")) {
  problems.push("the landing page shows a topic with no article; a dead card must not appear");
}
if (landingPage && !landingPage.includes("scroll-mt")) {
  problems.push("a topic jump on the landing page can land under the sticky page bar");
}

// A topic opens and closes on its own, the reader's topic opens on arrival, and
// a topic the reader closed stays closed while they move between articles.
const helpTree = readIfPresent("features/help/components/HelpTree.tsx");
if (!helpTree) {
  problems.push("the help tree is missing: features/help/components/HelpTree.tsx");
} else {
  if (!helpTree.includes("help-topic-")) {
    problems.push("a help topic has no open and close button");
  }
  if (!helpTree.includes("OPEN_TOPICS_KEY")) {
    problems.push("a closed help topic is not kept closed for the visit");
  }
  if (!helpTree.includes("place.topic")) {
    problems.push("the help tree does not open the topic that holds the article");
  }
  if (!/aria-current=\{isActive/.test(helpTree)) {
    problems.push("the current article has no aria-current, so the mark is colour or weight alone");
  }
  // The current article is marked by weight only. A bar or a border on it turns
  // the label into a boxed object, which the owner did not want.
  if (/w-0\.5|border-l-accent|border-accent\b/.test(helpTree)) {
    problems.push("the current article carries a bar or a border; weight alone must mark it");
  }
  // A closed topic must add no height. The old tree kept `space-y-4` between
  // topics, and that gap stayed under a closed branch as a hole.
  if (/space-y-[2-9]/.test(helpTree)) {
    problems.push("a closed help topic keeps reserved height; the tree uses one row rhythm");
  }
  if (!/hidden=\{!isTopicOpen\}/.test(helpTree)) {
    problems.push("a closed help topic keeps its items in the layout");
  }
  if (!helpTree.includes("aria-current={holdsActive")) {
    problems.push("the topic that holds the article has no screen reader mark");
  }
  // A section with one article owns no second level. Its single article is one
  // row, so the reader does not press a label that only repeats itself.
  if (!helpTree.includes("section.articles.length === 1")) {
    problems.push("a section with one article keeps a second level");
  }
  // A branch that closes above the reader takes its height away, so the pressed
  // row must be put back on the same screen line.
  if (!helpTree.includes("scrollParent") || !helpTree.includes("scrollTop +=")) {
    problems.push("closing a branch above the reader moves the scroll");
  }
  if (
    !helpTree.includes('data-help-line="section"') ||
    !helpTree.includes('data-help-line="article"') ||
    !helpTree.includes("border-l border-hairline") ||
    !helpTree.includes("data-help-tick")
  ) {
    problems.push("the tree must give leaf subtopics and nested articles separate connector lines");
  }
  if (!helpTree.includes("section.articles.length === 0")) {
    problems.push("a section with no articles leaves a hole instead of a tick on the line");
  }
  // Only article links and empty subtopics draw ticks.
  if ((helpTree.match(/data-help-tick/g) ?? []).length !== 2) {
    problems.push("a section toggle draws a tick; the toggle must take the tick's place");
  }
}

// The right rail: sticky, and it holds Related once.
if (articlePage) {
  if (!articlePage.includes("HelpRail")) {
    problems.push("the help article has no right rail");
  }
  if (articlePage.includes('aria-labelledby="help-related"')) {
    problems.push("Related prints twice: it stayed at the foot of the article");
  }
  if (!articlePage.includes("HelpStepPlayer")) {
    problems.push("the article page does not show the step player");
  }
  if (!articlePage.includes("<HelpArticleNav")) {
    problems.push("the article page does not use the shared Previous and Next row");
  }
  if (/rel="(prev|next)"/.test(articlePage)) {
    problems.push("the article page builds its own Previous and Next links; use HelpArticleNav");
  }
}

const helpArticleNav = readIfPresent("features/help/components/HelpArticleNav.tsx");
if (!helpArticleNav) {
  problems.push("the help article navigation is missing: features/help/components/HelpArticleNav.tsx");
} else {
  for (const required of [
    'rel="prev"',
    'rel="next"',
    "Previous: ",
    "Next: ",
    "Step {step} of {total}",
    "min-h-11",
    "rounded-control",
    "flex-col",
    "w-full",
    "min-[30rem]:flex-row",
  ]) {
    if (!helpArticleNav.includes(required)) {
      problems.push(`the help article navigation is missing ${required}`);
    }
  }
  if (helpArticleNav.includes("shadow")) {
    problems.push("the help article navigation has a shadow");
  }
}

const helpRail = readIfPresent("features/help/components/HelpRail.tsx");
if (!helpRail) {
  problems.push("the help rail is missing: features/help/components/HelpRail.tsx");
} else if (!helpRail.includes("Recommended topics")) {
  problems.push("the help rail has no Recommended topics section");
}

// Recommended topics come from the tree, and every article gets some.
for (const article of ARTICLES) {
  const picks = recommendedTopics(article);
  if (picks.length === 0) {
    problems.push(`${articleHref(article)}: Recommended topics is empty`);
  }
  for (const topic of picks) {
    if (!TOPICS.some((entry) => entry.id === topic.id) || !firstArticleHref(topic.id)) {
      problems.push(`${articleHref(article)}: Recommended topics names a topic that is not in the tree`);
    }
  }
}

// The article's own topic comes first, then the topics its Related entries
// point into, then the next topics in the tree.
for (const article of ARTICLES) {
  const picks = recommendedTopics(article);
  if (picks[0]?.id !== article.topic) {
    problems.push(`${articleHref(article)}: Recommended topics does not start with the article's own topic`);
  }
}

// Each topic walks its own articles in tree order: the first has no Previous,
// the last has no Next, and a one-article topic has neither.
const order = articleOrder();
for (const topic of TOPICS) {
  const inTopic = order.filter((article) => article.topic === topic.id);
  for (const [index, article] of inTopic.entries()) {
    const { previous, next, position, total } = articleNeighbours(article);
    if (position !== index + 1 || total !== inTopic.length) {
      problems.push(`${articleHref(article)}: its topic position or total is wrong`);
    }
    if (inTopic.length === 1 && (previous || next)) {
      problems.push(`${articleHref(article)}: a one-article topic has a Previous or Next link`);
    }
    if (index === 0 && previous) {
      problems.push(`${articleHref(article)}: the first article in its topic has a Previous link`);
    }
    if (index === inTopic.length - 1 && next) {
      problems.push(`${articleHref(article)}: the last article in its topic has a Next link`);
    }
    if (index > 0 && !previous) {
      problems.push(`${articleHref(article)}: a middle article in its topic has no Previous`);
    }
    if (index < inTopic.length - 1 && !next) {
      problems.push(`${articleHref(article)}: a middle article in its topic has no Next`);
    }
    if (previous && previous.topic !== article.topic) {
      problems.push(`${articleHref(article)}: its Previous comes from another topic`);
    }
    if (next && next.topic !== article.topic) {
      problems.push(`${articleHref(article)}: its Next comes from another topic`);
    }
  }
}


// `/help` was removed. Any app link or address that still names it is dead.
for (const file of appSource.split("\n")) {
  if (/["'`]\/help(["'`/?#])/.test(file)) {
    problems.push(`the app still names /help: ${file.trim().slice(0, 120)}`);
  }
}

if (problems.length > 0) {
  process.stdout.write(`check:help failed with ${problems.length} problem(s):\n`);
  for (const problem of problems) process.stdout.write(`  ${problem}\n`);
  process.exit(1);
}

process.stdout.write(
  `check:help passed: ${ARTICLES.length} article(s), ${TOPICS.length} topic(s), ${routeCount} address(es), ${labelCount} label(s), ${linkCount} cross-link(s), ${shotCount} picture(s).\n`,
);
process.stdout.write(
  `  stale-line guard: ${notBuiltChecked} not-built sentence(s) read, ${usedExemptions.size} of ${INTENTIONAL_NOT_BUILT.length} exemption(s) used.\n`,
);
process.stdout.write(
  `  admin help: ${ADMIN_ARTICLES.length} article(s), ${ADMIN_TOPICS.length} topic(s), ${adminRouteCount} address(es), ${adminLabelCount} label(s), ${adminLinkCount} cross-link(s), ${adminShotCount} picture(s).\n`,
);
process.stdout.write(
  `  admin stale-line guard: ${adminNotBuiltChecked} not-built sentence(s) read, ${adminUsedExemptions.size} of ${ADMIN_INTENTIONAL_NOT_BUILT.length} exemption(s) used.\n`,
);
for (const article of ADMIN_ARTICLES) {
  process.stdout.write(`  ${adminArticleHref(article)}\n`);
}
for (const article of ARTICLES) {
  process.stdout.write(`  ${articleHref(article)}\n`);
}
