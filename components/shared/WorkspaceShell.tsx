"use client";

import { AppShell, useAppShellMobile } from "@astryxdesign/core/AppShell";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Divider } from "@astryxdesign/core/Divider";
import { Icon } from "@astryxdesign/core/Icon";
import { NavIcon } from "@astryxdesign/core/NavIcon";
import {
  SideNav,
  SideNavCollapseButton,
  SideNavItem,
  SideNavSection,
} from "@astryxdesign/core/SideNav";
import {
  Aperture,
  ChevronRight,
  CircleHelp,
  LifeBuoy,
  LogOut,
  Moon,
  Palette,
  PanelLeft,
  Settings,
  Store,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useState,
  useTransition,
  type CSSProperties,
  type ReactNode,
} from "react";
import { signOutAction } from "@/lib/auth/actions";
import { Badge } from "@/components/ui/Badge";
import type { AppNotification } from "@/lib/notifications";
import { themeIds, themeLabels, type ThemeId } from "@/lib/themes";
import { Select } from "@/components/ui/Input";
import { useAppearance } from "./AppearanceProvider";
import { HeaderUtilitiesProvider } from "./HeaderUtilities";
import { Popover } from "./Popover";
import { ThemeModeSwitcher } from "./ThemeModeSwitcher";

const COLLAPSE_KEY = "pr-axis.sidebar.collapsed";

export type ShellNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Only the exact path is active, for a link that is a parent of every other route. */
  exact?: boolean;
  /** Unread items behind this link. Zero or missing renders no badge. */
  badge?: number;
};

export type ShellNavSection = {
  title: string;
  items: ShellNavItem[];
  isHeaderHidden?: boolean;
};

export type ShellAccountItem = {
  id: string;
  label: string;
  icon: ReactNode;
  href?: string;
  variant?: "default" | "destructive";
};

export type ShellPlan = {
  label: string;
  scheduled?: string | null;
  href?: string;
};

export type ShellBrand = {
  name: string;
  detail?: string | null;
  logoUrl?: string | null;
};

/** The inline rail is collapsed and the mobile drawer never is. */
function useCompactRail(isCollapsed: boolean): boolean {
  const { isMobile } = useAppShellMobile();
  return isCollapsed && !isMobile;
}

/** The rail has no room for a number, so a non-zero count becomes a dot. */
function CollapsedBadgeIcon({ icon: NavIconComponent }: { icon: LucideIcon }) {
  return (
    <span className="relative inline-flex">
      <Icon icon={NavIconComponent} size="sm" />
      <span
        aria-hidden
        className="absolute -top-0.5 -right-0.5 inline-flex size-1.5 rounded-full bg-accent"
      />
    </span>
  );
}

function NavHeader({
  home,
  context,
  brand,
  isCollapsed,
}: {
  home: string;
  context: string;
  brand?: ShellBrand | null;
  isCollapsed: boolean;
}) {
  // The mobile drawer shows the same header, so the collapsed layout and the
  // toggle only apply where the rail is actually inline.
  const collapsed = useCompactRail(isCollapsed);
  const name = brand?.name ?? "pr-axis";
  const detail = brand ? brand.detail ?? null : context;
  const icon = brand ? Store : Aperture;
  const logoUrl = brand?.logoUrl ?? null;

  return (
    <div
      className={
        collapsed
          ? "flex w-full min-w-0 max-w-full flex-col items-center gap-1"
          : "flex w-full min-w-0 max-w-full items-center gap-1"
      }
    >
      <Link
        href={home}
        aria-label={collapsed ? name : undefined}
        className={
          collapsed
            ? "flex touch-target items-center justify-center rounded-control p-1"
            : "flex min-w-0 flex-1 touch-target items-center gap-2 rounded-control p-1"
        }
      >
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logoUrl}
            alt=""
            className="size-7 shrink-0 rounded-control object-contain"
          />
        ) : (
          <NavIcon icon={<Icon icon={icon} size="sm" />} />
        )}
        {collapsed ? null : (
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink">{name}</span>
            {detail ? <span className="block truncate text-xs text-muted">{detail}</span> : null}
          </span>
        )}
      </Link>
      <SideNavCollapseButton size="sm">
        <Icon icon={isCollapsed ? ChevronRight : PanelLeft} size="sm" />
      </SideNavCollapseButton>
    </div>
  );
}

function useSignOut() {
  const [isSigningOut, startSignOut] = useTransition();
  const signOut = useCallback(() => {
    startSignOut(() => void signOutAction());
  }, []);
  return { isSigningOut, signOut };
}

/** Decorative beside the name text; the trigger carries the accessible label. */
function AccountTrigger({ name }: { name: string }) {
  return <Avatar name={name} alt="" size="sm" tooltip={false} />;
}

/** One quiet row in the account panel. */
function PanelRow({
  href,
  icon,
  label,
  onNavigate,
}: {
  href: string;
  icon: ReactNode;
  label: string;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className="flex items-center gap-2 rounded-control px-2 py-1.5 text-sm text-ink hover:bg-surface"
    >
      <span className="flex size-4 shrink-0 items-center justify-center text-muted" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 truncate">{label}</span>
    </Link>
  );
}

/**
 * The account block at the bottom of the rail, for both faces. The whole row is
 * the trigger: the avatar, the name, and the email underneath it. The panel
 * holds the profile, the appearance controls, the help and account links, and
 * ends in Sign out.
 */
function RailFooter({
  name,
  email,
  plan,
  isCollapsed,
  items,
  helpHref,
  supportHref,
  settingsHref,
}: {
  name: string;
  email: string;
  plan?: ShellPlan | null;
  isCollapsed: boolean;
  items: ShellAccountItem[];
  helpHref?: string;
  supportHref?: string;
  settingsHref?: string;
}) {
  const compact = useCompactRail(isCollapsed);
  const { isSigningOut, signOut } = useSignOut();
  const { theme, canWrite, pending, setTheme } = useAppearance();

  const menu = (
    <Popover
      label="Account menu"
      width="18.75rem"
      align={compact ? "start" : "end"}
      placement="top"
      panelClassName="p-0"
      // The trigger's own wrapper defaults to inline-flex, which sizes the
      // row to its content. The footer row must span the rail.
      className="relative flex w-full"
      trigger={({ ref, isOpen, toggle }) =>
        compact ? (
          <button
            ref={ref}
            type="button"
            aria-label={`Account, ${name}`}
            aria-expanded={isOpen}
            aria-haspopup="dialog"
            onClick={toggle}
            className="flex w-full items-center justify-center py-1.5 hover:bg-surface aria-expanded:bg-surface"
          >
            <AccountTrigger name={name} />
          </button>
        ) : (
          <button
            ref={ref}
            type="button"
            aria-expanded={isOpen}
            aria-haspopup="dialog"
            onClick={toggle}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-surface aria-expanded:bg-surface"
          >
            <AccountTrigger name={name} />
            <span className="min-w-0 flex-1">
              {/* The name wraps rather than losing the end of a long name. */}
              <span className="block text-xs font-medium break-words text-ink">{name}</span>
              {/* The email keeps the 12px floor and shortens with a tooltip, so
                  a long address never pushes the name out of the rail. */}
              <span className="block truncate text-xs text-muted" title={email}>
                {email}
              </span>
              {plan ? (
                <span className="block truncate text-xs text-muted">
                  {plan.scheduled ? `${plan.label} · ${plan.scheduled}` : plan.label}
                </span>
              ) : null}
            </span>
          </button>
        )
      }
    >
      {(close) => (
        <div className="text-left">
          <div className="flex items-center gap-2 p-3">
            <Avatar name={name} alt="" size="sm" tooltip={false} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">{name}</span>
              <span className="block truncate text-xs text-muted">{email}</span>
            </span>
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="flex size-6 shrink-0 items-center justify-center rounded-control border border-hairline text-muted hover:bg-surface hover:text-ink"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>

          {plan ? (
            <div className="border-t border-hairline px-3 py-1">
              {plan.href ? (
                <Link
                  href={plan.href}
                  onClick={() => close()}
                  className="flex min-h-11 flex-col justify-center gap-0.5 rounded-control px-1 text-sm text-ink hover:bg-surface"
                >
                  <span className="truncate font-medium">{plan.label}</span>
                  {plan.scheduled ? (
                    <span className="truncate text-xs text-muted">{plan.scheduled}</span>
                  ) : null}
                </Link>
              ) : (
                <div className="flex min-h-11 flex-col justify-center gap-0.5 px-1 text-sm text-ink">
                  <span className="truncate font-medium">{plan.label}</span>
                  {plan.scheduled ? (
                    <span className="truncate text-xs text-muted">{plan.scheduled}</span>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}

          {items.length > 0 ? (
            <div className="border-t border-hairline p-2">
              {items.map((item) => {
                if (!item.href) return null;
                return (
                  <PanelRow
                    key={item.id}
                    href={item.href}
                    icon={item.icon}
                    label={item.label}
                    onNavigate={() => close()}
                  />
                );
              })}
            </div>
          ) : null}

          <div className="border-t border-hairline p-2">
            <p className="px-2 pb-1 text-[0.6875rem] font-semibold tracking-wide text-muted uppercase">
              Preferences
            </p>
            {/* The panel's rows read at 14px, normal weight. The Astryx label
                and trigger tokens are scoped to these rows so the switch and
                the theme list match them instead of the 16px field size. */}
            <div
              className="flex flex-col gap-1"
              style={
                {
                  "--text-label-size": "var(--font-size-sm)",
                  "--font-weight-medium": "var(--font-weight-normal)",
                  "--font-weight-semibold": "var(--font-weight-normal)",
                } as CSSProperties
              }
            >
              <div className="flex items-center gap-2 rounded-control px-2 py-1 text-sm text-ink">
                <span
                  className="flex size-4 shrink-0 items-center justify-center text-muted"
                  aria-hidden
                >
                  <Moon className="size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate">Dark mode</span>
                <ThemeModeSwitcher isCompact />
              </div>
              {/* The theme choice is the one field in the panel, so it keeps
                  the bordered input presentation of every other field. */}
              <div className="flex items-center gap-2 rounded-control px-2 py-1 text-sm text-ink">
                <span
                  className="flex size-4 shrink-0 items-center justify-center text-muted"
                  aria-hidden
                >
                  <Palette className="size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate">Themes</span>
                <Select
                  label="Themes"
                  isLabelHidden
                  size="sm"
                  className="-mr-2"
                  value={theme}
                  disabled={!canWrite || pending}
                  options={themeIds.map((id) => ({ value: id, label: themeLabels[id] }))}
                  onChange={(next) => setTheme(next as ThemeId)}
                />
              </div>
            </div>
          </div>

          <div className="border-t border-hairline p-2">
            {helpHref ? (
              <PanelRow
                href={helpHref}
                icon={<CircleHelp className="size-4" aria-hidden />}
                label="Help"
                onNavigate={() => close()}
              />
            ) : null}
            {supportHref ? (
              <PanelRow
                href={supportHref}
                icon={<LifeBuoy className="size-4" aria-hidden />}
                label="Support"
                onNavigate={() => close()}
              />
            ) : null}
            {settingsHref ? (
              <PanelRow
                href={settingsHref}
                icon={<Settings className="size-4" aria-hidden />}
                label="Settings"
                onNavigate={() => close()}
              />
            ) : null}
            <button
              type="button"
              onClick={signOut}
              disabled={isSigningOut}
              className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-sm text-danger hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span
                className="flex size-4 shrink-0 items-center justify-center text-danger"
                aria-hidden
              >
                <LogOut className="size-4" />
              </span>
              <span>{isSigningOut ? "Signing out..." : "Sign out"}</span>
            </button>
          </div>
        </div>
      )}
    </Popover>
  );

  // The SideNav footer carries an 8px inline padding, so the block pulls back
  // by that same token to reach the rail's edges.
  if (compact) {
    return (
      <div className="-mx-[var(--spacing-2)] flex flex-col items-center border-t border-hairline pt-1">
        {menu}
      </div>
    );
  }

  return (
    <div className="-mx-[var(--spacing-2)] border-t border-hairline pt-1">{menu}</div>
  );
}

/**
 * The one app frame for both faces. The admin and the client differ in their
 * links, their context line, and the account screens in the footer, never in
 * the structure around them, so the navigation, the footer and the mobile
 * drawer stay identical.
 */
export function WorkspaceShell({
  home,
  context,
  contextSlot,
  navLabel,
  sections,
  email,
  name,
  brand,
  plan,
  accountMenu,
  notifications = [],
  notificationsHref,
  settingsHref,
  helpHref,
  supportHref,
  children,
}: {
  home: string;
  context: string;
  /**
   * A control placed under the brand, such as the business switcher. A function
   * receives the rail's collapsed state, so the control can shrink with it.
   */
  contextSlot?: ReactNode | ((isCollapsed: boolean) => ReactNode);
  navLabel: string;
  sections: ShellNavSection[];
  email: string;
  /** Full name shown above the email in the account block. */
  name?: string;
  /** Sidebar header brand. Missing keeps the pr-axis logo and context line. */
  brand?: ShellBrand | null;
  /** Active business plan label; the link is left out for roles that cannot open the plan page. */
  plan?: ShellPlan | null;
  /** Account screens listed above Sign out in the rail footer. */
  accountMenu?: ShellAccountItem[];
  /** Unread items listed behind the bell in the page bar. */
  notifications?: AppNotification[];
  /** The face's full notification list, linked from the bell panel's footer. */
  notificationsHref?: string;
  /** This face's settings screen, opened by the settings button in the page bar. */
  settingsHref?: string;
  /** Help centre, listed in the account panel. */
  helpHref?: string;
  /** Support desk, listed in the account panel. */
  supportHref?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);

  // localStorage is read after hydration so the server and client markup match
  // on the first render, then the saved state takes over.
  useEffect(() => {
    setIsCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "true");
  }, []);

  const setCollapsed = useCallback((next: boolean) => {
    setIsCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSE_KEY, String(next));
    } catch {
      // Storage can be blocked; the toggle still works for this page view.
    }
  }, []);

  // The drawer is never a collapsed rail, so a phone still gets the number.
  const compact = useCompactRail(isCollapsed);

  const isActive = (item: ShellNavItem) =>
    item.exact
      ? pathname === item.href
      : pathname === item.href || pathname.startsWith(`${item.href}/`);

  return (
    <AppShell
      height="fill"
      variant="surface"
      // The padding sits on the wrapper below, so the page bar can start at the
      // very top of this column and stay there while the page scrolls.
      contentPadding={0}
      sideNav={
        // Below md the inline rail must never hold a column, even before the
        // shell's JS breakpoint catches up with a resize. The style is scoped
        // to the LayoutPanel so the mobile topbar and drawer keep the same
        // content.
        <div className="h-full w-full min-w-0 flex-1 max-md:[.astryx-layout-panel_&]:hidden md:flex-none md:border-r md:border-hairline md:bg-raised">
          <SideNav
            aria-label={navLabel}
            // The drawer renders its footer last in a block-level scroller, so
            // the account block would float under the links. A flex column
            // lets the footer's own top margin push it to the bottom edge.
            className="[&_nav]:flex [&_nav]:flex-col"
            collapsible={{ isCollapsed, onCollapsedChange: setCollapsed, hasButton: false }}
            header={
              <NavHeader
                home={home}
                context={context}
                brand={brand}
                isCollapsed={isCollapsed}
              />
            }
            topContent={
              <>
                {contextSlot ? (
                  <div className={compact ? "flex justify-center px-2 pb-2" : "px-2 pb-2"}>
                    {typeof contextSlot === "function" ? contextSlot(compact) : contextSlot}
                  </div>
                ) : null}
                <Divider />
              </>
            }
            footer={
              <RailFooter
                name={name?.trim() || email.split("@")[0] || email}
                email={email}
                plan={plan}
                isCollapsed={isCollapsed}
                items={accountMenu ?? []}
                helpHref={helpHref}
                supportHref={supportHref}
                settingsHref={settingsHref}
              />
            }
          >
            {sections.map((section) => (
              <SideNavSection
                key={section.title}
                title={section.title}
                isHeaderHidden={section.isHeaderHidden}
              >
                {section.items.map((item) => {
                  const count = item.badge ?? 0;
                  return (
                    <SideNavItem
                      key={item.href}
                      href={item.href}
                      label={item.label}
                      icon={compact && count > 0 ? <CollapsedBadgeIcon icon={item.icon} /> : item.icon}
                      isSelected={isActive(item)}
                      size="sm"
                      // The count is announced once, as part of the link's name,
                      // so the badge itself stays out of the accessibility tree.
                      aria-label={count > 0 ? `${item.label}, ${count}` : undefined}
                      endContent={
                        count > 0 ? (
                          <span aria-hidden>
                            <Badge>{count >= 100 ? "99+" : count}</Badge>
                          </span>
                        ) : undefined
                      }
                    />
                  );
                })}
              </SideNavSection>
            ))}
          </SideNav>
        </div>
      }
    >
      <HeaderUtilitiesProvider value={{ notifications, notificationsHref, settingsHref }}>
        {/* One measure for every page: a wide screen gets a centered column
            instead of a 2300px band, and the page bar stays with it. */}
        <main className="mx-auto w-full max-w-[90rem] px-6 pb-6">{children}</main>
      </HeaderUtilitiesProvider>
    </AppShell>
  );
}
