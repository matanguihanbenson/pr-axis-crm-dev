import { permanentRedirect } from "next/navigation";

export default function LegacyAuditLogPage() {
  permanentRedirect("/admin/system?tab=audit-log");
}
