import "~/styles/globals.css";

import type { Metadata } from "next";
import { MotionConfig } from "motion/react";
import { Geist, Geist_Mono } from "next/font/google";

import { Toaster } from "~/design-system/components/toast";
import { TooltipProvider } from "~/design-system/components/tooltip";
import { ThemeScript } from "~/design-system/theme/theme-script";
import { TRPCReactProvider } from "~/trpc/react";

export const metadata: Metadata = {
  title: "Totalbot",
  description: "Your personal AI agents, connected to your computer.",
};

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    // ThemeScript sets data-ds-theme before first paint, so React's markup and
    // the DOM differ on that one attribute.
    <html
      lang="en"
      className={`${geist.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      <body data-ds-root="" className="min-h-dvh bg-canvas text-ink">
        <TRPCReactProvider>
          <MotionConfig reducedMotion="user">
            <TooltipProvider>
              {children}
              <Toaster />
            </TooltipProvider>
          </MotionConfig>
        </TRPCReactProvider>
      </body>
    </html>
  );
}
