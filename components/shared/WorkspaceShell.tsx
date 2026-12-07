"use client";

import { AppShell, useAppShellMobile } from "@astryxdesign/core/AppShell";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Divider } from "@astryxdesign/core/Divider";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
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
  ChevronDown,
  ChevronRight,
  LogOut,
  PanelLeft,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, useTransition, type ReactNode } from "react";
import { signOutAction } from "@/lib/auth/actions";
import { ThemeModeSwitcher } from "./ThemeModeSwitcher";

const COLLAPSE_KEY = "pr-axis.sidebar.collapsed";

export type ShellNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Only the exact path is active, for a link that is a parent of every other route. */
  exact?: boolean;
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

function NavHeader({
  home,
  context,
  isCollapsed,
}: {
  home: string;
  context: string;
  isCollapsed: boolean;
}) {
  // The mobile drawer shows the same header, so the collapsed layout and the
  // toggle only apply where the rail is actually inline.
  const { isMobile } = useAppShellMobile();
  const collapsed = isCollapsed && !isMobile;

  return (
    <div className={collapsed ? "flex flex-col items-center gap-1" : "flex items-center gap-1"}>
      <Link
        href={home}
        aria-label={collapsed ? "pr-axis" : undefined}
        className={
          collapsed
            ? "flex items-center justify-center rounded-control p-1"
            : "flex min-w-0 flex-1 items-center gap-2 rounded-control p-1"
        }
      >
        <NavIcon icon={<Icon icon={Aperture} size="sm" />} />
        {collapsed ? null : (
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-ink">pr-axis</span>
            <span className="block truncate text-xs text-muted">{context}</span>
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

function AccountTrigger({ name, label }: { name: string; label?: string }) {
  return (
    <Avatar name={name} alt={label ? "" : name} size="sm" tooltip={false} />
  );
}

/**
 * The account block at the bottom of the admin rail. The whole row is the menu
 * trigger: the avatar, the name, and the email underneath it. The menu opens to
 * the side of the rail and holds every account action, Sign out included.
 */
function AccountFooter({
  name,
  email,
  isCollapsed,
  items,
}: {
  name: string;
  email: string;
  isCollapsed: boolean;
  items: ShellAccountItem[];
}) {
  const { isMobile } = useAppShellMobile();
  const compact = isCollapsed && !isMobile;
  const { isSigningOut, signOut } = useSignOut();

  const menu = (
    <DropdownMenu
      placement="end"
      alignment="end"
      menuWidth={240}
      items={[
        ...items.map((item) => ({
          id: item.id,
          label: item.label,
          icon: item.icon,
          href: item.href,
          variant: item.variant,
        })),
        {
          id: "sign-out",
          label: "Sign out",
          icon: <Icon icon={LogOut} size="sm" />,
          variant: "destructive" as const,
          isDisabled: isSigningOut,
          onClick: signOut,
        },
      ]}
      renderTrigger={(trigger) =>
        compact ? (
          <button
            {...trigger}
            type="button"
            aria-label={`Account, ${name}`}
            className="flex items-center justify-center rounded-control p-1 hover:bg-surface aria-expanded:bg-surface"
          >
            <AccountTrigger name={name} label={email} />
          </button>
        ) : (
          <button
            {...trigger}
            type="button"
            className="flex w-full items-center gap-2 rounded-control p-1.5 text-left hover:bg-surface aria-expanded:bg-surface"
          >
            <AccountTrigger name={name} label={email} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium text-ink">{name}</span>
              <span className="block truncate text-[11px] text-muted">{email}</span>
            </span>
            <Icon icon={ChevronDown} size="xsm" color="secondary" />
          </button>
        )
      }
    />
  );

  if (compact) {
    return (
      <div className="flex flex-col items-center gap-2 border-t border-hairline pt-2">
        <ThemeModeSwitcher isCompact />
        {menu}
      </div>
    );
  }

  return (
    <div className="border-t border-hairline px-3 pt-3">
      <ThemeModeSwitcher />
      <div className="mt-3">{menu}</div>
    </div>
  );
}

function DefaultFooter({ email, isCollapsed }: { email: string; isCollapsed: boolean }) {
  const { isMobile } = useAppShellMobile();
  const compact = isCollapsed && !isMobile;
  const { isSigningOut, signOut } = useSignOut();

  // The local part is the most name-like thing a session gives us, and the
  // avatar reads better than the full address.
  const name = email.split("@")[0] ?? email;

  const menu = (
    <DropdownMenu
      placement="above"
      alignment="start"
      menuWidth={220}
      items={[
        {
          id: "sign-out",
          label: "Sign out",
          icon: <Icon icon={LogOut} size="sm" />,
          isDisabled: isSigningOut,
          onClick: signOut,
        },
      ]}
      renderTrigger={(trigger) =>
        compact ? (
          <button
            {...trigger}
            type="button"
            aria-label="Account"
            className="flex items-center justify-center rounded-control p-1 hover:bg-surface aria-expanded:bg-surface"
          >
            <AccountTrigger name={name} label={email} />
          </button>
        ) : (
          <button
            {...trigger}
            type="button"
            className="mt-2 flex w-full items-center gap-2 rounded-control p-1.5 text-left hover:bg-surface aria-expanded:bg-surface"
          >
            <AccountTrigger name={name} label={email} />
            <span className="min-w-0 flex-1 truncate text-xs text-ink">{email}</span>
            <Icon icon={ChevronDown} size="xsm" color="secondary" />
          </button>
        )
      }
    />
  );

  if (compact) {
    return (
      <div className="flex flex-col items-center gap-2 border-t border-hairline pt-2">
        <ThemeModeSwitcher isCompact />
        {menu}
      </div>
    );
  }

  return (
    <div className="border-t border-hairline px-3 pt-3">
      <ThemeModeSwitcher />
      {menu}
    </div>
  );
}

/**
 * The one app frame for both faces. The admin and the client differ in their
 * links, their context line, and whether the footer carries account screens,
 * never in the structure around them, so the navigation, the footer and the
 * mobile drawer stay identical.
 */
export function WorkspaceShell({
  home,
  context,
  contextSlot,
  navLabel,
  sections,
  email,
  name,
  accountMenu,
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
  /** When present, the footer becomes the account menu, which ends in Sign out. */
  accountMenu?: ShellAccountItem[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const { isMobile } = useAppShellMobile();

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

  const isActive = (item: ShellNavItem) =>
    item.exact
      ? pathname === item.href
      : pathname === item.href || pathname.startsWith(`${item.href}/`);

  return (
    <AppShell
      height="fill"
      variant="surface"
      contentPadding={6}
      sideNav={
        <div className="h-full w-full min-w-0 flex-1 md:flex-none md:border-r md:border-hairline md:bg-raised">
          <SideNav
            aria-label={navLabel}
            // The drawer renders its footer last in a block-level scroller, so
            // the account block would float under the links. A flex column
            // lets the footer's own top margin push it to the bottom edge.
            className="[&_nav]:flex [&_nav]:flex-col"
            collapsible={{ isCollapsed, onCollapsedChange: setCollapsed, hasButton: false }}
            header={<NavHeader home={home} context={context} isCollapsed={isCollapsed} />}
            topContent={
              <>
                {contextSlot ? (
                  <div className={isCollapsed && !isMobile ? "flex justify-center px-2 pb-2" : "px-2 pb-2"}>
                    {typeof contextSlot === "function" ? contextSlot(isCollapsed && !isMobile) : contextSlot}
                  </div>
                ) : null}
                <Divider />
              </>
            }
            footer={
              accountMenu ? (
                <AccountFooter
                  name={name?.trim() || email.split("@")[0] || email}
                  email={email}
                  isCollapsed={isCollapsed}
                  items={accountMenu}
                />
              ) : (
                <DefaultFooter email={email} isCollapsed={isCollapsed} />
              )
            }
          >
            {sections.map((section) => (
              <SideNavSection
                key={section.title}
                title={section.title}
                isHeaderHidden={section.isHeaderHidden}
              >
                {section.items.map((item) => (
                  <SideNavItem
                    key={item.href}
                    href={item.href}
                    label={item.label}
                    icon={item.icon}
                    isSelected={isActive(item)}
                    size="sm"
                  />
                ))}
              </SideNavSection>
            ))}
          </SideNav>
        </div>
      }
    >
      {children}
    </AppShell>
  );
}
