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
  return (
    <nav aria-label="Detail sections" data-plain-tabs>
      <TabList value={active} onChange={() => {}} size="sm" hasDivider>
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
