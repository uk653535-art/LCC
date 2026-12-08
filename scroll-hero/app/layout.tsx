import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Scroll Hero — video to scroll-scrub canvas",
  description:
    "A hero section scrubbed frame by frame with scroll position, built from an ffmpeg frame sequence.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
