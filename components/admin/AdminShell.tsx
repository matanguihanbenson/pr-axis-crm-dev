"use client";

import { Icon } from "@astryxdesign/core/Icon";
import {
  Building2,
  KeyRound,
  LayoutDashboard,
  Settings2,
  ShieldCheck,
  User,
} from "lucide-react";
import type { ReactNode } from "react";
import { WorkspaceShell, type ShellNavItem } from "@/components/shared/WorkspaceShell";

// One array. Adding a screen means adding one object here.
// Workflows and Reports join this list when their pages land (build spec §6, §7).
const LINKS: ShellNavItem[] = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/clients", label: "Clients", icon: Building2 },
  { href: "/admin/system", label: "System", icon: Settings2 },
];

const ACCOUNT_MENU = [
  { id: "profile", label: "Profile", href: "/admin/profile", icon: <Icon icon={User} size="sm" /> },
  {
    id: "change-password",
    label: "Change password",
    href: "/admin/account/password",
    icon: <Icon icon={KeyRound} size="sm" />,
  },
  {
    id: "two-factor",
    label: "Two-factor authentication",
    href: "/admin/account/two-factor",
    icon: <Icon icon={ShieldCheck} size="sm" />,
  },
] satisfies Array<{ id: string; label: string; href: string; icon: ReactNode }>;

export function AdminShell({
  name,
  email,
  children,
}: {
  name?: string;
  email: string;
  children: ReactNode;
}) {
  return (
    <WorkspaceShell
      home="/admin"
      context="Admin"
      navLabel="Admin"
      sections={[{ title: "Admin", items: LINKS, isHeaderHidden: true }]}
      email={email}
      name={name}
      accountMenu={ACCOUNT_MENU}
    >
      {children}
    </WorkspaceShell>
  );
}
