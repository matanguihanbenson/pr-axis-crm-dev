"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Shown after the provisioning form sends the admin back with ?created=Name. */
export function CreatedBanner() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const created = params.get("created");
  const [visible, setVisible] = useState(Boolean(created));

  useEffect(() => {
    if (!created) return;
    const timer = window.setTimeout(() => {
      setVisible(false);
      const next = new URLSearchParams(params.toString());
      next.delete("created");
      router.replace(`${pathname}${next.size ? `?${next.toString()}` : ""}`, { scroll: false });
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [created, params, pathname, router]);

  if (!created || !visible) return null;

  return (
    <div role="status" className="mb-4 rounded-card border border-ok/30 bg-ok/5 px-3 py-2 text-xs text-ok">
      Client {created} created.
    </div>
  );
}
