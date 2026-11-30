import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, ne, sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/db";
import { reserves } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { isStaff } from "@/lib/policy";
import { PhasePill } from "@/components/ui";
import { Tabs } from "@/components/tabs";

export default async function SiteLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const { project: p, ctx } = loaded;
  const [t, tp] = await Promise.all([getTranslations("site"), getTranslations("phase")]);
  const base = `/sites/${p.id}`;
  const [{ n: openReserves }] = await db.select({ n: sql<number>`count(*)` }).from(reserves).where(and(eq(reserves.projectId, p.id), ne(reserves.status, "levee")));
  const tabs = [
    { href: base, label: t("tabOverview") },
    { href: `${base}/travaux`, label: t("tabWorks") },
    { href: `${base}/reserves`, label: t("tabReserves"), count: openReserves },
    { href: `${base}/dossiers`, label: t("tabDossiers") },
    { href: `${base}/documents`, label: t("tabDocuments") },
    { href: `${base}/reunions`, label: t("tabMeetings"), prefix: true },
    { href: `${base}/journal`, label: t("tabJournal") },
    { href: `${base}/rapports`, label: t("tabReports") },
    { href: `${base}/equipe`, label: t("tabTeam") },
  ];
  return (
    <>
      <Link href="/" className="text-[13px] text-muted hover:text-ink">← {t("back")}</Link>
      <div className="mt-2 mb-5 border-b border-line">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-2xl font-bold">{p.name}</h1>
          <PhasePill phase={p.phase} label={tp(p.phase)} />
          {isStaff(user, ctx) && <Link href={`${base}/modifier`} className="btn btn-sm ms-auto">{t("edit")}</Link>}
        </div>
        <div className="mb-2 text-sm text-muted">{[p.format, p.city, p.code].filter(Boolean).join(" · ")}</div>
        <Tabs items={tabs} />
      </div>
      {children}
    </>
  );
}
