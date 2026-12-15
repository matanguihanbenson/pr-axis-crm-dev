"use client";

import { Tab, TabList } from "@astryxdesign/core/TabList";

const TABS = ["modules", "audit-log", "settings", "payments", "providers"] as const;
export type SystemTab = (typeof TABS)[number];

/**
 * The tab strip is a link list: each tab carries its own href, so the URL holds
 * the state and the page renders the matching panel on the server. TabList is a
 * client component and needs a handler, so it lives here rather than in the
 * server page that cannot pass one.
 */
export function SystemTabs({ value }: { value: SystemTab }) {
  return (
    // A phone has no room for four tabs on one line, so they wrap instead of
    // hiding the last one behind a scroll arrow.
    <div className="min-w-0 max-md:[&_.astryx-tab-strip]:w-full max-md:[&_.astryx-tab-strip]:flex-wrap max-md:[&_.astryx-tab]:min-h-11">
      <TabList value={value} onChange={() => {}} hasDivider>
        <Tab value="modules" label="Modules" href="/admin/system" />
        <Tab value="audit-log" label="Audit log" href="/admin/system?tab=audit-log" />
        <Tab value="settings" label="Settings" href="/admin/system?tab=settings" />
        <Tab value="payments" label="Payments" href="/admin/system?tab=payments" />
        <Tab value="providers" label="Providers" href="/admin/system?tab=providers" />
      </TabList>
    </div>
  );
}
