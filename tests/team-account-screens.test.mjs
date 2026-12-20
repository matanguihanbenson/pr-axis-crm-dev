import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACCOUNT_CLOSE_WORDS } from "@/lib/account-close";
import { TEAM_WORDS } from "@/lib/db/team";
import { teamNoticeHref } from "@/lib/notifications";

const teamPeople = readFileSync("components/client/team/TeamPeople.tsx", "utf8");
const closeCard = readFileSync("components/client/CloseAccountCard.tsx", "utf8");
const settingsPage = readFileSync("app/(client)/settings/page.tsx", "utf8");
const notificationFeed = readFileSync("lib/db/notification-feed.ts", "utf8");
const notificationsPage = readFileSync("app/(client)/notifications/page.tsx", "utf8");
const guides = readFileSync("lib/guides-content.ts", "utf8");

function article(slug) {
  const marker = `slug: "${slug}"`;
  const start = guides.indexOf(marker);
  assert.ok(start >= 0, `help article ${slug} is present`);
  const next = guides.indexOf("\n  {\n    topic:", start + marker.length);
  return guides.slice(start, next > start ? next : undefined);
}

test("the Team screen has the optional reason, leave action, last-owner line and loading toasts", () => {
  assert.match(teamPeople, /label="Reason \(optional\)"/);
  assert.match(teamPeople, /maxLength=\{240\}/);
  assert.match(teamPeople, /reason: reason\.trim\(\) \|\| undefined/);
  assert.match(teamPeople, /leaveBusinessAction/);
  assert.match(teamPeople, /\{TEAM_WORDS\.leaveBusiness\}/);
  assert.match(teamPeople, /description=\{TEAM_WORDS\.leaveConfirm\(businessName\)\}/);
  assert.match(teamPeople, /TEAM_WORDS\.lastOwnerOf\(businessName\)/);
  assert.match(teamPeople, /type: "loading",\s*title: TEAM_WORDS\.removeLoading\(name\)/);
  assert.match(teamPeople, /type: "loading",\s*title: TEAM_WORDS\.leaveLoading\(businessName\)/);
  assert.match(teamPeople, /role="alert"/);
  assert.ok(
    teamPeople.indexOf("toast.success(TEAM_WORDS.removeDone") >
      teamPeople.indexOf("await removePersonAction"),
    "the removed outcome waits for the server",
  );
  assert.ok(
    teamPeople.indexOf("toast.success(TEAM_WORDS.leaveDone") >
      teamPeople.indexOf("await leaveBusinessAction"),
    "the left outcome waits for the server",
  );

  assert.equal(TEAM_WORDS.leaveBusiness, "Leave this business");
  assert.equal(
    TEAM_WORDS.lastOwnerOf("Acme Studio"),
    "You are the only owner of Acme Studio. Make another owner first.",
  );
  assert.equal(
    TEAM_WORDS.leaveConfirm("Acme Studio"),
    "Leave Acme Studio? You lose access at once. Your work stays.",
  );
  assert.equal(TEAM_WORDS.removeLoading("Ana"), "Removing Ana...");
  assert.equal(TEAM_WORDS.leaveLoading("Acme Studio"), "Leaving Acme Studio...");
});

test("the account close card has the plain confirm, loading toast and refusal line", () => {
  assert.match(closeCard, /closeOwnAccountAction/);
  assert.match(closeCard, /type: "loading",\s*title: ACCOUNT_CLOSE_WORDS\.closeLoading/);
  assert.match(closeCard, /setError\(result\.error\)/);
  assert.match(closeCard, /role="alert"/);
  assert.match(closeCard, /router\.replace\("\/login"\)/);
  assert.ok(
    closeCard.indexOf("toast.success(ACCOUNT_CLOSE_WORDS.closeDone") >
      closeCard.indexOf("await closeOwnAccountAction"),
    "the closed outcome waits for the server",
  );
  assert.ok(
    closeCard.indexOf("setError(result.error)") >
      closeCard.indexOf("await closeOwnAccountAction"),
    "the refusal line shows after the server answers",
  );
  assert.match(settingsPage, /<CloseAccountCard \/>/);

  assert.equal(ACCOUNT_CLOSE_WORDS.close, "Close my account");
  assert.equal(ACCOUNT_CLOSE_WORDS.closeLoading, "Closing your account...");
  assert.match(ACCOUNT_CLOSE_WORDS.closeConfirm, /lose access to all your businesses at once/);
  assert.match(ACCOUNT_CLOSE_WORDS.closeConfirm, /Your data stays\./);
  assert.match(ACCOUNT_CLOSE_WORDS.closeConfirm, /support can restore your account within 30 days/);
  assert.match(ACCOUNT_CLOSE_WORDS.lastOwner("Acme Studio"), /Make another owner first\./);
});

test("team notices link to the team page or the business picker", () => {
  assert.equal(teamNoticeHref("handover", "affected"), "/settings/users");
  assert.equal(teamNoticeHref("role_changed", "affected"), "/settings/users");
  assert.equal(teamNoticeHref("removed", "owner"), "/settings/users");
  assert.equal(teamNoticeHref("left", "owner"), "/settings/users");
  assert.equal(teamNoticeHref("removed", "affected"), "/choose-business");
  assert.equal(teamNoticeHref("left", "affected"), "/choose-business");
  assert.match(notificationFeed, /href: teamNoticeHref\(row\.kind, row\.audience\)/);
  assert.match(notificationsPage, /team notices appear here/);
});

test("the Team, Settings and Notifications help articles match the new screens", () => {
  const team = article("team");
  assert.match(team, /Reason \(optional\)/);
  assert.match(team, /Leave this business/);
  assert.match(team, /The app sends a notice/);
  assert.match(team, /Choose a business/);
  assert.doesNotMatch(team, /sends no message|gives no reason|Tell them yourself/);

  const settings = article("settings");
  assert.match(settings, /Close my account/);
  assert.match(settings, /Closing your account\.\.\./);
  assert.match(
    settings,
    /You lose access to all your businesses at once\. Your data stays\. pr-axis support can restore your account within 30 days\./,
  );

  const notices = article("the-notifications-page");
  assert.match(notices, /team notices/);
  assert.match(notices, /Choose a business/);

  assert.doesNotMatch(guides, /sends no message|gives no reason|Tell them yourself/);
});
