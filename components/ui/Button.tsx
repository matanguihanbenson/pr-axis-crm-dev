"use client";

import * as React from "react";
import { Button as AstryxButton } from "@astryxdesign/core/Button";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, "primary" | "secondary" | "ghost" | "destructive"> = {
  primary: "primary",
  secondary: "secondary",
  ghost: "ghost",
  danger: "destructive",
};

export type ButtonProps = Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "children" | "disabled"
> & {
  variant?: Variant;
  size?: Size;
  disabled?: boolean;
  children?: React.ReactNode;
  /** Renders the same control as a link, so a navigation action still reads as a button. */
  href?: string;
  /** Only applies with `href`. */
  target?: React.HTMLAttributeAnchorTarget;
  /** Only applies with `href`. */
  rel?: string;
  /** Leading icon, sized by Astryx for the button's own size. */
  icon?: React.ReactNode;
  /** A square button that holds only its icon; `aria-label` supplies its name. */
  iconOnly?: boolean;
  /** Shows the spinner and blocks interaction while the action runs. */
  isLoading?: boolean;
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "secondary", size = "md", children, disabled, iconOnly, isLoading, ...props },
  ref,
) {
  const accessibleName =
    typeof children === "string"
      ? children
      : typeof props["aria-label"] === "string"
        ? props["aria-label"]
        : "Button";

  return (
    <AstryxButton
      ref={ref}
      label={accessibleName}
      variant={VARIANTS[variant]}
      size={size}
      isDisabled={disabled}
      isLoading={isLoading}
      isIconOnly={iconOnly}
      className={className}
      {...props}
    >
      {typeof children === "string" ? undefined : children}
    </AstryxButton>
  );
});
