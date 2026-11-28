"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { LinkProvider } from "@astryxdesign/core/Link";

export function AstryxRoot({ children }: { children: ReactNode }) {
  return <LinkProvider component={Link}>{children}</LinkProvider>;
}
