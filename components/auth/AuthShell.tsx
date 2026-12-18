import type { ReactNode } from "react";
import { Aperture } from "lucide-react";
import { Card, CardBody } from "@/components/ui/Card";
import { cn } from "@/lib/utils/cn";

export function AuthHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="space-y-1">
      <h1 className="text-xl font-semibold tracking-tight wrap-anywhere text-ink">{title}</h1>
      {children && <p className="text-sm text-muted">{children}</p>}
    </header>
  );
}

export function AuthShell({
  children,
  size = "md",
  headerAction,
}: {
  children: ReactNode;
  size?: "md" | "xl";
  headerAction?: ReactNode;
}) {
  const wide = size === "xl";
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-3 py-6 sm:px-6">
      <Card className={cn("w-full", wide ? "max-w-2xl" : "max-w-md")}>
        <header
          className={cn(
            "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-hairline py-2 text-sm font-semibold text-ink",
            wide ? "px-4 sm:px-8" : "px-4 sm:px-6",
          )}
        >
          <span className="flex shrink-0 items-center gap-2">
            <Aperture className="size-4" aria-hidden />
            pr-axis
          </span>
          {headerAction ? (
            <div className="flex min-w-0 flex-wrap items-center justify-end">{headerAction}</div>
          ) : null}
        </header>
        <CardBody
          className={cn("space-y-5 wrap-anywhere", wide ? "space-y-6 p-4 sm:p-8" : "sm:p-6")}
        >
          {children}
        </CardBody>
      </Card>
    </main>
  );
}
