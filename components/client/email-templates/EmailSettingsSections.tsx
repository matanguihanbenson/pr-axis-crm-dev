"use client";

import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

type EmailSettingsTab = "sender" | "templates" | "recap";

const TABS: Array<{ id: EmailSettingsTab; label: string; help: string }> = [
  {
    id: "sender",
    label: "Sender",
    help: "Set the sender name, reply address and signature on emails to clients.",
  },
  {
    id: "templates",
    label: "Templates",
    help: "Pick a template, drag blocks into the email, and check the live preview.",
  },
  {
    id: "recap",
    label: "Recap",
    help: "Send one short email each Monday morning with your week.",
  },
];

export function EmailSettingsSections({
  sender,
  templates,
  recap,
}: {
  sender: ReactNode;
  templates: ReactNode;
  recap: ReactNode;
}) {
  const id = useId();
  const [active, setActive] = useState<EmailSettingsTab>("templates");
  const panels: Record<EmailSettingsTab, ReactNode> = { sender, templates, recap };

  return (
    <div>
      <div className="mb-4 overflow-x-auto">
        <div
          role="tablist"
          aria-label="Email settings sections"
          className="flex w-full gap-0.5 rounded-control border border-hairline bg-surface p-0.5 sm:w-max"
        >
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`${id}-tab-${tab.id}`}
              aria-selected={active === tab.id}
              aria-controls={`${id}-panel-${tab.id}`}
              onClick={() => setActive(tab.id)}
              className={cn(
                "touch-target min-h-11 flex-1 rounded-control px-3 py-2 text-sm whitespace-nowrap sm:flex-none",
                active === tab.id
                  ? "bg-raised font-semibold text-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {TABS.map((tab) => (
        <section
          key={tab.id}
          id={`${id}-panel-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`${id}-tab-${tab.id}`}
          hidden={active !== tab.id}
          className="space-y-3"
        >
          <div>
            <h2 className="text-base font-semibold text-ink">{tab.label}</h2>
            <p className="mt-0.5 text-sm text-muted">{tab.help}</p>
          </div>
          {panels[tab.id]}
        </section>
      ))}
    </div>
  );
}
