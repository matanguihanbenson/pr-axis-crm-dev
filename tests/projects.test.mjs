import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * Projects: work that runs for a while inside one business. A project saves
 * and reads back inside its business, a Member may use the list as on Visits,
 * a company block lists only that company's projects, a won deal fills the
 * three fields of Start a project, and the stage filter filters.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP projects test: Supabase environment is not set.");
} else {
  const {
    createProject,
    getProject,
    listContactCompanies,
    listProjectEvents,
    listProjectInvoices,
    listProjectQuotes,
    listProjectsForCompany,
    listProjectsForContact,
    listProjectsPage,
    saveProjectNotes,
    setProjectStage,
    updateProject,
  } = await import("@/lib/db/projects");
  const {
    PROJECTS_EMPTY,
    projectListAllowed,
    projectPrefillFromDeal,
    projectStageFilterItems,
  } = await import("@/lib/projects");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const tenants = [];
  const users = [];
  let tenantA;
  let tenantB;
  let ownerA;
  let memberA;
  let ownerB;
  let admin;
  let companyA1;
  let companyA2;
  let companyB;
  let contactA1;
  let contactA2;
  let contactB;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Projects QA ${label} ${stamp}`,
        slug: `projects-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "Asia/Manila",
        currency_code: "USD",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function makeUser(tenantId, label, role = "client_admin") {
    const email = `projects-${label}-${stamp}@example.com`;
    const password = `Projects-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    if (tenantId) {
      const member = await service
        .from("tenant_members")
        .insert({ tenant_id: tenantId, user_id: created.data.user.id, role });
      assert.equal(member.error, null, String(member.error));
      const profile = await service
        .from("profiles")
        .update({ tenant_id: tenantId, active_tenant_id: tenantId })
        .eq("id", created.data.user.id);
      assert.equal(profile.error, null, String(profile.error));
    } else {
      const profile = await service
        .from("profiles")
        .update({ role: "praxis_admin" })
        .eq("id", created.data.user.id);
      assert.equal(profile.error, null, String(profile.error));
    }
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    return { client: signed, userId: created.data.user.id, email };
  }

  async function makeCompany(tenantId, name) {
    const { data, error } = await service
      .from("companies")
      .insert({ tenant_id: tenantId, name })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeContact(tenantId, name, companyId) {
    const suffix = String(stamp + Math.floor(Math.random() * 100000)).slice(-8);
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone: `+1677${suffix}`,
        source: "manual",
        lifecycle: "lead",
        company_id: companyId,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    ownerA = await makeUser(tenantA, "owner-a", "client_admin");
    memberA = await makeUser(tenantA, "member-a", "client_user");
    ownerB = await makeUser(tenantB, "owner-b", "client_admin");
    admin = await makeUser(null, "admin", "praxis_admin");

    companyA1 = await makeCompany(tenantA, `Projects Co A1 ${stamp}`);
    companyA2 = await makeCompany(tenantA, `Projects Co A2 ${stamp}`);
    companyB = await makeCompany(tenantB, `Projects Co B ${stamp}`);
    contactA1 = await makeContact(tenantA, `Projects Person A1 ${stamp}`, companyA1);
    contactA2 = await makeContact(tenantA, `Projects Person A2 ${stamp}`, companyA2);
    contactB = await makeContact(tenantB, `Projects Person B ${stamp}`, companyB);
  });

  afterAll(async () => {
    for (const user of [ownerA, memberA, ownerB, admin]) {
      if (user?.client) await user.client.auth.signOut();
    }
    for (const id of tenants) {
      await service.from("tasks").delete().eq("tenant_id", id);
      await service.from("customer_invoices").delete().eq("tenant_id", id);
      await service.from("quotes").delete().eq("tenant_id", id);
      await service.from("projects").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
      await service.from("companies").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("a project saves and reads back inside its business", async () => {
    const created = await createProject(ownerA.client, tenantA, {
      name: `Website build ${stamp}`,
      companyId: companyA1,
      contactId: contactA1,
      valueCents: 500000,
      startDate: "2026-12-16",
      dueDate: "2027-01-30",
      stage: "plan",
      notes: "Six weeks in steps.",
    });
    assert.equal(created.ok, true, JSON.stringify(created));
    if (!created.ok) return;
    const projectId = created.data.id;

    const read = await getProject(ownerA.client, tenantA, projectId);
    assert.equal(read.ok, true, JSON.stringify(read));
    if (!read.ok) return;
    assert.equal(read.data?.name, `Website build ${stamp}`);
    assert.equal(read.data?.companyId, companyA1);
    assert.equal(read.data?.companyName, `Projects Co A1 ${stamp}`);
    assert.equal(read.data?.contactId, contactA1);
    assert.equal(read.data?.contactName, `Projects Person A1 ${stamp}`);
    assert.equal(read.data?.valueCents, 500000);
    assert.equal(read.data?.startDate, "2026-12-16");
    assert.equal(read.data?.dueDate, "2027-01-30");
    assert.equal(read.data?.stage, "plan");
    assert.equal(read.data?.notes, "Six weeks in steps.");

    const updated = await updateProject(ownerA.client, tenantA, projectId, {
      name: `Website build revised ${stamp}`,
      companyId: companyA1,
      contactId: null,
      valueCents: 750000,
      startDate: "2026-12-17",
      dueDate: "2027-02-15",
      stage: "in_progress",
      notes: "The deal grew.",
    });
    assert.equal(updated.ok, true, JSON.stringify(updated));
    if (updated.ok) assert.equal(updated.data.saved, true);

    const moved = await setProjectStage(ownerA.client, tenantA, projectId, "review");
    assert.equal(moved.ok, true, JSON.stringify(moved));
    const after = await getProject(ownerA.client, tenantA, projectId);
    assert.equal(after.ok, true);
    if (!after.ok) return;
    assert.equal(after.data?.name, `Website build revised ${stamp}`);
    assert.equal(after.data?.contactId, null);
    assert.equal(after.data?.valueCents, 750000);
    assert.equal(after.data?.stage, "review");
    assert.equal(after.data?.notes, "The deal grew.");

    // Another business cannot read or change the row, and the admin reads none.
    const foreign = await getProject(ownerB.client, tenantB, projectId);
    assert.equal(foreign.ok, true);
    if (foreign.ok) assert.equal(foreign.data, null);
    const foreignList = await ownerB.client.from("projects").select("id").eq("id", projectId);
    assert.equal(foreignList.error, null, String(foreignList.error));
    assert.deepEqual(foreignList.data, []);
    const foreignUpdate = await ownerB.client
      .from("projects")
      .update({ name: "Hijacked" })
      .eq("id", projectId)
      .select("id");
    assert.deepEqual(foreignUpdate.data, []);
    const adminRead = await admin.client.from("projects").select("id").eq("tenant_id", tenantA);
    assert.equal(adminRead.error, null, String(adminRead.error));
    assert.deepEqual(adminRead.data, []);

    // A link to another business's company is refused by the database trigger.
    const badRef = await createProject(ownerA.client, tenantA, {
      name: `Bad ref ${stamp}`,
      companyId: companyB,
      contactId: null,
      valueCents: null,
      startDate: null,
      dueDate: null,
      stage: "plan",
      notes: null,
    });
    assert.equal(badRef.ok, false, "a foreign company id is refused");
  });

  test("a Member is allowed the Projects list under the same rule Visits uses", async () => {
    assert.equal(projectListAllowed("client_user"), true);
    assert.equal(projectListAllowed("client_admin"), true);
    assert.equal(projectListAllowed("praxis_admin"), false);

    const pageSource = readFileSync("app/(client)/projects/page.tsx", "utf8");
    assert.match(pageSource, /if \(!projectListAllowed\(role\)\) notFound\(\);/);
    const detailSource = readFileSync("app/(client)/projects/[id]/page.tsx", "utf8");
    assert.match(detailSource, /if \(!projectListAllowed\(role\)\) notFound\(\);/);
    // Visits has no Owner-only rule for a Member, so the list follows it.
    const visitsSource = readFileSync("app/(client)/visits/page.tsx", "utf8");
    assert.doesNotMatch(visitsSource, /if \(!can\(role, "settings\.write"\)\) notFound\(\)/);

    const made = await createProject(memberA.client, tenantA, {
      name: `Member project ${stamp}`,
      companyId: companyA1,
      contactId: contactA1,
      valueCents: 120000,
      startDate: "2026-12-18",
      dueDate: "2026-12-31",
      stage: "plan",
      notes: null,
    });
    assert.equal(made.ok, true, JSON.stringify(made));
    if (made.ok) {
      const read = await getProject(memberA.client, tenantA, made.data.id);
      assert.equal(read.ok, true);
      if (read.ok) assert.equal(read.data?.name, `Member project ${stamp}`);
    }
  });

  test("the block on a company page lists that company's projects only", async () => {
    const blockCompany = await makeCompany(tenantA, `Block Co A ${stamp}`);
    const inBlock = await createProject(ownerA.client, tenantA, {
      name: `Block project ${stamp}`,
      companyId: blockCompany,
      contactId: contactA1,
      valueCents: null,
      startDate: null,
      dueDate: "2027-03-01",
      stage: "plan",
      notes: null,
    });
    assert.equal(inBlock.ok, true, JSON.stringify(inBlock));
    const otherCompany = await createProject(ownerA.client, tenantA, {
      name: `Other company project ${stamp}`,
      companyId: companyA2,
      contactId: contactA2,
      valueCents: null,
      startDate: null,
      dueDate: null,
      stage: "plan",
      notes: null,
    });
    assert.equal(otherCompany.ok, true, JSON.stringify(otherCompany));
    const foreign = await createProject(ownerB.client, tenantB, {
      name: `Foreign block project ${stamp}`,
      companyId: companyB,
      contactId: contactB,
      valueCents: null,
      startDate: null,
      dueDate: null,
      stage: "plan",
      notes: null,
    });
    assert.equal(foreign.ok, true, JSON.stringify(foreign));

    const block = await listProjectsForCompany(ownerA.client, tenantA, blockCompany);
    assert.equal(block.ok, true, JSON.stringify(block));
    if (!block.ok) return;
    assert.deepEqual(block.data.map((row) => row.name), [`Block project ${stamp}`]);

    // The same company id from another business returns nothing.
    const crossed = await listProjectsForCompany(ownerB.client, tenantB, blockCompany);
    assert.equal(crossed.ok, true);
    if (crossed.ok) assert.deepEqual(crossed.data, []);

    const personBlock = await listProjectsForContact(ownerA.client, tenantA, contactA1);
    assert.equal(personBlock.ok, true, JSON.stringify(personBlock));
    if (personBlock.ok) {
      assert.equal(personBlock.data.some((row) => row.name === `Other company project ${stamp}`), false);
      assert.equal(personBlock.data.some((row) => row.name === `Foreign block project ${stamp}`), false);
      assert.equal(personBlock.data.some((row) => row.name === `Block project ${stamp}`), true);
    }

    const companySource = readFileSync("app/(client)/companies/[id]/page.tsx", "utf8");
    assert.match(companySource, /<ProjectsBlock/);
    const personSource = readFileSync("components/client/ContactPageBlocks.tsx", "utf8");
    assert.match(personSource, /<ProjectsBlock/);
  });

  test("a deal's Start a project fills the three fields from the deal", async () => {
    const deal = {
      contact_id: contactA1,
      contact_name: `Deal person ${stamp}`,
      value_amount: "1250.50",
    };
    const company = { id: companyA1, label: `Projects Co A1 ${stamp}` };
    const defaults = projectPrefillFromDeal(deal, company);
    assert.deepEqual(defaults.company, company);
    assert.deepEqual(defaults.contact, { id: contactA1, label: `Deal person ${stamp}` });
    assert.equal(defaults.value, 1250.5);
    assert.equal(defaults.name, undefined, "the name is not prefilled");
    assert.equal(projectPrefillFromDeal({ ...deal, value_amount: null }, null).value, null);

    const companies = await listContactCompanies(ownerA.client, tenantA, [contactA1]);
    assert.equal(companies.ok, true, JSON.stringify(companies));
    if (companies.ok) {
      assert.deepEqual(companies.data[contactA1], company);
    }

    const archiveSource = readFileSync("app/(client)/pipeline/archive/page.tsx", "utf8");
    assert.match(archiveSource, /Start a project/);
    assert.match(archiveSource, /row\.contact_lifecycle === "won" && projectsOn/);
    assert.match(archiveSource, /projectPrefillFromDeal\(row, companies\[row\.contact_id\]/);
  });

  test("the stage filter filters and the count per stage matches the rows", async () => {
    const plan = await createProject(ownerA.client, tenantA, {
      name: `Filter plan ${stamp}`,
      companyId: null,
      contactId: null,
      valueCents: null,
      startDate: null,
      dueDate: null,
      stage: "plan",
      notes: null,
    });
    const review = await createProject(ownerA.client, tenantA, {
      name: `Filter review ${stamp}`,
      companyId: null,
      contactId: null,
      valueCents: null,
      startDate: null,
      dueDate: null,
      stage: "review",
      notes: null,
    });
    const done = await createProject(ownerA.client, tenantA, {
      name: `Filter done ${stamp}`,
      companyId: null,
      contactId: null,
      valueCents: null,
      startDate: null,
      dueDate: null,
      stage: "done",
      notes: null,
    });
    assert.equal(plan.ok && review.ok && done.ok, true);

    const all = await listProjectsPage(ownerA.client, tenantA);
    assert.equal(all.ok, true, JSON.stringify(all));
    if (!all.ok) return;
    assert.equal(
      all.data.rows.some((row) => row.name === `Filter review ${stamp}`),
      true,
    );
    assert.equal(all.data.total, Object.values(all.data.counts).reduce((sum, count) => sum + count, 0));
    assert.equal(all.data.counts.review >= 1, true);
    assert.equal(all.data.counts.plan >= 1, true);
    assert.equal(all.data.counts.done >= 1, true);
    assert.equal(all.data.pageCount, Math.max(1, Math.ceil(all.data.total / 50)));

    const filtered = await listProjectsPage(ownerA.client, tenantA, { stage: "review" });
    assert.equal(filtered.ok, true, JSON.stringify(filtered));
    if (!filtered.ok) return;
    assert.equal(filtered.data.rows.length > 0, true);
    assert.equal(filtered.data.rows.every((row) => row.stage === "review"), true);
    assert.equal(filtered.data.rows.some((row) => row.name === `Filter review ${stamp}`), true);
    assert.equal(filtered.data.rows.some((row) => row.name === `Filter plan ${stamp}`), false);
    assert.equal(filtered.data.rows.some((row) => row.name === `Filter done ${stamp}`), false);
    assert.equal(filtered.data.total, filtered.data.rows.length);
    assert.equal(filtered.data.total, filtered.data.counts.review);

    const items = projectStageFilterItems(filtered.data.counts, "review");
    assert.equal(items[0].label, `All (${Object.values(filtered.data.counts).reduce((sum, count) => sum + count, 0)})`);
    assert.equal(items.find((item) => item.value === "review")?.isActive, true);
    assert.equal(items.find((item) => item.value === "plan")?.isActive, false);
    assert.equal(PROJECTS_EMPTY.company, "No project is set up for this company yet.");
  });

  test("the list holds 50 projects a page", async () => {
    const rows = Array.from({ length: 51 }, (_, index) => ({
      tenant_id: tenantA,
      name: `Page project ${index} ${stamp}`,
      stage: "plan",
    }));
    const inserted = await service.from("projects").insert(rows).select("id");
    assert.equal(inserted.error, null, String(inserted.error));

    const first = await listProjectsPage(ownerA.client, tenantA, { page: 1 });
    const second = await listProjectsPage(ownerA.client, tenantA, { page: 2 });
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.equal(second.ok, true, JSON.stringify(second));
    if (!first.ok || !second.ok) return;
    assert.equal(first.data.rows.length, 50);
    assert.equal(first.data.pageCount, Math.max(1, Math.ceil(first.data.total / 50)));
    assert.equal(second.data.rows.length, first.data.total - 50);
    const ids = [...first.data.rows, ...second.data.rows].map((row) => row.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.length, first.data.total);
  });

  test("the project page blocks show only that project's and that business's rows", async () => {
    const { listTasks } = await import("@/lib/db/tasks");
    const project = await createProject(ownerA.client, tenantA, {
      name: `Blocks project ${stamp}`,
      companyId: companyA1,
      contactId: contactA1,
      valueCents: null,
      startDate: null,
      dueDate: null,
      stage: "plan",
      notes: null,
    });
    assert.equal(project.ok, true, JSON.stringify(project));
    if (!project.ok) return;
    const otherProject = await createProject(ownerA.client, tenantA, {
      name: `Blocks other project ${stamp}`,
      companyId: companyA2,
      contactId: contactA2,
      valueCents: null,
      startDate: null,
      dueDate: null,
      stage: "plan",
      notes: null,
    });
    assert.equal(otherProject.ok, true, JSON.stringify(otherProject));
    if (!otherProject.ok) return;
    const foreignProject = await createProject(ownerB.client, tenantB, {
      name: `Blocks foreign project ${stamp}`,
      companyId: companyB,
      contactId: contactB,
      valueCents: null,
      startDate: null,
      dueDate: null,
      stage: "plan",
      notes: null,
    });
    assert.equal(foreignProject.ok, true, JSON.stringify(foreignProject));
    if (!foreignProject.ok) return;

    const ownTask = await ownerA.client.from("tasks").insert({
      tenant_id: tenantA,
      title: `Project task ${stamp}`,
      due_date: "2027-01-05",
      project_id: project.data.id,
    }).select("id").single();
    assert.equal(ownTask.error, null, String(ownTask.error));
    const otherTask = await ownerA.client.from("tasks").insert({
      tenant_id: tenantA,
      title: `Other project task ${stamp}`,
      due_date: "2027-01-05",
      project_id: otherProject.data.id,
    }).select("id").single();
    assert.equal(otherTask.error, null, String(otherTask.error));
    const foreignTask = await service.from("tasks").insert({
      tenant_id: tenantB,
      title: `Foreign project task ${stamp}`,
      due_date: "2027-01-05",
      project_id: foreignProject.data.id,
    }).select("id").single();
    assert.equal(foreignTask.error, null, String(foreignTask.error));

    const ownQuote = await service.from("quotes").insert({
      tenant_id: tenantA,
      contact_id: contactA1,
      title: `Project quote ${stamp}`,
    }).select("id").single();
    assert.equal(ownQuote.error, null, String(ownQuote.error));
    const otherQuote = await service.from("quotes").insert({
      tenant_id: tenantA,
      contact_id: contactA2,
      title: `Other company quote ${stamp}`,
    }).select("id").single();
    assert.equal(otherQuote.error, null, String(otherQuote.error));
    const foreignQuote = await service.from("quotes").insert({
      tenant_id: tenantB,
      contact_id: contactB,
      title: `Foreign quote ${stamp}`,
    }).select("id").single();
    assert.equal(foreignQuote.error, null, String(foreignQuote.error));

    const ownInvoice = await service.from("customer_invoices").insert({
      tenant_id: tenantA,
      number: `INV-PROJ-${stamp}-1`,
      company_id: companyA1,
      contact_id: contactA1,
      issue_date: "2026-12-15",
      due_date: "2027-01-15",
      total_cents: 12000,
    }).select("id").single();
    assert.equal(ownInvoice.error, null, String(ownInvoice.error));
    const otherInvoice = await service.from("customer_invoices").insert({
      tenant_id: tenantA,
      number: `INV-PROJ-${stamp}-2`,
      company_id: companyA2,
      contact_id: contactA2,
      issue_date: "2026-12-15",
      due_date: "2027-01-15",
      total_cents: 22000,
    }).select("id").single();
    assert.equal(otherInvoice.error, null, String(otherInvoice.error));
    const foreignInvoice = await service.from("customer_invoices").insert({
      tenant_id: tenantB,
      number: `INV-PROJ-${stamp}-3`,
      company_id: companyB,
      contact_id: contactB,
      issue_date: "2026-12-15",
      due_date: "2027-01-15",
      total_cents: 32000,
    }).select("id").single();
    assert.equal(foreignInvoice.error, null, String(foreignInvoice.error));

    const tasks = await listTasks(ownerA.client, tenantA, { projectId: project.data.id });
    assert.equal(tasks.ok, true, JSON.stringify(tasks));
    if (tasks.ok) {
      assert.deepEqual(tasks.data.rows.map((row) => row.title), [`Project task ${stamp}`]);
      assert.equal(tasks.data.rows[0].project?.id, project.data.id);
    }
    const foreignTasks = await listTasks(ownerB.client, tenantB, { projectId: project.data.id });
    assert.equal(foreignTasks.ok, true);
    if (foreignTasks.ok) assert.equal(foreignTasks.data.total, 0);

    const quotes = await listProjectQuotes(ownerA.client, tenantA, {
      companyId: companyA1,
      contactId: contactA1,
    });
    assert.equal(quotes.ok, true, JSON.stringify(quotes));
    if (quotes.ok) {
      const ids = quotes.data.map((row) => row.id);
      assert.equal(ids.includes(ownQuote.data.id), true);
      assert.equal(ids.includes(otherQuote.data.id), false);
      assert.equal(ids.includes(foreignQuote.data.id), false);
    }
    const foreignQuotes = await listProjectQuotes(ownerB.client, tenantB, {
      companyId: companyA1,
      contactId: contactA1,
    });
    assert.equal(foreignQuotes.ok, true);
    if (foreignQuotes.ok) assert.deepEqual(foreignQuotes.data, []);

    const invoices = await listProjectInvoices(ownerA.client, tenantA, {
      companyId: companyA1,
      contactId: contactA1,
    });
    assert.equal(invoices.ok, true, JSON.stringify(invoices));
    if (invoices.ok) {
      const ids = invoices.data.map((row) => row.id);
      assert.equal(ids.includes(ownInvoice.data.id), true);
      assert.equal(ids.includes(otherInvoice.data.id), false);
      assert.equal(ids.includes(foreignInvoice.data.id), false);
    }
    const foreignInvoices = await listProjectInvoices(ownerB.client, tenantB, {
      companyId: companyA1,
      contactId: contactA1,
    });
    assert.equal(foreignInvoices.ok, true);
    if (foreignInvoices.ok) assert.deepEqual(foreignInvoices.data, []);
  });

  test("a stage change writes a timeline row with the day and who", async () => {
    const created = await createProject(ownerA.client, tenantA, {
      name: `Timeline stage ${stamp}`,
      companyId: companyA1,
      contactId: contactA1,
      valueCents: null,
      startDate: null,
      dueDate: null,
      stage: "plan",
      notes: null,
    });
    assert.equal(created.ok, true, JSON.stringify(created));
    if (!created.ok) return;
    const moved = await setProjectStage(ownerA.client, tenantA, created.data.id, "review");
    assert.equal(moved.ok, true, JSON.stringify(moved));

    const events = await listProjectEvents(ownerA.client, tenantA, created.data.id);
    assert.equal(events.ok, true, JSON.stringify(events));
    if (!events.ok) return;
    const kinds = events.data.map((event) => event.kind);
    assert.equal(kinds.includes("created"), true);
    const stageEvent = events.data.find((event) => event.kind === "stage_changed");
    assert.ok(stageEvent, "the stage change wrote a timeline row");
    assert.equal(stageEvent.fromStage, "plan");
    assert.equal(stageEvent.toStage, "review");
    assert.equal(stageEvent.actorId, ownerA.userId);
    assert.equal(stageEvent.actorLabel.length > 0, true);
    assert.equal(Number.isNaN(Date.parse(stageEvent.createdAt)), false);

    const foreignEvents = await listProjectEvents(ownerB.client, tenantB, created.data.id);
    assert.equal(foreignEvents.ok, true);
    if (foreignEvents.ok) assert.deepEqual(foreignEvents.data, []);
  });

  test("a note saves, reads back, and records who changed it", async () => {
    const created = await createProject(ownerA.client, tenantA, {
      name: `Notes project ${stamp}`,
      companyId: companyA1,
      contactId: contactA1,
      valueCents: null,
      startDate: null,
      dueDate: null,
      stage: "plan",
      notes: null,
    });
    assert.equal(created.ok, true, JSON.stringify(created));
    if (!created.ok) return;
    const note = `Bring the copy on Monday ${stamp}.`;
    const saved = await saveProjectNotes(ownerA.client, tenantA, created.data.id, note);
    assert.equal(saved.ok, true, JSON.stringify(saved));
    if (saved.ok) assert.equal(saved.data.saved, true);
    const read = await getProject(ownerA.client, tenantA, created.data.id);
    assert.equal(read.ok, true);
    if (read.ok) assert.equal(read.data?.notes, note);

    const events = await listProjectEvents(ownerA.client, tenantA, created.data.id);
    assert.equal(events.ok, true);
    if (events.ok) {
      const noteEvent = events.data.find((event) => event.kind === "notes_changed");
      assert.ok(noteEvent, "the note save wrote a timeline row");
      assert.equal(noteEvent.actorId, ownerA.userId);
    }
    const other = await saveProjectNotes(ownerB.client, tenantB, created.data.id, "Hijacked");
    assert.equal(other.ok, true);
    if (other.ok) assert.equal(other.data.saved, false);
    const after = await getProject(ownerA.client, tenantA, created.data.id);
    assert.equal(after.ok, true);
    if (after.ok) assert.equal(after.data?.notes, note);
  });

  test("the page refuses another business's project id", async () => {
    const created = await createProject(ownerA.client, tenantA, {
      name: `Private project ${stamp}`,
      companyId: companyA1,
      contactId: contactA1,
      valueCents: null,
      startDate: null,
      dueDate: null,
      stage: "plan",
      notes: null,
    });
    assert.equal(created.ok, true, JSON.stringify(created));
    if (!created.ok) return;
    const read = await getProject(ownerB.client, tenantB, created.data.id);
    assert.equal(read.ok, true, JSON.stringify(read));
    if (read.ok) assert.equal(read.data, null);
    const events = await listProjectEvents(ownerB.client, tenantB, created.data.id);
    assert.equal(events.ok, true);
    if (events.ok) assert.deepEqual(events.data, []);
    const pageSource = readFileSync("app/(client)/projects/[id]/page.tsx", "utf8");
    assert.match(pageSource, /if \(!project\) notFound\(\);/);
  });

  test("Projects has its own feature key and menu entry", async () => {
    const { MODULES, buildNav, featureKey, getModule } = await import("@/lib/modules");
    const core = getModule("core_crm");
    assert.ok(core);
    const feature = core.features.find((entry) => entry.id === "projects");
    assert.ok(feature, "the projects feature is registered");
    assert.equal(feature.defaultEnabled, true);
    assert.equal(feature.route, "/projects");
    assert.equal(featureKey("core_crm", "projects"), "core_crm:projects");
    assert.equal(MODULES.find((module) => module.id === "core_crm")?.tables.includes("projects"), true);

    const without = buildNav(["core_crm"], ["core_crm:contacts"]);
    assert.equal(without.some((route) => route.href === "/projects"), false);
    const withFeature = buildNav(["core_crm"], ["core_crm:projects"]);
    const projectRoute = withFeature.find((route) => route.href === "/projects");
    assert.ok(projectRoute);
    assert.equal(projectRoute.label, "Projects");
    assert.equal(projectRoute.icon, "projects");

    const pageSource = readFileSync("app/(client)/projects/page.tsx", "utf8");
    assert.match(pageSource, /requireFeatureEnabled\(tenant\.id, "core_crm", "projects"\)/);
    const detailSource = readFileSync("app/(client)/projects/[id]/page.tsx", "utf8");
    assert.match(detailSource, /requireFeatureEnabled\(tenant\.id, "core_crm", "projects"\)/);
  });
}
