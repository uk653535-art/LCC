import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Watch Ledger",
  description:
    "Play a TikTok through its official player and record a verifiable watch trail.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
