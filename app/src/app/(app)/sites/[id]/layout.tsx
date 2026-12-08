import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireUser, loadProject } from "@/lib/auth";
import { isStaff } from "@/lib/policy";
import { PhasePill } from "@/components/ui";
import { SiteNav } from "@/components/site-nav";

export default async function SiteLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const { project: p, ctx } = loaded;
  const [t, tp] = await Promise.all([getTranslations("site"), getTranslations("phase")]);
  const base = `/sites/${p.id}`;
  const sections = [
    { key: "works", href: `${base}/travaux`, label: t("tabWorks") },
    { key: "planning", href: `${base}/planning`, label: t("tabPlanning") },
    { key: "validations", href: `${base}/validations`, label: t("tabValidations") },
    { key: "reserves", href: `${base}/reserves`, label: t("tabReserves") },
    { key: "dossiers", href: `${base}/dossiers`, label: t("tabDossiers") },
    { key: "documents", href: `${base}/documents`, label: t("tabDocuments") },
    { key: "meetings", href: `${base}/reunions`, label: t("tabMeetings"), prefix: true },
    { key: "journal", href: `${base}/journal`, label: t("tabJournal") },
    { key: "reports", href: `${base}/rapports`, label: t("tabReports") },
    { key: "finances", href: `${base}/finances`, label: t("tabFinances") },
    { key: "team", href: `${base}/equipe`, label: t("tabTeam") },
  ];
  return (
    <>
      <SiteNav base={base} siteName={p.name} meta={[p.format, p.city].filter(Boolean).join(" · ")} sections={sections}
        pill={<PhasePill phase={p.phase} label={tp(p.phase)} />} editHref={isStaff(user, ctx) ? `${base}/modifier` : null}
        labels={{ allSites: t("back"), edit: t("edit") }} />
      {children}
    </>
  );
}
