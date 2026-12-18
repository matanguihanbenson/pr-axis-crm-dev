import type { SupabaseClient } from "@supabase/supabase-js";
import type { Appointment, AppointmentStatus } from "./types";
import { query, type Result } from "./result";
import type { BookingFilters } from "@/lib/booking-filters";
import { zonedTimeToUtc } from "@/lib/booking";

export type BookingRow = Pick<Appointment,"id"|"title"|"contact_id"|"starts_at"|"ends_at"|"booking_date"|"status"|"is_test"|"meeting_method"> & {contact:{name:string} | null};

export function filteredBookings(db:SupabaseClient,tenantId:string,filters:BookingFilters,zone:string,page:number,contactId?:string){
  return query<{rows:BookingRow[]; total:number}>(async()=>{
    const contactJoin=filters.q?"contact:contacts!inner(name)":"contact:contacts(name)";
    let read=db.from("appointments").select(`id,title,contact_id,starts_at,ends_at,booking_date,status,is_test,meeting_method,${contactJoin}`,{count:"exact"})
      .eq("tenant_id",tenantId).is("deleted_at",null);
    if(contactId)read=read.eq("contact_id",contactId);
    if(filters.q)read=read.ilike("contact.name","%"+filters.q.replace(/[\\%_]/g,"\\$&")+"%");
    if(filters.status)read=read.eq("status",filters.status);
    if(filters.method)read=read.eq("meeting_method->>id",filters.method);
    if(filters.from){
      const start=zonedTimeToUtc(filters.from,"00:00",zone).toISOString();
      read=read.or(`starts_at.gte.${start},and(starts_at.is.null,booking_date.gte.${filters.from})`);
    }
    if(filters.to){
      const next=new Date(filters.to);next.setUTCDate(next.getUTCDate()+1);
      const end=zonedTimeToUtc(next.toISOString().slice(0,10),"00:00",zone).toISOString();
      read=read.or(`starts_at.lt.${end},and(starts_at.is.null,booking_date.lte.${filters.to})`);
    }
    const {data,count,error}=await read.order("starts_at",{ascending:false,nullsFirst:true}).order("booking_date",{ascending:false}).order("id")
      .range((page-1)*BOOKING_PAGE_SIZE,page*BOOKING_PAGE_SIZE-1).returns<BookingRow[]>();
    return {data:{rows:data??[],total:count??0},error};
  });
}

export const BOOKING_PAGE_SIZE = 50;

export function getBookingDetail(db: SupabaseClient, tenantId:string, id:string) {
  type Detail = Pick<Appointment,"id"|"title"|"starts_at"|"ends_at"|"booking_date"|"status"|"meeting_method"|"created_at"|"is_test"|"staff_name"> & {
    notes:string|null; contact:{id:string;name:string;email:string|null;phone:string|null}|null;
  };
  return query<Detail|null>(()=>db.from("appointments")
    .select("id,title,starts_at,ends_at,booking_date,status,meeting_method,created_at,is_test,staff_name,notes,contact:contacts(id,name,email,phone)")
    .eq("tenant_id",tenantId).eq("id",id).is("deleted_at",null).maybeSingle<Detail>());
}

export type AppointmentListOptions = {
  limit?: number;
  offset?: number;
  statuses?: AppointmentStatus[];
  newestFirst?: boolean;
};

export async function listAppointments(
  supabase: SupabaseClient,
  tenantId: string,
  range?: { from: string; to: string },
  options: AppointmentListOptions = {},
): Promise<Result<Appointment[]>> {
  return query<Appointment[]>(() => {
    let request = supabase
      .from("appointments")
      .select("*")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .order("starts_at", {
        ascending: !options.newestFirst,
        nullsFirst: Boolean(options.newestFirst),
      })
      .order("booking_date", { ascending: !options.newestFirst, nullsFirst: false });
    if (range) {
      request = request.gte("starts_at", range.from).lte("starts_at", range.to);
    }
    if (options.statuses?.length) request = request.in("status", options.statuses);
    if (options.limit !== undefined) {
      const offset = options.offset ?? 0;
      request = request.range(offset, offset + options.limit - 1);
    }
    return request;
  });
}

/** The total matching the same filters as the list, counted by the database. */
export async function countAppointments(
  supabase: SupabaseClient,
  tenantId: string,
  statuses?: AppointmentStatus[],
): Promise<Result<number>> {
  return query<number>(async () => {
    let request = supabase
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .is("deleted_at", null);
    if (statuses?.length) request = request.in("status", statuses);
    const { count, error } = await request;
    return { data: count, error };
  });
}

export type VisitForEdit = {
  id: string;
  contactId: string;
  serviceId: string | null;
  startsAt: string;
  staffUserId: string | null;
  meetingMethod: unknown;
};

/** The one visit the calendar form opens, held to this business. */
export async function getVisitForEdit(
  supabase: SupabaseClient,
  tenantId: string,
  appointmentId: string,
): Promise<Result<VisitForEdit | null>> {
  const result = await query<{
    id: string;
    contact_id: string | null;
    service_id: string | null;
    starts_at: string | null;
    staff_user_id: string | null;
    meeting_method: unknown;
  } | null>(() =>
    supabase
      .from("appointments")
      .select("id, contact_id, service_id, starts_at, staff_user_id, meeting_method")
      .eq("tenant_id", tenantId)
      .eq("id", appointmentId)
      .is("deleted_at", null)
      .maybeSingle(),
  );
  if (!result.ok) return result;
  if (!result.data || !result.data.starts_at || !result.data.contact_id) {
    return { ok: true, data: null };
  }
  return {
    ok: true,
    data: {
      id: result.data.id,
      contactId: result.data.contact_id,
      serviceId: result.data.service_id,
      startsAt: result.data.starts_at,
      staffUserId: result.data.staff_user_id,
      meetingMethod: result.data.meeting_method,
    },
  };
}

export async function setAppointmentStatus(
  supabase: SupabaseClient,
  tenantId: string,
  appointmentId: string,
  status: AppointmentStatus,
): Promise<Result<Appointment>> {
  return query<Appointment>(() =>
    supabase
      .from("appointments")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .eq("id", appointmentId)
      .select("*")
      .single<Appointment>(),
    "CRM_APPOINTMENT_UPDATE_FAILED",
  );
}
