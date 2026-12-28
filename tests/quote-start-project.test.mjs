import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { PROJECT_FROM_QUOTE } from "@/lib/projects";

describe("the quote that starts a project", () => {
  test("keeps the press, the confirm and the link words", () => {
    expect(PROJECT_FROM_QUOTE.press).toBe("Start a project");
    expect(PROJECT_FROM_QUOTE.open).toBe("Open the project");
    expect(PROJECT_FROM_QUOTE.fromLabel).toBe("From quote");
    expect(PROJECT_FROM_QUOTE.confirm("Q-104")).toBe(
      "This starts a project from accepted quote Q-104.",
    );
    expect(PROJECT_FROM_QUOTE.existing.length).toBeGreaterThan(0);
    expect(PROJECT_FROM_QUOTE.notAccepted).toContain("accepted quote");
  });

  test("the quote page shows the press on an accepted quote with no project", () => {
    const page = readFileSync("app/(client)/quotes/[id]/page.tsx", "utf8");
    expect(page).toContain("getProjectForQuote");
    expect(page).toContain('data.status === "accepted"');
    expect(page).toContain("<StartProjectButton");
    expect(page).toContain("PROJECT_FROM_QUOTE.open");
    expect(page).toContain("defaultName={data.title}");
  });

  test("one press saves the person, the value and the quote link", () => {
    const action = readFileSync("app/(client)/projects/actions.ts", "utf8");
    expect(action).toContain("startProjectFromQuoteAction");
    expect(action).toContain('quote.data.status !== "accepted"');
    expect(action).toContain("quote.data.contactId");
    expect(action).toContain("quote.data.totalCents > 0 ? quote.data.totalCents : null");
    expect(action).toContain("quoteId,");
    expect(action).toContain("getProjectForQuote");

    const reader = readFileSync("lib/db/projects.ts", "utf8");
    expect(reader).toContain("quote_id");
    expect(reader).toContain("export async function getProjectForQuote");
    expect(reader).toContain("quote:quotes(id, number)");

    const button = readFileSync("components/client/projects/StartProjectButton.tsx", "utf8");
    expect(button).toContain("ConfirmDialog");
    expect(button).toContain('type: "loading"');
    expect(button).toContain("PROJECT_FROM_QUOTE.nameLabel");
    expect(button).toContain("router.push(`/projects/${result.id}`)");
  });

  test("the project page names the quote it came from", () => {
    const page = readFileSync("app/(client)/projects/[id]/page.tsx", "utf8");
    expect(page).toContain("getProjectQuoteSource");
    expect(page).toContain("PROJECT_FROM_QUOTE.fromLabel");
    expect(page).toContain("`/quotes/${projectQuote.id}`");
  });

  test("the migration links one project to one quote, checked by the tenant", () => {
    const sql = readFileSync("supabase/migrations/20261228140000_project_quote.sql", "utf8");
    expect(sql).toContain("add column if not exists quote_id uuid references public.quotes");
    expect(sql).toContain("on delete set null");
    expect(sql).toContain("projects_quote_once_idx");
    expect(sql).toContain("q.tenant_id = new.tenant_id");
    expect(sql).toContain("before insert or update of tenant_id, company_id, contact_id, quote_id");
  });
});
