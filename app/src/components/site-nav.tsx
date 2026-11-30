"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";

export type Section = { key: string; href: string; label: string; count?: number; prefix?: boolean };

const isOn = (path: string, s: Section) => (s.prefix ? path.startsWith(s.href) : path === s.href);

/**
 * Navigation d'un site.
 * Téléphone : un en-tête simple avec retour ; les rubriques se choisissent depuis la page du site.
 * Ordinateur : les onglets.
 */
export function SiteNav({ base, siteName, meta, pill, sections, editHref, labels }: {
  base: string; siteName: string; meta: string; pill: React.ReactNode; sections: Section[]; editHref: string | null;
  labels: { allSites: string; edit: string };
}) {
  const path = usePathname();
  const current = sections.find((s) => isOn(path, s));
  const home = path === base || path === `${base}/modifier`;
  return (
    <>
      <div className="mb-4 lg:hidden">
        <Link href={home ? "/" : base} className="-ms-1 inline-flex items-center gap-0.5 py-1 text-[13px] font-semibold text-muted">
          <Icon name="back" className="size-4" />{home ? labels.allSites : siteName}
        </Link>
        <div className="mt-0.5 flex items-center gap-2">
          <h1 className="min-w-0 flex-1 truncate text-[22px] leading-tight font-bold">{home ? siteName : current?.label}</h1>
          {home && pill}
          {home && editHref && <Link href={editHref} className="btn btn-sm" aria-label={labels.edit}><Icon name="edit" className="size-4" /></Link>}
        </div>
        {home && <div className="truncate text-[13px] text-muted">{meta}</div>}
      </div>
      <div className="mb-5 hidden border-b border-line lg:block">
        <Link href="/" className="text-[13px] text-muted hover:text-ink">← {labels.allSites}</Link>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-2xl font-bold">{siteName}</h1>
          {pill}
          {editHref && <Link href={editHref} className="btn btn-sm ms-auto">{labels.edit}</Link>}
        </div>
        <div className="mb-2 text-sm text-muted">{meta}</div>
        <nav className="-mb-px flex gap-1">
          {sections.map((s) => {
            const on = isOn(path, s);
            return (
              <Link key={s.key} href={s.href} aria-current={on ? "page" : undefined}
                className={`border-b-[3px] px-3 py-2.5 text-sm font-semibold whitespace-nowrap ${on ? "border-brand text-ink" : "border-transparent text-muted hover:text-ink"}`}>
                {s.label}{Number(s.count) > 0 && <span className="num ms-1.5 rounded-full bg-brand px-1.5 py-px text-[11px] text-white">{s.count}</span>}
              </Link>
            );
          })}
        </nav>
      </div>
    </>
  );
}
