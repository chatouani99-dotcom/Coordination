"use client";
import { createContext, useContext, useMemo } from "react";
import { tr, type Locale } from "@/lib/i18n";

const Ctx = createContext<Locale>("fr");
export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <Ctx.Provider value={locale}>{children}</Ctx.Provider>;
}
export const useLocale = () => useContext(Ctx);
export function useT() {
  const locale = useContext(Ctx);
  return useMemo(() => tr(locale), [locale]);
}
