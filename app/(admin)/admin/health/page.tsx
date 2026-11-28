import { permanentRedirect } from "next/navigation";

export default function LegacyHealthPage() {
  permanentRedirect("/admin");
}
