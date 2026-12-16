import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  SWITCH_OVERLAY_FADE_MS,
  SWITCH_OVERLAY_MIN_MS,
  SwitchOverlay,
} from "@/components/client/SwitchOverlay";

const switcher = readFileSync("components/client/BusinessSwitcher.tsx", "utf8");
const overlay = readFileSync("components/client/SwitchOverlay.tsx", "utf8");
const layout = readFileSync("app/(client)/layout.tsx", "utf8");
const frame = readFileSync("components/client/ClientAppFrame.tsx", "utf8");
const shell = readFileSync("components/client/AppShell.tsx", "utf8");
const membership = readFileSync("lib/db/membership.ts", "utf8");
const rootLayout = readFileSync("app/layout.tsx", "utf8");

test("switcher shows [+] Available Slot rows only when the plan or slots allow another business", () => {
  assert.match(switcher, /const slotCount = canAddBusiness \? Math\.max\(0, Math\.floor\(availableSlots\)\) : 0;/);
  assert.match(switcher, /label: "\[\+\] Available Slot"/);
  assert.match(switcher, /onClick: \(\) => setAddOpen\(true\)/);
  assert.match(switcher, /\.\.\.slotItems/);
  assert.match(switcher, /ADD_BUSINESS_COPY\.item/);
  assert.match(switcher, /<AddBusinessDialog open=\{addOpen\}/);
});

test("layout reads slots and logos for the switcher and passes them to the app shell", () => {
  assert.match(layout, /readBusinessAddState\(supabase\)/);
  assert.match(layout, /readBusinessLogos\(/);
  assert.match(layout, /availableSlots=\{addState\?\.ok \? addState\.data\.available : 0\}/);
  assert.match(layout, /businesses=\{businessList\}/);
  assert.match(layout, /canAddBusiness=\{role === "client_admin"\}/);
  assert.match(frame, /availableSlots\?: number/);
  assert.match(frame, /availableSlots=\{availableSlots\}/);
  assert.match(shell, /availableSlots\?: number/);
  assert.match(shell, /availableSlots=\{availableSlots\}/);
  assert.match(membership, /export async function readBusinessLogos/);
  assert.match(membership, /logo_url/);
});

test("switching refreshes the router so cached business data drops", () => {
  assert.match(switcher, /router\.refresh\(\)/);
  assert.doesNotMatch(switcher, /location\.reload/);
  assert.match(switcher, /switchTenantAction\(business\.tenantId\)/);
});

test("overlay centers a logo or the PR-AXIS fallback and shows the target name", () => {
  assert.ok(SWITCH_OVERLAY_MIN_MS >= 400);
  assert.ok(SWITCH_OVERLAY_FADE_MS >= 150);
  const withLogo = renderToStaticMarkup(
    createElement(SwitchOverlay, {
      businessName: "Maple Plumbing",
      logoUrl: "https://example.com/logo.png",
      isLeaving: false,
    }),
  );
  assert.match(withLogo, /fixed inset-0 z-50 flex flex-col items-center justify-center/);
  assert.match(withLogo, /bg-bg/);
  assert.match(withLogo, /Switching to Maple Plumbing\.\.\./);
  assert.match(withLogo, /src="https:\/\/example\.com\/logo\.png"/);
  assert.match(withLogo, /motion-reduce:transition-none/);

  const withoutLogo = renderToStaticMarkup(
    createElement(SwitchOverlay, {
      businessName: "Second Shop",
      logoUrl: null,
      isLeaving: true,
    }),
  );
  assert.match(withoutLogo, /pr-axis/);
  assert.match(withoutLogo, /Switching to Second Shop\.\.\./);
  assert.match(withoutLogo, /opacity-0/);
});

test("overlay provider shows one overlay, honors reduced motion, and hides plainly on failure", () => {
  assert.match(rootLayout, /<SwitchOverlayProvider>\{children\}<\/SwitchOverlayProvider>/);
  assert.match(overlay, /createContext<SwitchOverlayApi \| null>\(null\)/);
  assert.match(overlay, /const \[target, setTarget\] = useState<SwitchOverlayTarget \| null>\(null\)/);
  assert.match(overlay, /\{target \? \(\s*<SwitchOverlay/);
  assert.match(overlay, /prefersReducedMotion\(\)/);
  assert.match(overlay, /"\(prefers-reduced-motion: reduce\)"/);
  assert.match(switcher, /if \(business\.isActive \|\| busyRef\.current \|\| isSwitching\) return;/);
  assert.match(switcher, /overlay\.show\(\{ businessName: business\.businessName, logoUrl: business\.logoUrl \?\? null \}\)/);
  assert.match(switcher, /toast\.error\("Could not switch business", result\.error\)/);
  assert.match(switcher, /The switch did not work\. Try again\./);
  assert.match(switcher, /overlay\.hide\(\)/);
  assert.match(switcher, /await wait\(remaining\)/);
  assert.match(switcher, /overlay\.finish\(\)/);
});
