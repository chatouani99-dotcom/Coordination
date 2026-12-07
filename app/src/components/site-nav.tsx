"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";

export type Section = { key: string; href: string; label: string; prefix?: boolean };

/**
 * En-tête d'un site, sans barre d'onglets : la page du site présente tout et mène à chaque rubrique ;
 * dans une rubrique, un seul geste ramène à la page du site.
 */
export function SiteNav({ base, siteName, meta, pill, sections, editHref, labels }: {
  base: string; siteName: string; meta: string; pill: React.ReactNode; sections: Section[]; editHref: string | null;
  labels: { allSites: string; edit: string };
}) {
  const path = usePathname();
  const current = sections.find((s) => (s.prefix ? path.startsWith(s.href) : path === s.href));
  const home = path === base || path === `${base}/modifier`;
  return (
    <div className="mb-4">
      <Link href={home ? "/" : base} className="-ms-1 inline-flex items-center gap-0.5 py-1 text-[13px] font-semibold text-muted hover:text-ink">
        <Icon name="back" className="size-4" />{home ? labels.allSites : siteName}
      </Link>
      <div className="mt-0.5 flex items-center gap-2">
        <h1 className="min-w-0 flex-1 truncate text-[22px] leading-tight font-bold sm:text-2xl">{home ? siteName : current?.label}</h1>
        {home && pill}
        {home && editHref && <Link href={editHref} className="btn btn-sm" aria-label={labels.edit}><Icon name="edit" className="size-4" /><span className="hidden sm:inline">{labels.edit}</span></Link>}
      </div>
      {home && <div className="truncate text-[13px] text-muted">{meta}</div>}
    </div>
  );
}
