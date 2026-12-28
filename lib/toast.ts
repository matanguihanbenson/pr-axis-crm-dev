import {
  AlertTriangle,
  Archive,
  CalendarCheck,
  CalendarX,
  Copy,
  CreditCard,
  Crown,
  FlaskConical,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  GitMerge,
  Info,
  LogOut,
  KeyRound,
  Layers,
  Loader2,
  Mail,
  MailX,
  MonitorOff,
  Moon,
  Palette,
  Pause,
  Play,
  PlugZap,
  Power,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  ShieldOff,
  StickyNote,
  Sun,
  ThumbsUp,
  Trash2,
  Undo2,
  Upload,
  UserCheck,
  UserCog,
  UserMinus,
  UserPlus,
  UserX,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { DATA_EXPORT_COPY } from "./data-export";

export type ToastType = "success" | "error" | "warning" | "info" | "loading";

export type ToastAction = {
  label: "Undo" | "View" | "Retry";
  onClick: () => void;
};

export type ToastInput = {
  type: ToastType;
  title: string;
  message?: string;
  icon?: LucideIcon;
  duration?: number | null;
  action?: ToastAction;
};

export type ToastRecord = ToastInput & {
  id: string;
  createdAt: number;
  duration: number | null;
};

export const TOAST_MAX = 5;
export const TOAST_EXIT_MS = 200;
export const TOAST_ACTION_MS = 8000;

/**
 * Semantic colours, not palette colours: a success toast reads as green in
 * every theme, and Astryx flips these with the toast's inverted surface.
 */
export const TOAST_META: Record<
  ToastType,
  { icon: LucideIcon; colour: string; duration: number | null }
> = {
  success: { icon: CheckCircle2, colour: "var(--color-success)", duration: 5000 },
  error: { icon: XCircle, colour: "var(--color-error)", duration: null },
  warning: { icon: AlertTriangle, colour: "var(--color-warning)", duration: 8000 },
  info: { icon: Info, colour: "var(--color-info)", duration: 5000 },
  loading: { icon: Loader2, colour: "var(--color-info)", duration: null },
};

/** Approved copy, admin app and client app (spec §6). Never write copy inline. */
export const TOAST_COPY = {
  paymentMethodOn: (methodName: string): ToastInput => ({
    type: "success",
    title: "Payment method turned on",
    message: `${methodName} is now available on the pay screen.`,
    icon: Power,
  }),
  paymentMethodOff: (methodName: string): ToastInput => ({
    type: "success",
    title: "Payment method turned off",
    message: `${methodName} is now hidden from the pay screen and refused by the server.`,
    icon: Power,
  }),
  moduleOn: (moduleName: string, businessName: string): ToastInput => ({
    type: "success",
    title: "Module turned on",
    message: `${moduleName} is now on for ${businessName}.`,
    icon: Power,
  }),
  moduleOff: (moduleName: string, businessName: string): ToastInput => ({
    type: "success",
    title: "Module turned off",
    message: `${moduleName} is now off for ${businessName}.`,
    icon: Power,
  }),
  featureOn: (featureName: string, businessName: string): ToastInput => ({
    type: "success",
    title: "Feature turned on",
    message: `${featureName} is now on for ${businessName}.`,
    icon: Power,
  }),
  featureOff: (featureName: string, businessName: string): ToastInput => ({
    type: "success",
    title: "Feature turned off",
    message: `${featureName} is now off for ${businessName}.`,
    icon: Power,
  }),
  newTenantDefault: (name: string, enabled: boolean): ToastInput => ({
    type: "success",
    title: "New tenant default changed",
    message: `${name} is now ${enabled ? "on" : "off"} for new tenants.`,
    icon: Power,
  }),
  featuresRestored: (moduleName: string): ToastInput => ({
    type: "success",
    title: "Defaults restored",
    message: `${moduleName} now uses its default features.`,
    icon: RotateCcw,
  }),
  themeChanged: (themeLabel: string, modeLabel: string): ToastInput => ({
    type: "success",
    title: "Theme changed",
    message: `Theme set to ${themeLabel} ${modeLabel}.`,
    icon: Palette,
  }),
  modeChanged: (modeLabel: string, mode: "light" | "dark"): ToastInput => ({
    type: "success",
    title: "Mode changed",
    message: `Mode set to ${modeLabel}.`,
    icon: mode === "dark" ? Moon : Sun,
  }),
  clientCreated: (businessName: string, view: () => void): ToastInput => ({
    type: "success",
    title: "Client created",
    message: `${businessName} is now in Onboarding. Send them the onboarding link.`,
    icon: UserPlus,
    action: { label: "View", onClick: view },
  }),
  clientUpdated: (businessName: string): ToastInput => ({
    type: "success",
    title: "Client updated",
    message: `${businessName} was updated.`,
    icon: Check,
  }),
  clientPaused: (businessName: string): ToastInput => ({
    type: "success",
    title: "Client paused",
    message: `${businessName} is paused. Their app and workflows are off.`,
    icon: Pause,
  }),
  clientResumed: (businessName: string): ToastInput => ({
    type: "success",
    title: "Client resumed",
    message: `${businessName} is active again.`,
    icon: Play,
  }),
  clientOffboarded: (businessName: string): ToastInput => ({
    type: "success",
    title: "Client offboarded",
    message: `${businessName} is offboarded. Their data is kept.`,
    icon: Archive,
  }),
  clientRestored: (businessName: string): ToastInput => ({
    type: "success",
    title: "Client restored",
    message: `${businessName} is back.`,
    icon: Undo2,
  }),
  onboardingLinkSent: (contact: string, channel: string): ToastInput => ({
    type: "success",
    title: "Onboarding link sent",
    message: `Sent to ${contact} by ${channel}.`,
    icon: Send,
  }),
  codeRegenerated: (): ToastInput => ({
    type: "success",
    title: "New code generated",
    message: "The old code no longer works. The new code is on the details page.",
    icon: RefreshCw,
  }),
  ownerRepaired: (businessName: string): ToastInput => ({
    type: "success",
    title: "Owner account repaired",
    message: `${businessName} now has an owner who can sign in.`,
    icon: UserCheck,
  }),
  clientReviewed: (businessName: string): ToastInput => ({
    type: "success",
    title: "Marked reviewed",
    message: `${businessName} was marked reviewed.`,
    icon: Check,
  }),
  clientApproved: (businessName: string): ToastInput => ({
    type: "success",
    title: "Client approved",
    message: `${businessName} is now Active. Their login invite was sent.`,
    icon: Check,
  }),
  changesRequested: (businessName: string): ToastInput => ({
    type: "success",
    title: "Changes requested",
    message: `Your note was sent to ${businessName}. Their status is back to Onboarding.`,
    icon: Send,
  }),
  noteAdded: (): ToastInput => ({
    type: "success",
    title: "Note added",
    icon: StickyNote,
  }),
  noteDeleted: (undo: () => void): ToastInput => ({
    type: "success",
    title: "Note deleted",
    icon: Trash2,
    action: { label: "Undo", onClick: undo },
  }),
  credentialAdded: (label: string): ToastInput => ({
    type: "success",
    title: "Credential added",
    message: `${label} was added.`,
    icon: KeyRound,
  }),
  errorResolved: (): ToastInput => ({
    type: "success",
    title: "Error resolved",
    message: "Marked as resolved.",
    icon: Check,
  }),
  reportExported: (filename: string): ToastInput => ({
    type: "success",
    title: "Report exported",
    message: `${filename} downloaded.`,
    icon: Download,
  }),
  clientsExported: (filename: string): ToastInput => ({
    type: "success",
    title: "Clients exported",
    message: `${filename} downloaded.`,
    icon: Download,
  }),
  csvPreparing: (): ToastInput => ({
    type: "loading",
    title: "Preparing the CSV...",
    icon: Download,
    duration: null,
  }),
  csvDownloaded: (filename: string): ToastInput => ({
    type: "success",
    title: "CSV downloaded",
    message: `${filename} downloaded.`,
    icon: Download,
  }),
  csvNotDownloaded: (): ToastInput => ({
    type: "error",
    title: "CSV not downloaded",
    message: "The file did not download. Try again.",
    icon: Download,
  }),
  contactsCsvBuilding: (): ToastInput => ({
    type: "loading",
    title: "Building the file...",
    icon: Download,
    duration: null,
  }),
  contactsCsvReady: (filename: string): ToastInput => ({
    type: "success",
    title: "Contacts exported",
    message: `${filename} downloaded.`,
    icon: Download,
  }),
  invoiceSendScheduled: (line: string): ToastInput => ({
    type: "success",
    title: "Send scheduled",
    message: `${line}. You can cancel it until it goes.`,
    icon: Clock,
  }),
  invoiceSendCancelled: (): ToastInput => ({
    type: "success",
    title: "Send cancelled",
    message: "The invoice stayed a draft.",
    icon: Clock,
  }),
  yearPageBuilding: (): ToastInput => ({
    type: "loading",
    title: "Building the year...",
    icon: Download,
    duration: null,
  }),
  yearPageReady: (filename: string): ToastInput => ({
    type: "success",
    title: "Year downloaded",
    message: `${filename} downloaded.`,
    icon: Download,
  }),
  monthPageBuilding: (): ToastInput => ({
    type: "loading",
    title: "Building the page...",
    icon: Download,
    duration: null,
  }),
  monthPageReady: (filename: string): ToastInput => ({
    type: "success",
    title: "Page downloaded",
    message: `${filename} downloaded.`,
    icon: Download,
  }),
  dataExportBuilding: (): ToastInput => ({
    type: "loading",
    title: DATA_EXPORT_COPY.loading,
    icon: Download,
    duration: null,
  }),
  dataExportReady: (filename: string): ToastInput => ({
    type: "success",
    title: DATA_EXPORT_COPY.readyTitle,
    message: DATA_EXPORT_COPY.readyMessage(filename),
    icon: Download,
  }),
  taskCompleting: (): ToastInput => ({
    type: "loading",
    title: "Completing the task...",
    icon: CheckCircle2,
    duration: null,
  }),
  taskReopening: (): ToastInput => ({
    type: "loading",
    title: "Reopening the task...",
    icon: RotateCcw,
    duration: null,
  }),
  taskDone: (): ToastInput => ({
    type: "success",
    title: "Task done",
    icon: CheckCircle2,
  }),
  taskReopened: (): ToastInput => ({
    type: "success",
    title: "Task reopened",
    icon: RotateCcw,
  }),
  taskSnoozing: (): ToastInput => ({
    type: "loading",
    title: "Snoozing the task...",
    icon: CalendarCheck,
    duration: null,
  }),
  taskSnoozed: (): ToastInput => ({
    type: "success",
    title: "Task snoozed",
    message: "It is due tomorrow.",
    icon: CalendarCheck,
  }),
  timeLogging: (): ToastInput => ({
    type: "loading",
    title: "Logging the time...",
    icon: Clock,
    duration: null,
  }),
  timeLogged: (durationWords: string, dateWords: string): ToastInput => ({
    type: "success",
    title: "Time logged",
    message: `${durationWords} on ${dateWords}.`,
    icon: Clock,
  }),
  timeTimerStarted: (taskTitle: string): ToastInput => ({
    type: "success",
    title: "Timer started",
    message: `Timing ${taskTitle}.`,
    icon: Play,
  }),
  timeTimerStopped: (durationWords: string): ToastInput => ({
    type: "success",
    title: "Timer stopped",
    message: `${durationWords} added to the project.`,
    icon: CheckCircle2,
  }),
  timeEntryDeleted: (): ToastInput => ({
    type: "success",
    title: "Time entry deleted",
    icon: Trash2,
  }),
  preferencesSaved: (): ToastInput => ({
    type: "success",
    title: "Preferences saved",
    message: "Your notification preferences were saved.",
    icon: Check,
  }),
  passwordChanged: (): ToastInput => ({
    type: "success",
    title: "Password changed",
    icon: KeyRound,
  }),
  twoFactorOn: (): ToastInput => ({
    type: "success",
    title: "Two-factor authentication on",
    icon: ShieldCheck,
  }),
  twoFactorOff: (email?: string): ToastInput => ({
    type: "success",
    title: "Two-factor authentication off",
    ...(email
      ? { message: `Turned off for ${email}. They should turn it back on after they sign in.` }
      : {}),
    icon: ShieldOff,
  }),

  contactCreated: (contactName: string, view: () => void): ToastInput => ({
    type: "success",
    title: "Contact created",
    message: `${contactName} was added.`,
    icon: UserPlus,
    action: { label: "View", onClick: view },
  }),
  contactUpdated: (contactName: string): ToastInput => ({
    type: "success",
    title: "Contact updated",
    message: `${contactName} was updated.`,
    icon: Check,
  }),
  contactDeleted: (contactName: string, undo: () => void): ToastInput => ({
    type: "success",
    title: "Contact deleted",
    message: `${contactName} was deleted.`,
    icon: Trash2,
    action: { label: "Undo", onClick: undo },
  }),
  settingsSaved: (): ToastInput => ({
    type: "success",
    title: "Settings saved",
    message: "Your settings were saved.",
    icon: Check,
  }),
  messageSent: (contactName: string): ToastInput => ({
    type: "success",
    title: "Message sent",
    message: `Sent to ${contactName}.`,
    icon: Send,
  }),
  appointmentBooked: (
    contactName: string,
    when: string,
    view: () => void,
  ): ToastInput => ({
    type: "success",
    title: "Appointment booked",
    message: `${contactName} on ${when}.`,
    icon: CalendarCheck,
    action: { label: "View", onClick: view },
  }),
  appointmentCancelled: (contactName: string, when: string): ToastInput => ({
    type: "success",
    title: "Appointment cancelled",
    message: `${contactName} on ${when}.`,
    icon: CalendarX,
  }),
  resetLinkSent: (email: string): ToastInput => ({
    type: "success",
    title: "Reset link sent",
    message: `Sent to ${email}. The link expires in 1 hour.`,
    icon: KeyRound,
  }),
  clientPreviewOn: (): ToastInput => ({
    type: "success",
    title: "Client preview on",
    message: "The preview link is active and shows sample data only.",
    icon: Eye,
  }),
  clientPreviewOff: (): ToastInput => ({
    type: "success",
    title: "Client preview off",
    message: "The preview link no longer works.",
    icon: MonitorOff,
  }),
  clientPreviewRegenerated: (): ToastInput => ({
    type: "success",
    title: "Preview link regenerated",
    message: "The old link no longer works.",
    icon: RefreshCw,
  }),
  signedOutEverywhere: (email: string): ToastInput => ({
    type: "success",
    title: "Signed out everywhere",
    message: `${email} will be signed out on every device within an hour.`,
    icon: LogOut,
  }),
  inviteResent: (email: string): ToastInput => ({
    type: "success",
    title: "Invite resent",
    message: `Sent to ${email}.`,
    icon: Send,
  }),
  emailChanged: (email: string): ToastInput => ({
    type: "success",
    title: "Email changed",
    message: `Changed to ${email}. A verification link was sent to it.`,
    icon: Mail,
  }),
  sessionRevoked: (): ToastInput => ({
    type: "success",
    title: "Session revoked",
    message: "That device was signed out.",
    icon: MonitorOff,
  }),
  roleChanged: (name: string, role: string): ToastInput => ({
    type: "success",
    title: "Role changed",
    message: `${name} is now ${role}.`,
    icon: UserCog,
  }),
  userSuspended: (name: string, businessName: string): ToastInput => ({
    type: "success",
    title: "User suspended",
    message: `${name} lost access to ${businessName}.`,
    icon: UserX,
  }),
  userUnsuspended: (name: string, businessName: string): ToastInput => ({
    type: "success",
    title: "User unsuspended",
    message: `${name} has access to ${businessName} again.`,
    icon: UserCheck,
  }),
  userRemoved: (name: string, businessName: string): ToastInput => ({
    type: "success",
    title: "User removed",
    message: `${name} was removed from ${businessName}.`,
    icon: UserMinus,
  }),
  inviteRevoked: (email: string): ToastInput => ({
    type: "success",
    title: "Invite revoked",
    message: `The invite to ${email} no longer works.`,
    icon: MailX,
  }),
  ownershipTransferred: (newOwner: string, businessName: string): ToastInput => ({
    type: "success",
    title: "Ownership transferred",
    message: `${newOwner} is now the owner of ${businessName}.`,
    icon: Crown,
  }),
  workflowsPaused: (businessName: string): ToastInput => ({
    type: "success",
    title: "Workflows paused",
    message: `All automations are off for ${businessName}.`,
    icon: Pause,
  }),
  workflowsResumed: (businessName: string): ToastInput => ({
    type: "success",
    title: "Workflows resumed",
    message: `All automations are running again for ${businessName}.`,
    icon: Play,
  }),
  messageResent: (channel: string): ToastInput => ({
    type: "success",
    title: "Message resent",
    message: `Sent by ${channel}.`,
    icon: Send,
  }),
  testMessageSent: (businessName: string): ToastInput => ({
    type: "success",
    title: "Test message sent",
    message: `Sent to ${businessName}'s number and email.`,
    icon: FlaskConical,
  }),
  bookingPageOpened: (): ToastInput => ({
    type: "success",
    title: "Booking page opened",
    message: "Opened in test mode in a new tab.",
    icon: CalendarCheck,
  }),
  ticketSubmitted: (number: number, target: string): ToastInput => ({
    type: "success",
    title: "Ticket submitted",
    message: `Ticket PR-${number} submitted. We will reply within ${target}.`,
    icon: Send,
  }),
  ticketReplied: (): ToastInput => ({
    type: "success",
    title: "Reply sent",
    message: "We have your message and will reply here.",
    icon: Send,
  }),
  ticketClosed: (): ToastInput => ({
    type: "success",
    title: "Ticket closed",
    message: "Reply to the ticket to reopen it.",
    icon: Check,
  }),
  ticketReopened: (): ToastInput => ({
    type: "success",
    title: "Ticket reopened",
    message: "The ticket is open again.",
    icon: RotateCcw,
  }),
  guideVoteThanks: (): ToastInput => ({
    type: "success",
    title: "Thanks for your feedback.",
    icon: ThumbsUp,
  }),
  contactsImported: (imported: number, skipped: number): ToastInput => ({
    type: "success",
    title: "Contacts imported",
    message: `${imported} contacts imported, ${skipped} skipped.`,
    icon: Upload,
  }),
  contactsMerged: (): ToastInput => ({
    type: "success",
    title: "Contacts merged",
    message: "The duplicate contact was merged into the one you kept.",
    icon: GitMerge,
  }),
  customerDataDeleted: (): ToastInput => ({
    type: "success",
    title: "Customer data deleted",
    message: "The customer and their data were deleted.",
    icon: Trash2,
  }),
  setupDuplicated: (businessName: string, view: () => void): ToastInput => ({
    type: "success",
    title: "Setup duplicated",
    message: `A new tenant was created with ${businessName}'s setup. Send them the onboarding link.`,
    icon: Copy,
    action: { label: "View", onClick: view },
  }),
  integrationReset: (integration: string, businessName: string): ToastInput => ({
    type: "success",
    title: "Integration reset",
    message: `${integration} was disconnected for ${businessName}. The client will reconnect it on the next call.`,
    icon: PlugZap,
  }),
  tenantAccountOpened: (): ToastInput => ({
    type: "success",
    title: "Tenant account opened",
    message: "Opened in a new tab. The session expires in 60 minutes.",
    icon: Eye,
  }),
  invoiceCopySent: (email: string): ToastInput => ({
    type: "success",
    title: "Invoice copy sent",
    message: `Sent to ${email}.`,
    icon: Send,
  }),
  billingPortalLinkSent: (email: string): ToastInput => ({
    type: "success",
    title: "Billing portal link sent",
    message: `Sent to ${email}.`,
    icon: CreditCard,
  }),
  invoiceMarkedPaid: (number: string): ToastInput => ({
    type: "success",
    title: "Invoice marked as paid",
    message: `Invoice ${number} was marked as paid.`,
    icon: Check,
  }),
  mailLimitSaved: (label: string, value: string): ToastInput => ({
    type: "success",
    title: "Mail limit saved",
    message: `${label} is now ${value}.`,
    icon: Check,
  }),
  planChanged: (businessName: string, plan: string): ToastInput => ({
    type: "success",
    title: "Plan changed",
    message: `${businessName} is now on ${plan}.`,
    icon: Layers,
  }),
  clientMessageSent: (contact: string, channel: string): ToastInput => ({
    type: "success",
    title: "Message sent",
    message: `Sent to ${contact} by ${channel}.`,
    icon: Send,
  }),
  onboardingReset: (businessName: string): ToastInput => ({
    type: "success",
    title: "Onboarding reset",
    message: `${businessName} can start onboarding over. Send them the new link.`,
    icon: RefreshCw,
  }),
  onboardingCompleted: (businessName: string): ToastInput => ({
    type: "success",
    title: "Onboarding completed",
    message: `${businessName} is now Ready for review.`,
    icon: Check,
  }),
  clientDataReset: (businessName: string): ToastInput => ({
    type: "success",
    title: "Client data reset",
    message: `All contacts, messages, and appointments for ${businessName} were deleted.`,
    icon: Trash2,
  }),
  leadWon: (name: string, companyName: string | null): ToastInput => ({
    type: "success",
    title: "Won",
    message: companyName
      ? `${name} is now a contact, and ${companyName} is in Companies.`
      : `${name} is now a contact.`,
    icon: UserCheck,
  }),
  leadsWon: (count: number): ToastInput => ({
    type: "success",
    title: "Leads won",
    message: `${count} leads are now contacts.`,
    icon: UserCheck,
  }),
  leadLost: (): ToastInput => ({
    type: "success",
    title: "Lead marked lost",
    message: "The reason is on their record.",
    icon: XCircle,
  }),
  leadsLost: (count: number): ToastInput => ({
    type: "success",
    title: "Leads marked lost",
    message: `${count} leads now show the same reason.`,
    icon: XCircle,
  }),
  leadLater: (date: string): ToastInput => ({
    type: "success",
    title: "Set for later",
    message: `You will see this lead again on ${date}.`,
    icon: CalendarCheck,
  }),
  leadsLater: (count: number, date: string): ToastInput => ({
    type: "success",
    title: "Leads set for later",
    message: `${count} leads come back on ${date}.`,
    icon: CalendarCheck,
  }),
  leadReopened: (): ToastInput => ({
    type: "success",
    title: "Lead reopened",
    message: "The lead is back on the Open tab.",
    icon: RotateCcw,
  }),
  leadsReopened: (count: number): ToastInput => ({
    type: "success",
    title: "Leads reopened",
    message: `${count} leads are back on the Open tab.`,
    icon: RotateCcw,
  }),
  leadSaved: (name: string): ToastInput => ({
    type: "success",
    title: "Lead saved",
    message: `${name} was updated.`,
    icon: Check,
  }),
} as const;

export function toastNotSaved(retry: () => void): ToastInput {
  return {
    type: "error",
    title: "Not saved",
    message: "The change did not save. Nothing was changed. Try again.",
    icon: XCircle,
    action: { label: "Retry", onClick: retry },
  };
}

/** The general rule for any action the copy table does not list. */
export function toastFailed(action: string, detail: string): ToastInput {
  return {
    type: "error",
    title: `Could not ${action}`,
    message: detail,
    icon: XCircle,
  };
}
