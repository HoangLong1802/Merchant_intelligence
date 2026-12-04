import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import "./globals.css";
import "./pilot.css";

export const metadata: Metadata = {
  title: {
    default: "Merchant Data Intelligence",
    template: "%s | Merchant Data Intelligence",
  },
  description: "Công cụ dữ liệu và phân tích cửa hàng cho BD.",
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};
export const runtime = "nodejs";

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  await connection();
  return (
    <html lang="vi" suppressHydrationWarning>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
