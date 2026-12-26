"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Building2, CalendarDays, CreditCard, Mail, Plug, Users } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import {
  SETTINGS_HASH_TABS,
  SETTINGS_TABS,
  parseSettingsTab,
  type SettingsTabId,
} from "@/lib/settings-tabs";

const sectionIcons = {
  business: Building2,
  team: Users,
  money: CreditCard,
  email: Mail,
  bookings: CalendarDays,
  connections: Plug,
};

type DirtyContextValue = {
  setDirty: (tab: SettingsTabId, dirty: boolean) => void;
};

const DirtyContext = createContext<DirtyContextValue | null>(null);

/** A form tells the tab bar that it has unsaved changes. */
export function useSettingsDirty(tab: SettingsTabId, dirty: boolean) {
  const context = useContext(DirtyContext);
  useEffect(() => {
    context?.setDirty(tab, dirty);
  }, [context, tab, dirty]);
}

function tabLabel(tab: SettingsTabId): string {
  return SETTINGS_TABS.find((item) => item.id === tab)?.label ?? "Settings";
}

function tabUrl(tab: SettingsTabId): string {
  const url = new URL(window.location.href);
  url.searchParams.set("tab", tab);
  url.hash = "";
  return `${url.pathname}${url.search}`;
}

export function SettingsTabs({
  initialTab,
  panels,
}: {
  initialTab: SettingsTabId;
  panels: Array<{ id: SettingsTabId; content: ReactNode }>;
}) {
  const [active, setActive] = useState<SettingsTabId>(initialTab);
  const [dirtyByTab, setDirtyByTab] = useState<Partial<Record<SettingsTabId, boolean>>>({});
  const [warning, setWarning] = useState<{ tab: SettingsTabId; label: string } | null>(null);

  const setDirty = useCallback((tab: SettingsTabId, dirty: boolean) => {
    setDirtyByTab((current) =>
      current[tab] === dirty ? current : { ...current, [tab]: dirty },
    );
  }, []);

  const contextValue = useMemo(() => ({ setDirty }), [setDirty]);

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    const mapped = SETTINGS_HASH_TABS[hash];
    if (mapped) {
      setActive(mapped);
      window.history.replaceState(window.history.state, "", tabUrl(mapped));
    }

    const onPopState = () => {
      setActive(parseSettingsTab(new URL(window.location.href).searchParams.get("tab") ?? undefined));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (warning && !dirtyByTab[warning.tab]) setWarning(null);
  }, [dirtyByTab, warning]);

  function choose(next: SettingsTabId) {
    if (next === active) return;
    if (dirtyByTab[active]) {
      setWarning({ tab: active, label: tabLabel(active) });
    } else {
      setWarning(null);
    }
    setActive(next);
    window.history.pushState(window.history.state, "", tabUrl(next));
  }

  return (
    <DirtyContext.Provider value={contextValue}>
      <nav aria-label="Settings" className="mb-4 overflow-x-auto">
        <section
          role="tablist"
          aria-label="Settings sections"
          className="grid grid-cols-2 gap-1 rounded-card border border-hairline bg-surface p-1 sm:grid-cols-3 lg:grid-cols-6"
        >
          {SETTINGS_TABS.map((tab, index) => {
            const Icon = sectionIcons[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`settings-tab-${tab.id}`}
                aria-selected={active === tab.id}
                aria-controls={`settings-panel-${tab.id}`}
                tabIndex={active === tab.id ? 0 : -1}
                onKeyDown={(event) => {
                  const count = SETTINGS_TABS.length;
                  const destination = {
                    ArrowRight: (index + 1) % count,
                    ArrowLeft: (index + count - 1) % count,
                    Home: 0,
                    End: count - 1,
                  }[event.key];
                  if (destination === undefined) return;
                  event.preventDefault();
                  const next = SETTINGS_TABS[destination]?.id;
                  if (!next) return;
                  choose(next);
                  document.getElementById(`settings-tab-${next}`)?.focus();
                }}
                onClick={() => choose(tab.id)}
                className={cn(
                  "touch-target shrink-0 flex min-h-9 items-center justify-center gap-1.5 rounded-control border px-1 py-1.5 text-xs focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
                  active === tab.id
                    ? "border-hairline bg-raised font-semibold text-ink"
                    : "border-transparent text-muted hover:bg-raised hover:text-ink",
                )}
              >
                <Icon className="size-3.5 shrink-0" aria-hidden />
                {tab.label}
              </button>
            );
          })}
        </section>
      </nav>

      {warning ? (
        <p role="status" className="mb-3 text-xs text-warn">
          You have unsaved changes on {warning.label}. They stay here until you save them.
        </p>
      ) : null}

      {SETTINGS_TABS.map((tab) => {
        const panel = panels.find((item) => item.id === tab.id);
        if (!panel) return null;
        return (
          <section
            key={tab.id}
            id={`settings-panel-${tab.id}`}
            role="tabpanel"
            aria-labelledby={`settings-tab-${tab.id}`}
            hidden={active !== tab.id}
            className="min-w-0 space-y-3"
          >
            {panel.content}
          </section>
        );
      })}
    </DirtyContext.Provider>
  );
}
