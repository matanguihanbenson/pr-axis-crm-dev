import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ARTICLES,
  TOPICS,
  articleHref,
  articleNeighbours,
  articleOrder,
} from "@/lib/guides-content";
import {
  ADMIN_ARTICLES,
  ADMIN_TOPICS,
  adminArticleHref,
  adminArticleNeighbours,
  adminArticleOrder,
} from "@/lib/admin-guides-content";
import { HelpArticleNav } from "@/features/help/components/HelpArticleNav";

test("every topic walks its own tree order from first to last", () => {
  const order = articleOrder();
  for (const topic of TOPICS) {
    const inTopic = order.filter((article) => article.topic === topic.id);
    if (inTopic.length === 0) continue;
    for (const [index, article] of inTopic.entries()) {
      const neighbours = articleNeighbours(article);
      assert.equal(neighbours.position, index + 1);
      assert.equal(neighbours.total, inTopic.length);
      assert.equal(
        neighbours.previous ? `${neighbours.previous.topic}/${neighbours.previous.slug}` : undefined,
        index > 0 ? `${inTopic[index - 1].topic}/${inTopic[index - 1].slug}` : undefined,
      );
      assert.equal(
        neighbours.next ? `${neighbours.next.topic}/${neighbours.next.slug}` : undefined,
        index < inTopic.length - 1
          ? `${inTopic[index + 1].topic}/${inTopic[index + 1].slug}`
          : undefined,
      );
      if (neighbours.previous) assert.equal(neighbours.previous.topic, topic.id);
      if (neighbours.next) assert.equal(neighbours.next.topic, topic.id);
    }
  }
});

test("the first, middle and last article in a topic get the right neighbours", () => {
  const leads = articleOrder().filter((article) => article.topic === "leads");
  assert.equal(leads.length, 6);
  const first = leads[0];
  const middle = leads[2];
  const last = leads[leads.length - 1];

  const firstNav = articleNeighbours(first);
  assert.equal(firstNav.previous, undefined);
  assert.equal(firstNav.next?.slug, leads[1].slug);
  assert.equal(firstNav.position, 1);
  assert.equal(firstNav.total, leads.length);

  const middleNav = articleNeighbours(middle);
  assert.equal(middleNav.previous?.slug, leads[1].slug);
  assert.equal(middleNav.next?.slug, leads[3].slug);
  assert.equal(middleNav.position, 3);
  assert.equal(middleNav.total, leads.length);

  const lastNav = articleNeighbours(last);
  assert.equal(lastNav.previous?.slug, leads[leads.length - 2].slug);
  assert.equal(lastNav.next, undefined);
  assert.equal(lastNav.position, leads.length);
  assert.equal(lastNav.total, leads.length);
});

test("a one-article topic shows neither Previous nor Next", () => {
  const reportArticles = articleOrder().filter((article) => article.topic === "reports");
  assert.equal(reportArticles.length, 1);
  const report = ARTICLES.find((article) => article.topic === "reports");
  assert.ok(report);
  const neighbours = articleNeighbours(report);
  assert.equal(neighbours.previous, undefined);
  assert.equal(neighbours.next, undefined);
  assert.equal(neighbours.total, 1);
  const html = renderToStaticMarkup(
    createElement(HelpArticleNav, {
      previous: neighbours.previous,
      next: neighbours.next,
      position: neighbours.position,
      total: neighbours.total,
      hrefForArticle: articleHref,
    }),
  );
  assert.equal(html, "");
});

test("admin help also stays inside its topic and one-article topics show no pager", () => {
  const order = adminArticleOrder();
  for (const topic of ADMIN_TOPICS) {
    const inTopic = order.filter((article) => article.topic === topic.id);
    for (const [index, article] of inTopic.entries()) {
      const neighbours = adminArticleNeighbours(article);
      assert.equal(neighbours.position, index + 1);
      assert.equal(neighbours.total, inTopic.length);
      assert.equal(
        neighbours.previous?.slug,
        index > 0 ? inTopic[index - 1].slug : undefined,
      );
      assert.equal(
        neighbours.next?.slug,
        index < inTopic.length - 1 ? inTopic[index + 1].slug : undefined,
      );
      if (neighbours.previous) assert.equal(neighbours.previous.topic, topic.id);
      if (neighbours.next) assert.equal(neighbours.next.topic, topic.id);
    }
    if (inTopic.length === 1) {
      const only = ADMIN_ARTICLES.find((article) => article.topic === topic.id);
      assert.ok(only);
      const neighbours = adminArticleNeighbours(only);
      assert.equal(neighbours.previous, undefined);
      assert.equal(neighbours.next, undefined);
      const html = renderToStaticMarkup(
        createElement(HelpArticleNav, {
          previous: neighbours.previous,
          next: neighbours.next,
          position: neighbours.position,
          total: neighbours.total,
          hrefForArticle: adminArticleHref,
        }),
      );
      assert.equal(html, "");
    }
  }
});

test("the pager renders named links with step numbers and never an empty press", () => {
  const leads = articleOrder().filter((article) => article.topic === "leads");
  const middle = leads[2];
  const middleNav = articleNeighbours(middle);
  const middleHtml = renderToStaticMarkup(
    createElement(HelpArticleNav, {
      previous: middleNav.previous,
      next: middleNav.next,
      position: middleNav.position,
      total: middleNav.total,
      hrefForArticle: articleHref,
    }),
  );
  assert.ok(middleHtml.includes('aria-label="Article order"'));
  assert.ok(middleHtml.includes('rel="prev"'));
  assert.ok(middleHtml.includes('rel="next"'));
  assert.ok(middleHtml.includes(`href="${articleHref(middleNav.previous)}"`));
  assert.ok(middleHtml.includes(`href="${articleHref(middleNav.next)}"`));
  assert.ok(middleHtml.includes(`Previous: ${middleNav.previous.title}`));
  assert.ok(middleHtml.includes(`Next: ${middleNav.next.title}`));
  assert.ok(middleHtml.includes(`Step ${middleNav.position - 1} of ${middleNav.total}`));
  assert.ok(middleHtml.includes(`Step ${middleNav.position + 1} of ${middleNav.total}`));

  const first = leads[0];
  const firstNav = articleNeighbours(first);
  const firstHtml = renderToStaticMarkup(
    createElement(HelpArticleNav, {
      previous: firstNav.previous,
      next: firstNav.next,
      position: firstNav.position,
      total: firstNav.total,
      hrefForArticle: articleHref,
    }),
  );
  assert.ok(firstHtml.includes('rel="next"'));
  assert.ok(!firstHtml.includes('rel="prev"'));
  assert.ok(!firstHtml.includes("Previous:"));
  assert.ok(firstHtml.includes(`Next: ${firstNav.next.title}`));

  const last = leads[leads.length - 1];
  const lastNav = articleNeighbours(last);
  const lastHtml = renderToStaticMarkup(
    createElement(HelpArticleNav, {
      previous: lastNav.previous,
      next: lastNav.next,
      position: lastNav.position,
      total: lastNav.total,
      hrefForArticle: articleHref,
    }),
  );
  assert.ok(lastHtml.includes('rel="prev"'));
  assert.ok(!lastHtml.includes('rel="next"'));
  assert.ok(!lastHtml.includes("Next:"));
  assert.ok(lastHtml.includes(`Previous: ${lastNav.previous.title}`));

  const known = new Set(ARTICLES.map((article) => articleHref(article)));
  for (const article of ARTICLES) {
    const neighbours = articleNeighbours(article);
    if (neighbours.previous) assert.ok(known.has(articleHref(neighbours.previous)));
    if (neighbours.next) assert.ok(known.has(articleHref(neighbours.next)));
  }
});

test("the pager stacks at 320 px with two full-width links, 4 px radius and 44 px targets", () => {
  const leads = articleOrder().filter((article) => article.topic === "leads");
  const nav = articleNeighbours(leads[2]);
  const html = renderToStaticMarkup(
    createElement(HelpArticleNav, {
      previous: nav.previous,
      next: nav.next,
      position: nav.position,
      total: nav.total,
      hrefForArticle: articleHref,
    }),
  );
  assert.ok(html.includes("flex-col"));
  assert.ok(html.includes("min-[30rem]:flex-row"));
  assert.ok((html.match(/w-full/g) ?? []).length >= 2);
  assert.ok(html.includes("min-[30rem]:w-auto"));
  assert.ok((html.match(/min-h-11/g) ?? []).length >= 2);
  assert.ok((html.match(/rounded-control/g) ?? []).length >= 2);
  assert.ok(!html.includes("shadow"));

  const source = readFileSync("features/help/components/HelpArticleNav.tsx", "utf8");
  assert.ok(source.includes('rel="prev"'));
  assert.ok(source.includes('rel="next"'));
  assert.ok(source.includes("min-h-11"));
  assert.ok(source.includes("rounded-control"));
  assert.ok(source.includes("flex-col"));
  assert.ok(source.includes("min-[30rem]:flex-row"));
});

test("client and admin article pages share the pager and keep cross-links working", () => {
  const clientPage = readFileSync("app/(client)/support/guides/[...slug]/page.tsx", "utf8");
  const adminPage = readFileSync("app/(admin)/admin/help/[...slug]/page.tsx", "utf8");
  assert.ok(clientPage.includes("<HelpArticleNav"));
  assert.ok(clientPage.includes("hrefForArticle={articleHref}"));
  assert.ok(!/rel="(prev|next)"/.test(clientPage));
  assert.ok(adminPage.includes("<HelpArticleNav"));
  assert.ok(adminPage.includes("hrefForArticle={adminArticleHref}"));
  assert.ok(!/rel="(prev|next)"/.test(adminPage));
  const paths = new Set(ARTICLES.map((article) => articleHref(article)));
  for (const article of ARTICLES) {
    for (const related of article.related) {
      assert.ok(paths.has(articleHref(pathOf(related))), `${article.slug} links to missing ${related}`);
    }
  }
});

function pathOf(path) {
  const [topic, slug] = path.split("/");
  const article = ARTICLES.find((entry) => entry.topic === topic && entry.slug === slug);
  assert.ok(article, `missing linked article ${path}`);
  return article;
}
