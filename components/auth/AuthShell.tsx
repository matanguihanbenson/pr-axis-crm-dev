import type { ReactNode } from "react";
import { Aperture } from "lucide-react";
import { Card, CardBody } from "@/components/ui/Card";

export function AuthHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="space-y-1">
      <h1 className="text-xl font-semibold tracking-tight wrap-anywhere text-ink">{title}</h1>
      {children && <p className="text-sm text-muted">{children}</p>}
    </header>
  );
}

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-3 py-6 sm:px-6">
      <Card className="w-full max-w-md">
        <header className="flex items-center gap-2 border-b border-hairline px-4 py-3 text-sm font-semibold text-ink sm:px-6">
          <Aperture className="size-4" aria-hidden />
          pr-axis
        </header>
        <CardBody className="space-y-5 wrap-anywhere sm:p-6">{children}</CardBody>
      </Card>
    </main>
  );
}
