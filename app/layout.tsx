import "./globals.css";
import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme-provider";

// Configured per UI polish-1: Geist Sans + Geist Mono via CSS variables.
// Mono is applied to monetary values, SKUs, IDs, and timestamps for tabular alignment.
const geistSans = Geist({ subsets: ["latin"], display: "swap", variable: "--font-sans" });
const geistMono = Geist_Mono({ subsets: ["latin"], display: "swap", variable: "--font-mono" });

export const metadata = { title: "ID-Ops", description: "Back-office automation for SG interior design firms" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <body>
        <ThemeProvider>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
