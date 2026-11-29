import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Nunito } from "next/font/google";

import { LangProvider } from "@/lib/i18n";
import { SessionProvider } from "@/lib/session";

import "./globals.css";
import "./desk.css";
import "./mobile.css";

const nunito = Nunito({ subsets: ["latin"], variable: "--font-nunito", display: "swap" });
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: "500",
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Origin Desk",
  description:
    "CUSMA origin review: what is proven, what conflicts, what is missing — with every value traced to the page it came from.",
};

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#322A55",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${nunito.variable} ${jetbrains.variable}`}>
      <body>
        {/* The session is available everywhere but required nowhere: only the
            part pages wrap themselves in SignInGate. /passport stays public. */}
        <LangProvider>
          <SessionProvider>{children}</SessionProvider>
        </LangProvider>
      </body>
    </html>
  );
}
