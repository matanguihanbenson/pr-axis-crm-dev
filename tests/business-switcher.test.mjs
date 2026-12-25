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
import { SWITCHER_SLOT_COPY, switcherSlotState } from "@/lib/switcher-slots";

const switcher = readFileSync("components/client/BusinessSwitcher.tsx", "utf8");
const overlay = readFileSync("components/client/SwitchOverlay.tsx", "utf8");
const layout = readFileSync("app/(client)/layout.tsx", "utf8");
const frame = readFileSync("components/client/ClientAppFrame.tsx", "utf8");
const shell = readFileSync("components/client/AppShell.tsx", "utf8");
const membership = readFileSync("lib/db/membership.ts", "utf8");
const rootLayout = readFileSync("app/layout.tsx", "utf8");

test("switcher builds one slot row per open place for the owner", () => {
  assert.deepEqual(switcherSlotState({ canAddBusiness: true, availableSlots: 2 }), {
    kind: "slots",
    count: 2,
  });
  assert.deepEqual(switcherSlotState({ canAddBusiness: true, availableSlots: 0 }), { kind: "none" });
  assert.deepEqual(switcherSlotState({ canAddBusiness: true, availableSlots: -1 }), { kind: "none" });
  assert.equal(SWITCHER_SLOT_COPY.label, "Available Slot");
  assert.equal(SWITCHER_SLOT_COPY.description, "Add a business");
  assert.match(switcher, /switcherSlotState\(\{ canAddBusiness, availableSlots, slotsUnreadable \}\)/);
  assert.match(switcher, /Array\.from\(\{ length: slotState\.count \}/);
  assert.match(switcher, /label: SWITCHER_SLOT_COPY\.label/);
  assert.match(switcher, /description: SWITCHER_SLOT_COPY\.description/);
  assert.match(switcher, /onClick: \(\) => setAddOpen\(true\)/);
  assert.match(switcher, /<AddBusinessDialog open=\{addOpen\}/);
});

test("only the owner sees slot rows or the unreadable line", () => {
  assert.deepEqual(switcherSlotState({ canAddBusiness: false, availableSlots: 3 }), { kind: "none" });
  assert.deepEqual(
    switcherSlotState({ canAddBusiness: false, availableSlots: 3, slotsUnreadable: true }),
    { kind: "none" },
  );
  assert.deepEqual(
    switcherSlotState({ canAddBusiness: true, availableSlots: 0, slotsUnreadable: true }),
    { kind: "unreadable" },
  );
  assert.deepEqual(
    switcherSlotState({ canAddBusiness: true, availableSlots: Number.NaN }),
    { kind: "unreadable" },
  );
  assert.equal(SWITCHER_SLOT_COPY.unreadable, "Could not check your open slots.");
  assert.match(switcher, /slotState\.kind === "unreadable"/);
  assert.match(switcher, /type: "section" as const/);
  assert.match(switcher, /title: SWITCHER_SLOT_COPY\.unreadable/);
  assert.match(switcher, /items: \[\]/);
});

test("slot rows sit after the businesses and before the existing owner items", () => {
  const businessesAt = switcher.indexOf("...businesses.map");
  const slotsAt = switcher.indexOf("...slotItems");
  const noticeAt = switcher.indexOf("...slotNotice");
  const dividerAt = switcher.indexOf('{ type: "divider" as const }');
  const planAt = switcher.indexOf('id: "plan-payment"');
  const addAt = switcher.indexOf('id: "add-business"');
  assert.ok(businessesAt >= 0 && slotsAt > businessesAt);
  assert.ok(noticeAt > slotsAt);
  assert.ok(dividerAt > noticeAt && planAt > dividerAt && addAt > planAt);
  assert.match(switcher, /label: "Plan and payment"/);
  assert.match(switcher, /router\.push\("\/settings\?tab=money"\)/);
  assert.match(switcher, /label: ADD_BUSINESS_COPY\.item/);
});

test("layout reads slots and logos for the switcher and passes the read state to the app shell", () => {
  assert.match(layout, /readBusinessAddState\(supabase\)/);
  assert.match(layout, /readBusinessLogos\(/);
  assert.match(layout, /const isOwner = role === "client_admin"/);
  assert.match(layout, /const availableSlots = isOwner && addState\?\.ok \? addState\.data\.available : 0/);
  assert.match(layout, /const slotsUnreadable = isOwner && !addState\?\.ok/);
  assert.match(layout, /businesses=\{businessList\}/);
  assert.match(layout, /canAddBusiness=\{isOwner\}/);
  assert.match(layout, /availableSlots=\{availableSlots\}/);
  assert.match(layout, /slotsUnreadable=\{slotsUnreadable\}/);
  assert.match(frame, /availableSlots\?: number/);
  assert.match(frame, /slotsUnreadable\?: boolean/);
  assert.match(frame, /availableSlots=\{availableSlots\}/);
  assert.match(frame, /slotsUnreadable=\{slotsUnreadable\}/);
  assert.match(shell, /availableSlots\?: number/);
  assert.match(shell, /slotsUnreadable\?: boolean/);
  assert.match(shell, /availableSlots=\{availableSlots\}/);
  assert.match(shell, /slotsUnreadable=\{slotsUnreadable\}/);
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
