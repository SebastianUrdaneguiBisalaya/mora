import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Mora",
  description: "Local-first desktop app to visualize and communicate data.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
