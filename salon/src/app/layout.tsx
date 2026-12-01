import type { Metadata, Viewport } from "next";
import { currentStaff } from "@/lib/auth";
import { Pwa } from "@/components/pwa";
import "./globals.css";

export const metadata: Metadata = {
  title: "Velours de Moscou", robots: { index: false, follow: false }, manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Velours", statusBarStyle: "default" }, icons: { icon: "/icon.svg", apple: "/icon.svg" },
};
export const viewport: Viewport = { themeColor: "#8e2c50", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await currentStaff();
  return (
    <html lang={me?.locale ?? "fr"}>
      <body className="min-h-dvh bg-bg">{children}<Pwa /></body>
    </html>
  );
}
