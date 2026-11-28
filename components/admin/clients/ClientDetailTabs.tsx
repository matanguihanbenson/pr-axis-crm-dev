"use client";

import Link from "next/link";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { CLIENT_TABS, type ClientTab } from "@/lib/clients/tabs";

/**
 * Navigation tabs: each tab is a link, so the tab survives a refresh and can
 * be shared. TabList still requires the change callback, which the browser's
 * own navigation makes unnecessary here.
 */
export function ClientDetailTabs({ active, basePath }: { active: ClientTab; basePath: string }) {
  return (
    <div data-plain-tabs>
      <TabList value={active} onChange={() => {}} size="sm" hasDivider>
        {CLIENT_TABS.map((tab) => (
          <Tab
            key={tab.value}
            value={tab.value}
            label={tab.label}
            href={`${basePath}?tab=${tab.value}`}
            as={Link}
          />
        ))}
      </TabList>
    </div>
  );
}
