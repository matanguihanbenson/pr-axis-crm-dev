/**
 * Info popover copy for the dashboard cards. Lives with the reporting module so
 * the copy ships and is removed with it.
 */
export const reportingInfo = {
  newLeads: {
    title: "New leads today",
    body: "Counts the people who reached out since midnight in your business timezone, from any source: form, missed call, booking page, or added by hand.",
  },
  repliesWaiting: {
    title: "Replies waiting",
    body: "Leads from the last 7 days who have not replied yet. Open one to see the whole conversation and decide whether to call or text.",
  },
  bookings: {
    title: "Bookings today",
    body: "Appointments scheduled for today that are not canceled. It counts a booking once, even if the customer changes the time.",
  },
  jobsDone: {
    title: "Jobs done this week",
    body: "Contacts you marked as a finished job in the last 7 days. Marking a job done is what triggers the review request, if that module is on.",
  },
} as const;
