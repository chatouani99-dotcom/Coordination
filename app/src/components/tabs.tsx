"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Tabs({ items }: { items: { href: string; label: string; count?: number; prefix?: boolean }[] }) {
  const path = usePathname();
  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
      {items.map((it) => {
        const on = it.prefix ? path.startsWith(it.href) : path === it.href;
        return (
          <Link key={it.href} href={it.href} aria-current={on ? "page" : undefined}
            className={`border-b-[3px] px-3 py-2.5 text-sm font-semibold whitespace-nowrap ${on ? "border-brand text-ink" : "border-transparent text-muted hover:text-ink"}`}>
            {it.label}
            {Number(it.count) > 0 && <span className="num ms-1.5 rounded-full bg-brand px-1.5 py-px text-[11px] text-white">{it.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
