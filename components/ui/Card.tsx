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
    <AstryxCard padding={0} className={cn("min-w-0", className)}>
      {children}
    </AstryxCard>
  );
}

export function CardHeader({
  title,
  icon,
  description,
  action,
  info,
  className,
}: {
  title: React.ReactNode;
  icon?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  info?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3",
        className,
      )}
    >
      <div className="flex min-w-0 max-w-full items-start gap-2">
        {icon && <div aria-hidden className="mt-0.5 shrink-0 text-muted">{icon}</div>}
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            <h2 className="min-w-0 text-sm leading-5 font-semibold wrap-anywhere text-ink">{title}</h2>
            {info}
          </div>
          {description ? <p className="mt-0.5 max-w-prose text-xs leading-4 wrap-anywhere text-muted">{description}</p> : null}
        </div>
      </div>
      {action ? <div className="min-w-0 max-w-full">{action}</div> : null}
    </header>
  );
}

/**
 * One small number with its label, for a card that counts things. The label is
 * a normal sentence case line at the small type step, not an uppercase
 * micro-label, so a count reads the same on every screen.
 */
export function Stat({
  label, value, info, icon, className, labelAction, labelClassName,
}: {
  label: string;
  value: React.ReactNode;
  info?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
  /** A small link or press that sits on the label line, such as Statement. */
  labelAction?: React.ReactNode;
  /** Extra classes for the label line, for example min-h-11 to align rows. */
  labelClassName?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className={cn("flex items-center gap-1.5 text-xs wrap-anywhere text-muted", labelClassName)}>
        {icon}{label}{info}{labelAction}
      </dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums wrap-anywhere text-ink">{value}</dd>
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
  return <div className={cn(flush ? undefined : "p-4", className)}>{children}</div>;
}
