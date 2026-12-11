"use client";

import Link from "next/link";
import { Tab, TabList } from "@astryxdesign/core/TabList";

/**
 * Navigation tabs: each tab is a link, so the tab survives a refresh and can
 * be shared. TabList still requires the change callback, which the browser's
 * own navigation makes unnecessary here.
 */
export function DetailTabs({
  active,
  basePath,
  tabs,
}: {
  active: string;
  basePath: string;
  tabs: readonly { value: string; label: string }[];
}) {
  // Below a phone the strip is wider than the page, and the library's own arrows
  // only appear when it can scroll, so a tab past the edge is unreachable there.
  // Two rows of named tabs beat one row with a tab nobody can open.
  return (
    <nav aria-label="Detail sections" data-plain-tabs className="[&_.astryx-tab-strip]:flex-wrap">
      <TabList value={active} onChange={() => {}} size="sm" hasDivider overflow="visible">
        {tabs.map((tab) => (
          <Tab
            key={tab.value}
            value={tab.value}
            label={tab.label}
            href={`${basePath}?tab=${tab.value}`}
            as={Link}
          />
        ))}
      </TabList>
    </nav>
  );
}
