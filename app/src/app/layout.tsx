import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { Archivo_Black, Instrument_Serif } from "next/font/google";
import type { ReactNode } from "react";
import { PageFrame, SiteFooter, SiteHeader } from "@/components/layout/site-header";
import { copy } from "@/content/copy";
import { Providers } from "./providers";
import "./globals.css";

const display = Archivo_Black({ weight: "400", subsets: ["latin"], variable: "--font-archivo-black" });
const serif = Instrument_Serif({ weight: "400", style: "italic", subsets: ["latin"], variable: "--font-instrument-serif" });

export const metadata: Metadata = {
  title: copy.site.title,
  description: copy.site.description,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} ${display.variable} ${serif.variable}`}>
      <body className="min-h-dvh">
        <Providers>
          <SiteHeader />
          <PageFrame>{children}</PageFrame>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
