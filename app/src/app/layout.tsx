import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { Feedback } from "@/components/feedback";
import "./globals.css";

// Polices installées avec l'application : la construction ne dépend d'aucun service extérieur.
const plex = localFont({ variable: "--font-plex", display: "swap", src: [
    { path: "../../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "../../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "../../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-700-normal.woff2", weight: "700", style: "normal" },
  ] });
const plexArabic = localFont({ variable: "--font-plex-arabic", display: "swap", src: [
    { path: "../../node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../../node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-500-normal.woff2", weight: "500", style: "normal" },
    { path: "../../node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-600-normal.woff2", weight: "600", style: "normal" },
    { path: "../../node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-700-normal.woff2", weight: "700", style: "normal" },
  ] });

export const metadata: Metadata = { title: "CHATTAL Project Control", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#9b2635", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, t, jar] = await Promise.all([getLocale(), getTranslations("flash"), cookies()]);
  const labels = { saved: t("saved"), created: t("created"), deleted: t("deleted"), sent: t("sent"), error: t("error"), gone: t("gone"), working: t("working") };
  return (
    <html lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className={`${plex.variable} ${plexArabic.variable}`}>
      <body className="min-h-dvh bg-bg">{children}<Feedback flash={jar.get("cpc_flash")?.value ?? null} labels={labels} /></body>
    </html>
  );
}
