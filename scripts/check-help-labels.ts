/**
 * Proves that every label a help article names is on a screen the article
 * points at. One request per route, reused by every article that names it.
 *
 * What it can say: the label text is in the markup of that screen, or in the
 * code that renders that screen. What it cannot say: that the reader sees the
 * label in this state, that a dialog or a toast opens, or that the steps are in
 * the right order. A label behind an action is reported as "shown after an
 * action", never as proof.
 *
 * Run with the dev server on 3133 and two passwords in the environment:
 *   CHECK_LABELS_CLIENT_PASSWORD, CHECK_LABELS_ADMIN_PASSWORD
 * It skips with one clear line when the server is down or a password is missing.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ADMIN_ARTICLES, adminArticleHref } from "../lib/admin-guides-content";
import { ARTICLES, articleHref, type HelpArticle } from "../lib/guides-content";

const BASE = process.env.CHECK_LABELS_BASE ?? "http://localhost:3133";
const CLIENT_EMAIL = "client.test@pr-axis.dev";
const ADMIN_EMAIL = "admin.test@pr-axis.dev";
const MAX_DYNAMIC = 2;
const MAX_PAGES = 90;

function readEnvFile(): Record<string, string> {
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue;
    return Object.fromEntries(
      readFileSync(file, "utf8")
        .split(/\r?\n/)
        .filter((line) => line.includes("=") && !line.trim().startsWith("#"))
        .map((line) => {
          const at = line.indexOf("=");
          return [line.slice(0, at).trim(), line.slice(at + 1).trim().replace(/^["']|["']$/g, "")];
        }),
    );
  }
  return {};
}

const env = readEnvFile();
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const clientPassword = process.env.CHECK_LABELS_CLIENT_PASSWORD;
const adminPassword = process.env.CHECK_LABELS_ADMIN_PASSWORD;

function skip(reason: string): never {
  process.stdout.write(`check:labels skipped: ${reason}\n`);
  process.exit(0);
}

async function reachable(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${BASE}/login`, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

if (!supabaseUrl) skip("no Supabase URL in .env.local");
if (!clientPassword || !adminPassword) {
  skip("set CHECK_LABELS_CLIENT_PASSWORD and CHECK_LABELS_ADMIN_PASSWORD to load the signed-in screens");
}
if (!(await reachable())) {
  skip(`the dev server at ${BASE} is not reachable; start it on 3133 and run this again`);
}

const projectRef = new URL(supabaseUrl as string).hostname.split(".")[0];

async function signIn(email: string, password: string): Promise<string> {
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey as string, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`${email}: sign-in failed with ${res.status}`);
  const session = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    token_type: string;
    expires_in: number;
    expires_at: number;
    user: unknown;
  };
  const payload = JSON.stringify({
    access_token: session.access_token,
    token_type: session.token_type,
    expires_in: session.expires_in,
    expires_at: session.expires_at,
    refresh_token: session.refresh_token,
    user: session.user,
  });
  const value = Buffer.from(payload)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `sb-${projectRef}-auth-token=base64-${value}`;
}

const cookies = {
  client: await signIn(CLIENT_EMAIL, clientPassword),
  admin: await signIn(ADMIN_EMAIL, adminPassword),
};

const pages = new Map<string, string>();
let loadedRoutes = 0;

async function page(route: string, who: "client" | "admin"): Promise<string | null> {
  const cached = pages.get(route);
  if (cached !== undefined) return cached;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${BASE}${route}`, {
      headers: { cookie: cookies[who] },
      redirect: "manual",
      signal: controller.signal,
    });
    if (res.status !== 200) return null;
    const html = await res.text();
    pages.set(route, html);
    loadedRoutes += 1;
    return html;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));
}

/** One level of same-page tabs, so a tab label the page links to still counts. */
function tabRoutes(route: string, html: string): string[] {
  const base = route.split("?")[0];
  const found = new Set<string>();
  for (const match of html.matchAll(/href="(\/[^"#]*\?[^"]*)"/g)) {
    const href = (match[1] ?? "").replace(/&amp;/g, "&");
    if (href.split("?")[0] === base) found.add(href);
    if (found.size >= 8) break;
  }
  return [...found];
}

/** A route with an id in it, resolved from the links of the page above it. */
function dynamicRoutes(route: string, parentHtml: string): string[] {
  const at = route.indexOf("[");
  if (at < 0) return [route];
  const prefix = route.slice(0, at);
  const depth = route.split("/").filter(Boolean).length;
  const found: string[] = [];
  for (const match of parentHtml.matchAll(/href="(\/[^"#?]*)/g)) {
    const href = (match[1] ?? "").replace(/&amp;/g, "&");
    if (!href.startsWith(prefix)) continue;
    if (href.split("/").filter(Boolean).length !== depth) continue;
    if (href.includes("[")) continue;
    const built = route.replace(/\[[^\]]+\]/g, (_, __, offset: number) => {
      const index = route.slice(0, offset).split("/").filter(Boolean).length;
      return href.split("/").filter(Boolean)[index] ?? "";
    });
    if (!found.includes(built)) found.push(built);
    if (found.length >= MAX_DYNAMIC) break;
  }
  return found.length > 0 ? found : [route];
}

function walk(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...walk(path));
    else if (path.endsWith(".tsx") || path.endsWith(".ts")) found.push(path);
  }
  return found;
}

const allFiles = walk("app").concat(walk("components"), walk("features"));

/**
 * The code that renders one route: its page files, then the shared components
 * and feature files they import, one level deep. A dialog, a toast or a later
 * wizard step lives here, not in the first markup.
 */
function routeCode(route: string): string {
  const clean = route.split("?")[0] ?? route;
  // The page for a route can sit in app/, app/(client) or app/(admin), so the
  // directory is the one that holds the route's own page file.
  const wanted = `${clean.replace(/\/$/, "")}/page.tsx`;
  const pageFiles = allFiles.filter((file) => {
    const normalized = `/${file.split("\\").join("/").replace(/^app/, "")}`;
    return normalized.endsWith(wanted);
  });
  const dirs = new Set(
    pageFiles.map((file) => file.split("\\").join("/").replace(/\/page\.tsx$/, "")),
  );
  if (dirs.size === 0) {
    const group = clean.startsWith("/admin") ? "app/(admin)" : "app/(client)";
    dirs.add(`${group}${clean}`.replace(/\/$/, ""));
  }
  const own = allFiles.filter((file) => {
    const normalized = file.split("\\").join("/");
    return [...dirs].some((dir) => normalized.startsWith(dir));
  });
  const imports = new Set<string>();
  let level = [...own];
  // Four levels, because a page shows a card that opens a dialog that holds the copy.
  for (let depth = 0; depth < 4; depth += 1) {
    const next: string[] = [];
    for (const file of level) {
      for (const match of readFileSync(file, "utf8").matchAll(/from "((?:@\/(?:components|features|lib)\/|\.\.?\/)[^"]+)"/g)) {
        const raw = match[1] ?? "";
        const spec = raw.startsWith("@/")
          ? raw.replace("@/", "")
          : join(file.split(/[\\/]/).slice(0, -1).join("/"), raw).split("\\").join("/");
        for (const candidate of [`${spec}.tsx`, `${spec}.ts`, `${spec}/index.tsx`]) {
          if (existsSync(candidate) && !imports.has(candidate) && !own.includes(candidate)) {
            imports.add(candidate);
            next.push(candidate);
          }
        }
      }
    }
    level = next;
  }
  const text = [...own, ...imports].map((file) => readFileSync(file, "utf8")).join("\n");
  if (process.env.CHECK_LABELS_DEBUG) {
    process.stderr.write(`[debug] ${route}: ${own.length} own, ${imports.size} imports, Save company=${text.includes("Save company")}\n`);
  }
  return text;
}

type Failure = { article: string; label: string; where: string };
type BehindAction = { article: string; label: string };

const failures: Failure[] = [];
const behindAction: BehindAction[] = [];
const missingRoutes: string[] = [];
const noRoute: string[] = [];
let articlesChecked = 0;
let labelsChecked = 0;

function linkedRoutes(article: HelpArticle, articles: readonly HelpArticle[]) {
  const paths = new Set(article.related);
  for (const line of [
    article.answer,
    ...article.steps.map((step) => step.text),
    ...article.ifThisDoesNotWork,
    article.whatHappensNext,
  ]) {
    for (const match of line.matchAll(/\[\[([^\]]+)\]\]/g)) if (match[1]) paths.add(match[1]);
  }
  const found: string[] = [];
  for (const path of paths) {
    const target = articles.find((entry) => `${entry.topic}/${entry.slug}` === path);
    if (target) found.push(...target.routes);
  }
  return found.filter((route) => route.startsWith("/"));
}

async function markupFor(routes: string[], who: "client" | "admin"): Promise<string> {
  const held: string[] = [];
  const queue = [...routes];
  const visited = new Set<string>();
  while (queue.length > 0) {
    if (loadedRoutes >= MAX_PAGES) break;
    const route = queue.shift() as string;
    if (visited.has(route)) continue;
    visited.add(route);
    if (route.includes("[")) {
      const at = route.indexOf("[");
      const parent = route.slice(0, at);
      const parentHtml = await page(parent, who);
      if (parentHtml === null) {
        if (!missingRoutes.includes(`${parent} (${who})`)) missingRoutes.push(`${parent} (${who})`);
        continue;
      }
      for (const resolved of dynamicRoutes(route, decodeEntities(parentHtml))) {
        if (!visited.has(resolved)) queue.push(resolved);
      }
      continue;
    }
    const html = await page(route, who);
    if (html === null) {
      if (!missingRoutes.includes(`${route} (${who})`)) missingRoutes.push(`${route} (${who})`);
      continue;
    }
    held.push(decodeEntities(html));
    for (const tab of tabRoutes(route, html)) {
      if (!visited.has(tab)) queue.push(tab);
    }
  }
  return held.join("\n");
}

async function checkSet(
  articles: readonly HelpArticle[],
  who: "client" | "admin",
  href: (article: HelpArticle) => string,
  fileName: string,
) {
  for (const article of articles) {
    const routes = [...new Set(article.routes.filter((route) => route.startsWith("/")))];
    if (routes.length === 0) {
      noRoute.push(href(article));
      continue;
    }
    articlesChecked += 1;
    const markup = await markupFor(routes, who);
    if (process.env.CHECK_LABELS_DEBUG) {
      process.stderr.write(`[debug] article ${href(article)} routes ${JSON.stringify(routes)}\n`);
    }
    const code = routes.map(routeCode).join("\n");
    for (const label of article.labels) {
      labelsChecked += 1;
      if (markup.includes(label)) continue;
      if (code.includes(label)) {
        behindAction.push({ article: href(article), label });
        continue;
      }
      failures.push({ article: href(article), label, where: routes.join(", ") });
    }
  }
}

await checkSet(ARTICLES, "client", articleHref, "lib/guides-content.ts");
await checkSet(ADMIN_ARTICLES, "admin", adminArticleHref, "lib/admin-guides-content.ts");

process.stdout.write(
  `check:labels: ${articlesChecked} article(s), ${labelsChecked} label(s), ${loadedRoutes} route(s) loaded once each.\n`,
);
process.stdout.write(
  "  A label found in the markup counts as present. A label found only in the page's own components is counted as shown after an action, or in another state, so it is not proven visible. This check does not prove the step order.\n",
);
if (behindAction.length > 0) {
  process.stdout.write(`  Shown after an action, or in another state: ${behindAction.length} label(s).\n`);
}
if (noRoute.length > 0) {
  process.stdout.write(
    `  No route reaches the screen of ${noRoute.length} article(s), so they are not checked: ${noRoute.join(", ")}\n`,
  );
}
if (missingRoutes.length > 0) {
  process.stdout.write(`  Routes that did not load: ${[...new Set(missingRoutes)].join(", ")}\n`);
}

if (failures.length > 0) {
  process.stdout.write(`check:labels failed with ${failures.length} missing label(s):\n`);
  for (const failure of failures) {
    process.stdout.write(
      `  ${failure.article}: the label "${failure.label}" is not on ${failure.where}\n`,
    );
  }
  process.exit(1);
}

process.stdout.write("check:labels passed: every label is on a screen its article names.\n");
