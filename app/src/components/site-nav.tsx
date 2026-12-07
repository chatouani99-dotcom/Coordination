"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export type Section = { key: string; href: string; label: string; count?: number; prefix?: boolean };

/** Onglets d'un site. La barre reste collée sous le bandeau et l'onglet actif est amené à l'écran sur téléphone. */
export function SiteTabs({ sections }: { sections: Section[] }) {
  const path = usePathname();
  const active = useRef<HTMLAnchorElement>(null);
  useEffect(() => { active.current?.scrollIntoView({ block: "nearest", inline: "center" }); }, [path]);
  return (
    <nav className="sticky top-[59px] z-20 -mx-4 mb-5 flex gap-0.5 overflow-x-auto border-b border-line bg-bg px-4 [scrollbar-width:none]">
      {sections.map((s) => {
        const on = s.prefix ? path.startsWith(s.href) : path === s.href;
        return (
          <Link key={s.key} href={s.href} ref={on ? active : undefined} aria-current={on ? "page" : undefined}
            className={`-mb-px border-b-[3px] px-3 py-2.5 text-sm font-semibold whitespace-nowrap ${on ? "border-brand text-ink" : "border-transparent text-muted hover:text-ink"}`}>
            {s.label}{Number(s.count) > 0 && <span className="num ms-1.5 rounded-full bg-brand px-1.5 py-px text-[11px] text-white">{s.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
