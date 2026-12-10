import { z } from "zod";
import { MEETING_METHODS } from "./booking";
import { STATUS_ORDER } from "@/features/appointment/schedule";

const schema = z.object({
  q: z.string().trim().max(120).catch(""),
  status: z.enum(STATUS_ORDER).or(z.literal("")).catch(""),
  method: z.enum(MEETING_METHODS.map(method => method.id)).or(z.literal("")).catch(""),
  from: z.iso.date().or(z.literal("")).catch(""),
  to: z.iso.date().or(z.literal("")).catch(""),
});
export type BookingFilters = z.infer<typeof schema>;
export const readBookingFilters = (params:unknown) => schema.parse(params);
export function bookingQuery(filters:BookingFilters,page:number) {
  const params=new URLSearchParams(Object.entries(filters).filter(([,value])=>value));
  if(page>1)params.set("page",String(page));
  return params.size ? "?"+params.toString() : "";
}
