import * as React from "react";
import { Card as AstryxCard } from "@astryxdesign/core/Card";
import { cn } from "@/lib/utils/cn";

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <AstryxCard padding={0} className={cn(className)}>
      {children}
    </AstryxCard>
  );
}

export function CardHeader({
  title,
  description,
  action,
  info,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  info?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3 px-5 pt-4", className)}>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {info}
        </div>
        {description ? <p className="mt-1 text-xs text-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function CardBody({
  className,
  flush = false,
  children,
}: {
  className?: string;
  /** For a list or table that runs edge to edge inside the card. */
  flush?: boolean;
  children: React.ReactNode;
}) {
  return <div className={cn(flush ? undefined : "p-5", className)}>{children}</div>;
}
