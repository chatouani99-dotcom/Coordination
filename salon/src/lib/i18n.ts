import { DICT } from "./dict";

export type Locale = "fr" | "en" | "ru";
export const LOCALE_NAMES: Record<Locale, string> = { fr: "Français", en: "English", ru: "Русский" };
export const INTL: Record<Locale, string> = { fr: "fr-FR", en: "en-GB", ru: "ru-RU" };

/** Texts are keyed by their English wording; {name} placeholders are filled from vars. */
export function tr(locale: Locale) {
  return (key: string, vars?: Record<string, string | number>): string => {
    const e = DICT[key];
    let s = locale === "en" || !e ? key : e[locale === "fr" ? 0 : 1];
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}
