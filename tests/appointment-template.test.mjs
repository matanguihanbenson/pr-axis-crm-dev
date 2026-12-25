import { test, mock } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { databaseUrlFromEnv } from "./support/database.mjs";
import { assertSameProject } from "./support/project-ref.mjs";

mock.module("server-only", () => ({}));
const { enablePlanModules } = await import("../lib/db/tenant-plan");
const { createPublicBooking, getPublicBookingTenant } = await import("../lib/db/booking");
const { saveOnboardingStep, submitOnboarding } = await import("../lib/db/onboarding");

test("appointment onboarding, activation, booking and customized retry on confirmed dev", async () => {
  assertSameProject(process.env.NEXT_PUBLIC_SUPABASE_URL, databaseUrlFromEnv());
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
    {auth:{persistSession:false}});
  const ok = result => {assert.equal(result.error,null);return result.data;};
  const success = result => {assert.equal(result.ok,true,JSON.stringify(result.error?.detail));return result.data;};
  const slug = "appointment-qa-"+randomUUID().slice(0,8);
  const link = "https://example.com/custom-booking";
  const tenant = ok(await admin.from("tenants").insert({business_name:"Appointment QA",slug,
    status:"onboarding",provider:"plivo",plan:"crm_system",booking_link:link}).select("id").single());
  try {
    const hours = Object.fromEntries(["monday","tuesday","wednesday","thursday","friday","saturday","sunday"]
      .map(day=>[day,{closed:false,open:"09:00",close:"17:00"}]));
    const answers = {
      business:{businessName:"Appointment QA",slug,businessAddress:"",template:"appointment"},
      hours:{timezone:"Asia/Manila",businessHours:hours},
      contact:{businessPhone:"+15555550123",replyEmail:"qa@example.com",ownerName:"QA"},
      services:{services:["Consultation"],missedCallCopy:"",instantReplyCopy:""},
      brand:{brandColor:"#60a5fa",messageName:"QA"}
    };
    for (const [step,data] of Object.entries(answers)) success(await saveOnboardingStep(admin,tenant.id,step,data));
    success(await submitOnboarding(admin,tenant.id,null,"code"));
    success(await enablePlanModules(admin,tenant.id,null));
    ok(await admin.from("tenants").update({status:"active",booking_meeting_methods:[{id:"phone",label:"Phone call",details:""}]}).eq("id",tenant.id));
    assert.deepEqual(ok(await admin.from("tenant_modules").select("module_id").eq("tenant_id",tenant.id).eq("enabled",true))
      .map(row=>row.module_id).sort(),["appointment","booking_page","core_crm"]);
    assert.equal(success(await getPublicBookingTenant(slug)).id,tenant.id);
    const manilaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now()+3*86400000));
    const input={tenantId:tenant.id,name:"Appointment customer",phone:"+15555550987",email:"customer@example.com",
      startsAt:new Date(`${manilaDay}T10:00:00+08:00`).toISOString(),slotMinutes:30,isTest:false,
      meetingMethod:{id:"phone",label:"Phone call",details:""}};
    const booking=success(await createPublicBooking(input));
    assert.ok(booking.appointmentId);
    assert.equal(ok(await admin.from("appointments").select("contact_id").eq("id",booking.appointmentId).single()).contact_id,booking.contactId);
    assert.equal(ok(await admin.from("tenant_module_features").select("enabled")
      .eq("tenant_id",tenant.id).eq("module_id","appointment").eq("feature_id","booking_confirmation").single()).enabled,false);
    assert.equal((await createPublicBooking(input)).ok,false);
    const stage=ok(await admin.from("pipeline_stages").select("id").eq("tenant_id",tenant.id).order("position").limit(1).single());
    ok(await admin.from("pipeline_stages").update({name:"Custom inquiry"}).eq("id",stage.id));
    ok(await admin.from("tenant_modules").update({enabled:false}).eq("tenant_id",tenant.id).eq("module_id","booking_page"));
    success(await enablePlanModules(admin,tenant.id,null));
    assert.equal(ok(await admin.from("pipeline_stages").select("name").eq("id",stage.id).single()).name,"Custom inquiry");
    assert.equal(ok(await admin.from("tenant_modules").select("enabled").eq("tenant_id",tenant.id).eq("module_id","booking_page").single()).enabled,false);
    assert.equal(ok(await admin.from("tenants").select("booking_link").eq("id",tenant.id).single()).booking_link,link);
    const saved=ok(await admin.from("tenants").select("business_hours,timezone,services").eq("id",tenant.id).single());
    assert.deepEqual(saved.business_hours,hours);
    assert.equal(saved.timezone,"Asia/Manila");
    assert.deepEqual(saved.services,["Consultation"]);
  } finally {
    ok(await admin.from("tenants").delete().eq("id",tenant.id));
  }
},60000);
