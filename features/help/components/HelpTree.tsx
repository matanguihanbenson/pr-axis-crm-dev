"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import type { HelpTreeTopic } from "@/lib/guides-content";

const OPEN_TOPICS_KEY = "pr-axis.help.open-topics";
const OPEN_SECTIONS_KEY = "pr-axis.help.open-sections";

// One row rhythm for the whole tree: a phone row is a full press target, and a
// wider screen keeps the same rhythm with no gap between rows.
const ROW =
  "flex min-h-11 w-full items-center gap-2 rounded-control px-1 py-3 text-left text-sm min-[56.25rem]:min-h-8 min-[56.25rem]:py-1.5";

// One indent step for the tree. A section starts one step in, an article one
// step further, and the vertical line sits on the section's step.
const STEP = "ml-3";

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

  const toggleTopic = (id: string) => {
    setOpenTopics((current) => {
      const next = current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id];
      saveList(OPEN_TOPICS_KEY, next);
      return next;
    });
  };

  const toggleSection = (id: string) => {
    setOpenSections((current) => {
      const next = current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id];
      saveList(OPEN_SECTIONS_KEY, next);
      return next;
    });
  };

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
              aria-expanded={isTopicOpen}
              aria-controls={`help-topic-${domId(topic.id)}`}
              aria-current={holdsActive ? "true" : undefined}
              onClick={() => toggleTopic(topic.id)}
              className={cn(ROW, "font-semibold hover:bg-surface")}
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
              <ul className={STEP}>
                {topic.sections.map((section) => {
                  const id = sectionId(topic.id, section.title);
                  const isOpen = openSections.includes(id);
                  const holdsActiveSection = id === place.section;

                  return (
                    <li key={id}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={`help-section-${domId(id)}`}
                        aria-current={holdsActiveSection ? "true" : undefined}
                        onClick={() => toggleSection(id)}
                        className={cn(ROW, "hover:bg-surface")}
                      >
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
                        <ul
                          id={`help-section-${domId(id)}`}
                          className="border-l border-hairline pl-3"
                        >
                          {section.articles.map((article) => {
                            const isActive = article.href === pathname;
                            return (
                              <li key={article.href}>
                                <Link
                                  href={article.href}
                                  onClick={onNavigate}
                                  aria-current={isActive ? "page" : undefined}
                                  className={cn(
                                    "flex min-h-11 items-start gap-1.5 rounded-control py-3 pr-1.5 pl-3 text-sm min-[56.25rem]:min-h-8 min-[56.25rem]:py-1.5",
                                    isActive
                                      ? "font-semibold text-ink"
                                      : "text-muted hover:bg-surface hover:text-ink",
                                  )}
                                >
                                  <span
                                    aria-hidden
                                    className="-ml-3 mt-2 h-px w-3 shrink-0 bg-hairline"
                                  />
                                  <span className="min-w-0">{article.title}</span>
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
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
