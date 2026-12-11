"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import type { HelpTreeTopic } from "@/lib/guides-content";

const OPEN_TOPICS_KEY = "pr-axis.help.open-topics";
const OPEN_SECTIONS_KEY = "pr-axis.help.open-sections";

// One row rhythm for the whole tree: a phone row is a full press target, and a
// wider screen keeps the same rhythm with no gap between rows.
const ROW =
  "flex min-h-11 w-full items-center gap-2 rounded-control py-3 text-left text-sm min-[56.25rem]:min-h-8 min-[56.25rem]:py-1.5";

// One indent step for the tree. A section starts one step in from the topic,
// an article one step further, and the vertical line runs on the section's
// step for the whole topic.
const STEP = "ml-3";

// Every tick starts on the line: the section row's tick is one step long, the
// article row's tick starts at the same x and stops short of its label.
const TICK = "mt-2 h-px w-3 shrink-0 bg-hairline";

type ArticleLink = HelpTreeTopic["sections"][number]["articles"][number];

function sectionId(topicId: string, title: string): string {
  return `${topicId}:${title}`;
}

function domId(value: string): string {
  return value.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
}

function articlePlace(topics: HelpTreeTopic[], pathname: string): { topic: string; section: string } {
  for (const topic of topics) {
    for (const section of topic.sections) {
      if (section.articles.some((article) => article.href === pathname)) {
        return { topic: topic.id, section: sectionId(topic.id, section.title) };
      }
    }
  }
  return { topic: "", section: "" };
}

/** The element the page actually scrolls, which is the client area, not the window. */
function scrollParent(el: HTMLElement): HTMLElement | null {
  let node = el.parentElement;
  while (node) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

function savedList(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      return parsed.filter((value): value is string => typeof value === "string");
    }
  } catch {
    // Storage can be blocked, and the tree still works without it.
  }
  return [];
}

function saveList(key: string, value: string[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be blocked, and the tree still works without it.
  }
}

/**
 * The reader's topic opens before hydration, so a direct link never lands on a
 * closed tree. The open topics and sections are kept in the browser, so a
 * reader who comes back finds the same branches, while the article's own topic
 * is always open on arrival.
 */
export function HelpTree({
  topics,
  onNavigate,
}: {
  topics: HelpTreeTopic[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const place = articlePlace(topics, pathname);
  const allTopics = topics.filter((topic) => topic.sections.length > 0).map((topic) => topic.id);

  const [openTopics, setOpenTopics] = useState<string[]>(
    place.topic ? [place.topic] : allTopics,
  );
  const [openSections, setOpenSections] = useState<string[]>(place.section ? [place.section] : []);

  // A row the reader pressed stays where it was. A branch that closes above it
  // takes its height away, and the correction puts the row back on the same
  // screen line before the browser paints.
  const pressed = useRef<{ row: string; top: number } | null>(null);

  useLayoutEffect(() => {
    const held = pressed.current;
    if (!held) return;
    pressed.current = null;
    const row = document.querySelector<HTMLElement>(`[data-help-row="${held.row}"]`);
    if (!row) return;
    const moved = row.getBoundingClientRect().top - held.top;
    if (Math.abs(moved) < 1) return;
    const scroller = scrollParent(row);
    if (scroller) scroller.scrollTop += moved;
    else window.scrollBy(0, moved);
  });

  // A reader with no saved branches keeps the default, which is every topic
  // open on the landing and only the reader's branch on an article. A saved
  // list wins, so a branch the reader closed stays closed.
  useEffect(() => {
    setOpenTopics((current) => {
      const saved = savedList(OPEN_TOPICS_KEY);
      return Array.from(new Set([...(saved.length > 0 ? saved : current), place.topic])).filter(
        Boolean,
      );
    });
    setOpenSections((current) => {
      const saved = savedList(OPEN_SECTIONS_KEY);
      return Array.from(new Set([...(saved.length > 0 ? saved : current), place.section])).filter(
        Boolean,
      );
    });
  }, [place.topic, place.section]);

  const toggleTopic = (id: string, top: number) => {
    pressed.current = { row: domId(id), top };
    setOpenTopics((current) => {
      const next = current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id];
      saveList(OPEN_TOPICS_KEY, next);
      return next;
    });
  };

  const toggleSection = (id: string, top: number) => {
    pressed.current = { row: domId(id), top };
    setOpenSections((current) => {
      const next = current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id];
      saveList(OPEN_SECTIONS_KEY, next);
      return next;
    });
  };

  function ArticleRow({ article, id, level }: { article: ArticleLink; id: string; level: "section" | "article" }) {
    const isActive = article.href === pathname;
    const deeper = level === "article";
    return (
      <Link
        href={article.href}
        onClick={onNavigate}
        aria-current={isActive ? "page" : undefined}
        data-help-row={id}
        className={cn(
          "flex min-h-11 items-start gap-1.5 rounded-control py-3 pr-1.5 text-sm min-[56.25rem]:min-h-8 min-[56.25rem]:py-1.5",
          deeper ? "pl-9" : "pl-3 pr-1",
          isActive ? "font-semibold text-ink" : "text-muted hover:bg-surface hover:text-ink",
        )}
      >
        <span
          aria-hidden
          data-help-tick
          className={cn(TICK, deeper ? "-ml-9" : "-ml-3")}
        />
        {deeper ? null : <span aria-hidden className="size-4 shrink-0" />}
        <span className="min-w-0">{article.title}</span>
      </Link>
    );
  }

  return (
    <ul>
      {topics.map((topic) => {
        if (topic.sections.length === 0) return null;
        const isTopicOpen = openTopics.includes(topic.id);
        const holdsActive = topic.id === place.topic;

        return (
          <li key={topic.id}>
            <button
              type="button"
              data-help-row={domId(topic.id)}
              aria-expanded={isTopicOpen}
              aria-controls={`help-topic-${domId(topic.id)}`}
              aria-current={holdsActive ? "true" : undefined}
              onClick={(event) => toggleTopic(topic.id, event.currentTarget.getBoundingClientRect().top)}
              className={cn(ROW, "px-1 font-semibold hover:bg-surface")}
            >
              <span
                aria-hidden
                className="flex size-4 shrink-0 items-center justify-center text-muted"
              >
                {isTopicOpen ? <Minus className="size-3.5" /> : <Plus className="size-3.5" />}
              </span>
              <span className={cn("min-w-0 flex-1", holdsActive ? "text-accent" : "text-ink")}>
                {topic.title}
              </span>
            </button>

            <div id={`help-topic-${domId(topic.id)}`} hidden={!isTopicOpen}>
              {/* The line runs on the section's step for every section, open or
                  closed, so a closed branch never breaks the column. */}
              <ul data-help-line className={cn(STEP, "border-l border-hairline")}>
                {topic.sections.map((section) => {
                  const id = sectionId(topic.id, section.title);
                  const isOpen = openSections.includes(id);
                  const holdsActiveSection = id === place.section;
                  const only = section.articles.length === 1 ? section.articles[0] : null;

                  if (section.articles.length === 0) {
                    return (
                      <li key={id}>
                        <div
                          data-help-row={domId(id)}
                          className={cn(ROW, "pl-3 pr-1 text-muted")}
                        >
                          <span aria-hidden data-help-tick className={cn(TICK, "-ml-3")} />
                          <span className="min-w-0">{section.title}</span>
                        </div>
                      </li>
                    );
                  }

                  return (
                    <li key={id}>
                      {only ? (
                        <ArticleRow article={only} id={domId(id)} level="section" />
                      ) : (
                        <>
                          <button
                            type="button"
                            data-help-row={domId(id)}
                            aria-expanded={isOpen}
                            aria-controls={`help-section-${domId(id)}`}
                            aria-current={holdsActiveSection ? "true" : undefined}
                            onClick={(event) =>
                              toggleSection(id, event.currentTarget.getBoundingClientRect().top)
                            }
                            className={cn(ROW, "pl-3 pr-1 hover:bg-surface")}
                          >
                            <span
                              aria-hidden
                              data-help-tick
                              className={cn(TICK, "-ml-3")}
                            />
                            <span
                              aria-hidden
                              className="flex size-4 shrink-0 items-center justify-center text-muted"
                            >
                              {isOpen ? <Minus className="size-3.5" /> : <Plus className="size-3.5" />}
                            </span>
                            <span
                              className={cn(
                                "min-w-0 flex-1",
                                holdsActiveSection ? "font-semibold text-ink" : "text-ink",
                              )}
                            >
                              {section.title}
                            </span>
                          </button>

                          {isOpen ? (
                            <ul id={`help-section-${domId(id)}`}>
                              {section.articles.map((article) => (
                                <li key={article.href}>
                                  <ArticleRow
                                    article={article}
                                    id={domId(`${id}:${article.href}`)}
                                    level="article"
                                  />
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
