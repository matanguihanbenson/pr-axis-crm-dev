"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { TOPICS, buildHelpTree, type HelpTopic, type HelpTreeTopic } from "@/lib/guides-content";
import { cn } from "@/lib/utils/cn";
import { HELP_SEARCH_ENTRIES, type HelpSearchEntry } from "../search";
import { HelpSearch } from "./HelpSearch";
import { HelpTree } from "./HelpTree";

const HELP_TREE = buildHelpTree();

/**
 * The left column: the search above the tree. On a phone the whole column sits
 * behind the Topics button, with the search at the top of the panel, and a
 * picked link closes it.
 */
export function HelpPanel({
  tree = HELP_TREE,
  entries = HELP_SEARCH_ENTRIES,
  topics = TOPICS,
  topicHashPrefix = "/support/guides",
}: {
  tree?: HelpTreeTopic[];
  entries?: HelpSearchEntry[];
  topics?: readonly HelpTopic[];
  topicHashPrefix?: string;
} = {}) {
  const [isPanelOpen, setPanelOpen] = useState(false);
  const closePanel = () => setPanelOpen(false);

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        className="min-[56.25rem]:hidden"
        aria-expanded={isPanelOpen}
        aria-controls="help-panel"
        onClick={() => setPanelOpen((current) => !current)}
      >
        Topics
      </Button>

      <div
        id="help-panel"
        className={cn(
          "mt-3 min-[56.25rem]:mt-0 min-[56.25rem]:block",
          isPanelOpen ? "block" : "hidden",
        )}
      >
        <nav
          aria-label="Help"
          className="min-[56.25rem]:h-full"
        >
          <HelpSearch
            entries={entries}
            topics={topics}
            topicHashPrefix={topicHashPrefix}
            onNavigate={closePanel}
          />
          <div className="mt-4">
            <HelpTree topics={tree} onNavigate={closePanel} />
          </div>
        </nav>
      </div>
    </>
  );
}
