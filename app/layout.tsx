import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { CSSProperties } from "react";
import { AstryxRoot } from "@/components/shared/AstryxRoot";
import { FocusModality } from "@/components/shared/FocusModality";
import { ToastProvider } from "@/components/shared/ToastProvider";
import { SwitchOverlayProvider } from "@/components/client/SwitchOverlay";
import { defaultMode, defaultTheme, themes, themeVariables } from "@/lib/themes";
import "./globals.css";

const sans = localFont({
  src: [
    { path: "./fonts/SFUIText-Regular.otf", weight: "400", style: "normal" },
    { path: "./fonts/SFUIText-Italic.otf", weight: "400", style: "italic" },
    { path: "./fonts/SFUIText-Medium.otf", weight: "500", style: "normal" },
    { path: "./fonts/SFUIText-Semibold.otf", weight: "600", style: "normal" },
    { path: "./fonts/SFUIText-Bold.otf", weight: "700", style: "normal" },
  ],
  variable: "--font-sf",
  display: "swap",
  fallback: ["-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "Helvetica", "Arial", "sans-serif"],
});

export const metadata: Metadata = {
  title: {
    default: "pr-axis CRM",
    template: "%s | pr-axis CRM",
  },
  description: "The CRM for small service businesses.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: themes[defaultTheme][defaultMode].bg,
};

// The default pair is the Charcoal Dark variant from lib/themes.ts. Each app
// shell overrides it on its own theme root, so login and other bare screens
// still paint a complete palette.
const rootStyle = themeVariables(defaultTheme, defaultMode) as CSSProperties;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={sans.variable} style={rootStyle}>
      <body className="min-h-dvh bg-bg text-ink antialiased">
        <FocusModality />
        <AstryxRoot>
          <ToastProvider>
            <SwitchOverlayProvider>{children}</SwitchOverlayProvider>
          </ToastProvider>
        </AstryxRoot>
      </body>
    </html>
  );
}
