import type { Metadata, Viewport } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "AMB-220 · CUSMA evidence review",
  description:
    "Field-by-field provenance review of a CUSMA certification of origin, with every value traced to the page it came from.",
};

/** The screen is deliberately dark; keep the browser from re-interpreting it. */
export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0a0c0d",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
