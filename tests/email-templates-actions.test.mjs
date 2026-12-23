import { afterAll, beforeAll, beforeEach, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

/**
 * Email templates through the server actions: save, edit, delete and list stay
 * inside one business; a preview uses that business's own facts and sample
 * customer values; a test send goes only to the signed-in address. The provider
 * for the one real send path is a test double, so no email leaves the machine.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP email template actions test: Supabase environment is not set.");
} else {
  process.env.PLATFORM_EMAIL_FROM = "pr-axis <onboarding@example.com>";

  mock.module("server-only", () => ({}));
  mock.module("next/cache", () => ({ revalidatePath: () => {} }));

  let session;
  let sentCalls = [];
  let sendAnswer = { ok: true };

  mock.module("@/lib/auth/session", () => ({
    getClientSession: async () => session,
  }));

  mock.module("@/lib/errors/log", () => ({
    failAction: async (error, _context, fallback) => fallback ?? error.message,
    logHealthEvent: async () => {},
    logAuditFailure: async () => {},
  }));

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  mock.module("@/lib/supabase/server", () => ({
    getServerSupabase: async () => service,
  }));
  mock.module("@/lib/supabase/admin", () => ({
    getAdminSupabase: () => service,
  }));

  const emailTestModule = await import("@/lib/mail/email-template-test");
  const realSendEmailTemplateTest = emailTestModule.sendEmailTemplateTest;
  mock.module("@/lib/mail/email-template-test", () => ({
    ...emailTestModule,
    sendEmailTemplateTest: async (_admin, input) => {
      sentCalls.push(input);
      return sendAnswer;
    },
  }));

  const {
    saveEmailTemplateAction,
    deleteEmailTemplateAction,
    duplicateEmailTemplateAction,
    previewEmailTemplateAction,
    sendEmailTemplateTestAction,
    uploadEmailImageAction,
  } = await import("@/app/(client)/settings/emails/actions");
  const { listEmailTemplates } = await import("@/lib/db/email-templates");
  const { createTestProvider } = await import("@/lib/mail/providers/test");

  const stamp = Date.now();
  const tenants = [];
  const uploadedImages = [];
  let tenantA;
  let tenantB;

  function emailImagePath(url) {
    const marker = "/storage/v1/object/public/email-images/";
    const index = url.indexOf(marker);
    if (index < 0) return null;
    return decodeURIComponent(url.slice(index + marker.length).split("?")[0] ?? "");
  }

  async function makeTenant(label) {
    const row = await service
      .from("tenants")
      .insert({
        business_name: `Email QA ${label} ${stamp}`,
        slug: `email-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        phone_number: `+1555${String(stamp).slice(-6)}${label === "a" ? "1" : "2"}`,
        timezone: "UTC",
        currency_code: "USD",
        a2p_status: "not_required",
        brand_color: "#2563eb",
        contact_email: `owner-${label}-${stamp}@example.com`,
        business_phone: `+1555${String(stamp).slice(-6)}${label === "a" ? "3" : "4"}`,
        booking_link: `https://example.com/${label}-${stamp}/book`,
      })
      .select("*")
      .single();
    assert.equal(row.error, null, String(row.error));
    tenants.push(row.data.id);
    return row.data;
  }

  function actAs(tenant, options = {}) {
    session = {
      ok: true,
      data: {
        userId: crypto.randomUUID(),
        role: options.role ?? "client_admin",
        email: options.email ?? `owner-${tenant.slug}@example.com`,
        tenant,
        profile: {
          role: options.role ?? "client_admin",
          tenant_id: tenant.id,
        },
      },
    };
  }

  function draft(overrides = {}) {
    return {
      name: `Template ${crypto.randomUUID().slice(0, 8)}`,
      kind: "general",
      subject: "Hello {{customer.name}} from {{business.name}}",
      blocks: [
        { type: "logo" },
        { type: "heading", text: "Hello {{customer.name}}" },
        { type: "text", text: "Write soon, from {{business.name}}." },
        { type: "footer", text: "Sent by {{business.name}}." },
      ],
      accentColor: "#60a5fa",
      font: "sans",
      ...overrides,
    };
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
  });

  beforeEach(() => {
    sentCalls = [];
    sendAnswer = { ok: true };
    actAs(tenantA);
  });

  afterAll(async () => {
    if (uploadedImages.length > 0) {
      await service.storage.from("email-images").remove(uploadedImages);
    }
    for (const id of tenants) {
      await service.from("email_templates").delete().eq("tenant_id", id);
      await service.from("mail_outbox").delete().eq("tenant_id", id);
      await service.from("mail_send_ledger").delete().eq("tenant_id", id);
      await service.from("health_events").delete().eq("tenant_id", id);
      await service.from("tenants").delete().eq("id", id);
    }
  });

  test("a new template saves for its own business and appears in its list", async () => {
    const input = draft({ name: `Save ${stamp}` });
    const saved = await saveEmailTemplateAction(input);
    assert.equal(saved.ok, true, JSON.stringify(saved));
    assert.equal(saved.template.tenantId, tenantA.id);

    const listed = await listEmailTemplates(service, tenantA.id);
    assert.equal(listed.ok, true);
    assert.ok(listed.data.some((row) => row.id === saved.template.id));

    const other = await listEmailTemplates(service, tenantB.id);
    assert.equal(other.ok, true);
    assert.equal(other.data.some((row) => row.id === saved.template.id), false);
  });

  test("a saved template can be edited, and a duplicate name is refused in any case", async () => {
    const name = `Edit ${stamp}`;
    const saved = await saveEmailTemplateAction(draft({ name }));
    assert.equal(saved.ok, true);

    const edited = await saveEmailTemplateAction({
      ...draft({ name, subject: "A new subject" }),
      id: saved.template.id,
    });
    assert.equal(edited.ok, true, JSON.stringify(edited));
    assert.equal(edited.template.id, saved.template.id);
    assert.equal(edited.template.subject, "A new subject");

    const duplicate = await saveEmailTemplateAction(draft({ name: name.toUpperCase() }));
    assert.equal(duplicate.ok, false);
    assert.equal(duplicate.error, "You already have a template with this name.");
    assert.equal(duplicate.fields.name, "You already have a template with this name.");
  });

  test("another business cannot edit or delete this business's template", async () => {
    const saved = await saveEmailTemplateAction(draft({ name: `Mine ${stamp}` }));
    assert.equal(saved.ok, true);

    actAs(tenantB);
    const edit = await saveEmailTemplateAction({
      ...draft({ name: "Hijack", subject: "Changed by another business" }),
      id: saved.template.id,
    });
    assert.equal(edit.ok, false);

    const remove = await deleteEmailTemplateAction(saved.template.id);
    assert.equal(remove.ok, false);

    const duplicate = await duplicateEmailTemplateAction(saved.template.id);
    assert.equal(duplicate.ok, false);
    if (!duplicate.ok) assert.equal(duplicate.error, "That email template is not available.");

    const still = await service
      .from("email_templates")
      .select("id, tenant_id, name, subject")
      .eq("id", saved.template.id)
      .single();
    assert.equal(still.data.tenant_id, tenantA.id);
    assert.equal(still.data.name, `Mine ${stamp}`);
    assert.notEqual(still.data.subject, "Changed by another business");

    const bList = await listEmailTemplates(service, tenantB.id);
    assert.equal(bList.ok, true);
    assert.equal(bList.data.some((row) => row.id === saved.template.id), false);
  });

  test("a Member can preview but cannot save, duplicate, delete or send a test", async () => {
    actAs(tenantA, { role: "client_user" });
    const preview = await previewEmailTemplateAction(draft());
    assert.equal(preview.ok, true, JSON.stringify(preview));

    const save = await saveEmailTemplateAction(draft());
    assert.equal(save.ok, false);

    const duplicate = await duplicateEmailTemplateAction(crypto.randomUUID());
    assert.equal(duplicate.ok, false);

    const remove = await deleteEmailTemplateAction(crypto.randomUUID());
    assert.equal(remove.ok, false);

    const send = await sendEmailTemplateTestAction(draft());
    assert.equal(send.ok, false);
    assert.equal(sentCalls.length, 0);
  });

  test("the preview fills Maria Santos and Northline Studio with this business's saved facts, escaped", async () => {
    actAs({
      ...tenantA,
      business_name: "Real Business Name",
      business_phone: "+1 555 <b>0100</b>",
    });
    const preview = await previewEmailTemplateAction(
      draft({
        subject: "Hello {{customer.name}} from {{business.name}}",
        blocks: [
          {
            type: "text",
            text: "Hi {{customer.name}} from {{business.name}}. Phone {{business.phone}}.",
          },
          { type: "button", label: "Book", url: "{{business.booking_link}}" },
        ],
      }),
    );
    assert.equal(preview.ok, true, JSON.stringify(preview));
    if (!preview.ok) return;
    assert.equal(preview.subject, "Hello Maria Santos from Northline Studio");
    assert.ok(preview.html.includes("Maria Santos"));
    assert.ok(preview.html.includes("Northline Studio"));
    assert.equal(preview.html.includes("Real Business Name"), false);
    assert.ok(preview.html.includes("Phone +1 555 &lt;b&gt;0100&lt;/b&gt;."));
    assert.equal(preview.html.includes("<b>0100</b>"), false);
    assert.ok(preview.html.includes(`https://example.com/a-${stamp}/book`));
    assert.equal(preview.html.includes(tenantB.booking_link), false);
    assert.ok(preview.text.includes("Hi Maria Santos from Northline Studio."));
    assert.deepEqual(preview.missingFields, []);

    actAs(tenantA);
    const other = await previewEmailTemplateAction(draft());
    assert.equal(other.ok, true, JSON.stringify(other));
    if (other.ok) {
      assert.ok(other.html.includes("Northline Studio"));
      assert.equal(other.html.includes(tenantB.business_name), false);
    }
  });

  test("the preview reports a merge field with no value", async () => {
    actAs({ ...tenantA, business_phone: "", contact_phone: "" });
    const preview = await previewEmailTemplateAction(
      draft({ blocks: [{ type: "text", text: "Call {{business.phone}}." }] }),
    );
    assert.equal(preview.ok, true, JSON.stringify(preview));
    if (!preview.ok) return;
    assert.deepEqual(preview.missingFields, [
      { tag: "{{business.phone}}", label: "Business phone" },
    ]);
  });

  test("the owner uploads PNG, JPEG and WebP email images that load from public storage", async () => {
    for (const [name, type] of [
      ["photo.png", "image/png"],
      ["photo.jpg", "image/jpeg"],
      ["photo.webp", "image/webp"],
    ]) {
      const form = new FormData();
      form.set("image", new File([new Uint8Array([1, 2, 3, 4])], name, { type }));
      const uploaded = await uploadEmailImageAction(form);
      assert.equal(uploaded.ok, true, JSON.stringify(uploaded));
      if (!uploaded.ok) continue;
      const path = emailImagePath(uploaded.url);
      assert.ok(path, uploaded.url);
      uploadedImages.push(path);
      assert.match(uploaded.url, new RegExp(`/storage/v1/object/public/email-images/${tenantA.id}/emails/`));
      const fetched = await fetch(uploaded.url);
      assert.equal(fetched.ok, true, `public image fetch ${fetched.status}`);
    }
  });

  test("email image upload refuses a wrong type, an oversized file and a member", async () => {
    const gif = new FormData();
    gif.set("image", new File([new Uint8Array([1, 2, 3])], "photo.gif", { type: "image/gif" }));
    const badType = await uploadEmailImageAction(gif);
    assert.equal(badType.ok, false);
    if (!badType.ok) assert.match(badType.error, /PNG, JPEG or WebP/);

    const huge = new FormData();
    huge.set(
      "image",
      new File([new Uint8Array(2 * 1024 * 1024 + 1)], "huge.png", { type: "image/png" }),
    );
    const tooBig = await uploadEmailImageAction(huge);
    assert.equal(tooBig.ok, false);
    if (!tooBig.ok) assert.match(tooBig.error, /2 MB/);

    actAs(tenantA, { role: "client_user" });
    const memberForm = new FormData();
    memberForm.set("image", new File([new Uint8Array([1, 2, 3])], "photo.png", { type: "image/png" }));
    const member = await uploadEmailImageAction(memberForm);
    assert.equal(member.ok, false);
    actAs(tenantA);
  });

  test("a saved image and spacer template reloads with its picture, width and size", async () => {
    const form = new FormData();
    form.set("image", new File([new Uint8Array([1, 2, 3, 4])], "studio.webp", { type: "image/webp" }));
    const uploaded = await uploadEmailImageAction(form);
    assert.equal(uploaded.ok, true, JSON.stringify(uploaded));
    if (!uploaded.ok) return;
    const path = emailImagePath(uploaded.url);
    assert.ok(path, uploaded.url);
    uploadedImages.push(path);

    const blocks = [
      {
        type: "image",
        url: uploaded.url,
        alt: "The studio team",
        width: "half",
        link: "https://example.com/visit",
      },
      { type: "spacer", size: "large" },
      { type: "text", text: "See you soon." },
    ];
    const saved = await saveEmailTemplateAction(
      draft({ name: `Photo template ${stamp}`, subject: "Studio news", blocks }),
    );
    assert.equal(saved.ok, true, JSON.stringify(saved));
    if (!saved.ok) return;

    const listed = await listEmailTemplates(service, tenantA.id);
    assert.equal(listed.ok, true);
    const reloaded = listed.ok ? listed.data.find((row) => row.id === saved.template.id) : null;
    assert.ok(reloaded);
    assert.deepEqual(reloaded.blocks, blocks);

    const preview = await previewEmailTemplateAction(saved.template);
    assert.equal(preview.ok, true, JSON.stringify(preview));
    if (preview.ok) {
      assert.ok(preview.html.includes(uploaded.url));
      assert.ok(preview.html.includes('alt="The studio team"'));
      assert.ok(preview.html.includes('href="https://example.com/visit"'));
      assert.ok(preview.text.includes("The studio team: https://example.com/visit"));
    }
  });

  test("a duplicate copies the saved template as Copy of its name in this business", async () => {
    const name = `Copy source ${stamp}`;
    const saved = await saveEmailTemplateAction(draft({ name, subject: "Original subject" }));
    assert.equal(saved.ok, true, JSON.stringify(saved));
    if (!saved.ok) return;

    const copied = await duplicateEmailTemplateAction(saved.template.id);
    assert.equal(copied.ok, true, JSON.stringify(copied));
    if (!copied.ok) return;
    assert.notEqual(copied.template.id, saved.template.id);
    assert.equal(copied.template.tenantId, tenantA.id);
    assert.equal(copied.template.name, `Copy of ${name}`);
    assert.equal(copied.template.subject, "Original subject");
    assert.deepEqual(copied.template.blocks, saved.template.blocks);

    const listed = await listEmailTemplates(service, tenantA.id);
    assert.equal(listed.ok, true);
    if (listed.ok) assert.ok(listed.data.some((row) => row.id === copied.template.id));
    const other = await listEmailTemplates(service, tenantB.id);
    assert.equal(other.ok, true);
    if (other.ok) assert.equal(other.data.some((row) => row.id === copied.template.id), false);
  });

  test("a duplicate with an existing copy name or an unknown id fails and creates nothing", async () => {
    const name = `Copy clash ${stamp}`;
    const saved = await saveEmailTemplateAction(draft({ name }));
    assert.equal(saved.ok, true, JSON.stringify(saved));
    if (!saved.ok) return;
    const first = await duplicateEmailTemplateAction(saved.template.id);
    assert.equal(first.ok, true, JSON.stringify(first));

    const before = await service
      .from("email_templates")
      .select("id")
      .eq("tenant_id", tenantA.id);
    assert.equal(before.error, null, String(before.error));
    const second = await duplicateEmailTemplateAction(saved.template.id);
    assert.equal(second.ok, false);
    if (!second.ok) assert.equal(second.error, "You already have a template with this name.");
    const after = await service
      .from("email_templates")
      .select("id")
      .eq("tenant_id", tenantA.id);
    assert.equal(after.error, null, String(after.error));
    assert.equal(after.data.length, before.data.length);

    const missing = await duplicateEmailTemplateAction(crypto.randomUUID());
    assert.equal(missing.ok, false);
    if (!missing.ok) assert.equal(missing.error, "That email template is not available.");
    const invalid = await duplicateEmailTemplateAction("not-a-uuid");
    assert.equal(invalid.ok, false);
    if (!invalid.ok) assert.equal(invalid.error, "That email template is not available.");
  });

  test("a test send goes only to the signed-in address with the PR-AXIS sender and business name", async () => {
    const input = draft();
    const sent = await sendEmailTemplateTestAction(input);
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(sent.to, session.data.email);
    assert.equal(sentCalls.length, 1);
    const call = sentCalls[0];
    assert.equal(call.to, session.data.email);
    assert.equal(call.from, "onboarding@example.com");
    assert.equal(call.businessName, tenantA.business_name);
    assert.ok(call.subject.includes("Ana Cruz"));
    assert.ok(call.text.includes(tenantA.business_name));
    assert.match(call.html, /<html/i);
  });

  test("a refused test send plainly says it did not send and why", async () => {
    sendAnswer = {
      ok: false,
      reason: "provider",
      message: "The test email did not send because the mail service refused it. Try again, or ask pr-axis to check the mail connection.",
    };
    const refused = await sendEmailTemplateTestAction(draft());
    assert.equal(refused.ok, false);
    assert.match(refused.error, /did not send/);
    assert.match(refused.error, /mail service refused/i);
  });

  test("a paused business cannot send a test and nothing is sent", async () => {
    actAs({ ...tenantA, workflows_paused: true });
    const paused = await sendEmailTemplateTestAction(draft());
    assert.equal(paused.ok, false);
    assert.match(paused.error, /paused/);
    assert.match(paused.error, /Nothing was sent/);
    assert.equal(sentCalls.length, 0);
  });

  test("an invalid draft is refused before a test send or preview", async () => {
    const bad = draft({ subject: "", accentColor: "blue" });
    const preview = await previewEmailTemplateAction(bad);
    assert.equal(preview.ok, false);
    const send = await sendEmailTemplateTestAction(bad);
    assert.equal(send.ok, false);
    assert.equal(sentCalls.length, 0);
  });

  test("design settings reach the preview and the test email, and low contrast still saves", async () => {
    const designed = draft({
      pageBackground: "#101820",
      contentBackground: "#222222",
      textColor: "#F8FAFC",
      accentColor: "#22c55e",
      font: "rounded",
      width: "wide",
      blocks: [
        ...draft().blocks,
        { type: "button", label: "Open", url: "https://example.com" },
      ],
    });
    const preview = await previewEmailTemplateAction(designed);
    assert.equal(preview.ok, true, JSON.stringify(preview));
    if (preview.ok) {
      for (const value of ["#101820", "#222222", "#F8FAFC", "#22c55e", "Arial Rounded", "640px"]) {
        assert.ok(
          preview.html.toLowerCase().includes(value.toLowerCase()),
          `the live preview carries ${value}`,
        );
      }
      assert.ok(preview.text.includes("Hello"));
      for (const value of ["#101820", "#222222", "#F8FAFC", "#22c55e"]) {
        assert.equal(preview.text.includes(value), false, "the plain text carries no colours");
      }
    }

    const sent = await sendEmailTemplateTestAction(designed);
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(sentCalls.length, 1);
    const call = sentCalls[0];
    for (const value of ["#101820", "#222222", "#F8FAFC", "#22c55e", "Arial Rounded", "640px"]) {
      assert.ok(
        call.html.toLowerCase().includes(value.toLowerCase()),
        `the sent email carries ${value}`,
      );
    }
    assert.equal(call.text.includes("#101820"), false);
    assert.equal(call.text.includes("font-family"), false);

    const saved = await saveEmailTemplateAction(
      draft({
        name: `Low contrast ${stamp}`,
        textColor: "#FFFFFF",
        contentBackground: "#FFFFFF",
        pageBackground: "#101820",
        width: "wide",
        font: "rounded",
      }),
    );
    assert.equal(saved.ok, true, JSON.stringify(saved));
    assert.equal(saved.template.pageBackground, "#101820");
    assert.equal(saved.template.contentBackground, "#FFFFFF");
    assert.equal(saved.template.textColor, "#FFFFFF");
    assert.equal(saved.template.width, "wide");
    assert.equal(saved.template.font, "rounded");
  });

  test("the one test send helper uses the shared mail path and carries HTML beside plain text", async () => {
    const provider = createTestProvider({ ok: true, providerMessageId: "test-email-template-1" });
    const result = await realSendEmailTemplateTest(service, {
      tenantId: tenantA.id,
      businessName: tenantA.business_name,
      from: "onboarding@example.com",
      to: "owner@example.com",
      subject: "A test subject",
      text: "A test plain body.",
      html: "<html><body><p>A test HTML body.</p></body></html>",
      provider,
    });
    assert.deepEqual(result, { ok: true });
    assert.equal(provider.calls.length, 1);
    const message = provider.calls[0];
    assert.equal(message.envelope.from, "onboarding@example.com");
    assert.deepEqual(message.envelope.to, ["owner@example.com"]);
    assert.ok(message.from.includes(tenantA.business_name));
    assert.ok(message.from.includes("<onboarding@example.com>"));
    assert.equal(message.html, "<html><body><p>A test HTML body.</p></body></html>");
    assert.equal(message.text, "A test plain body.");
    assert.match(message.raw, /Content-Type: multipart\/alternative/);

    const refused = await realSendEmailTemplateTest(service, {
      tenantId: tenantA.id,
      businessName: tenantA.business_name,
      from: "onboarding@example.com",
      to: "owner@example.com",
      subject: "A test subject",
      text: "A test plain body.",
      html: "<html><body><p>A test HTML body.</p></body></html>",
      provider: createTestProvider({ ok: false, reason: "http_422", status: 422 }),
    });
    assert.equal(refused.ok, false);
    assert.equal(refused.reason, "provider");
    assert.match(refused.message, /did not send/);
    assert.match(refused.message, /mail service refused/i);
  });
}
