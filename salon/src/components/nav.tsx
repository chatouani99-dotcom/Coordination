"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LOCALE_NAMES, type Locale } from "@/lib/i18n";

export function NavLinks({ links, mobile }: { links: { href: string; label: string }[]; mobile?: boolean }) {
  const path = usePathname();
  return links.map((l) => {
    const on = path.startsWith(l.href);
    return (
      <Link key={l.href} href={l.href} aria-current={on ? "page" : undefined}
        className={`${mobile ? "min-h-11 flex-1 px-3 text-[13px]" : "px-3 py-1.5 text-sm"} inline-flex items-center justify-center rounded-lg font-semibold whitespace-nowrap ${on ? "bg-brand-soft text-brand" : "text-muted hover:text-ink"}`}>
        {l.label}
      </Link>
    );
  });
}

/** Each person picks their own language; the change applies as soon as it is chosen. */
export function LocaleSwitch({ locale, action }: { locale: Locale; action: (fd: FormData) => Promise<void> }) {
  return (
    <form action={action}>
      <select name="locale" defaultValue={locale} aria-label="Language" onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="h-9 rounded-lg border border-line bg-surface px-1.5 text-[13px]">
        {(Object.keys(LOCALE_NAMES) as Locale[]).map((l) => <option key={l} value={l}>{LOCALE_NAMES[l]}</option>)}
      </select>
    </form>
  );
}
