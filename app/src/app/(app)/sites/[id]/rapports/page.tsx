import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireUser, loadProject } from "@/lib/auth";
import { today } from "@/lib/progress";
import { progressWhatsapp } from "@/lib/reports";
import { addDays } from "@/lib/templates";
import { CopyButton } from "@/components/client";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const [t, tc] = await Promise.all([getTranslations("report"), getTranslations("common")]);
  const wa = await progressWhatsapp(id);
  const on = today();
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <section className="card p-4">
          <h2 className="font-bold">{t("progressTitle")}</h2>
          <p className="mt-1 text-sm text-muted">{t("progressHint")}</p>
          <a className="btn btn-primary mt-3" href={`/sites/${id}/rapports/avancement.pdf`} target="_blank" rel="noopener">{t("openPdf")}</a>
        </section>
        <form className="card space-y-3 p-4" action={`/sites/${id}/rapports/photos.pdf`} method="get" target="_blank">
          <h2 className="font-bold">{t("photosTitle")}</h2>
          <p className="text-sm text-muted">{t("photosHint")}</p>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="du">{t("from")}</label><input className="field" type="date" id="du" name="du" defaultValue={addDays(on, -2)} required /></div>
            <div><label className="label" htmlFor="au">{t("to")}</label><input className="field" type="date" id="au" name="au" defaultValue={on} required /></div>
          </div>
          <button className="btn btn-primary">{t("openPdf")}</button>
        </form>
      </div>
      <section className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">{t("whatsappTitle")}</h2>
          <CopyButton text={wa} label={t("copy")} doneLabel={tc("copied")} className="btn btn-sm btn-primary" />
        </div>
        <p className="mt-1 text-sm text-muted">{t("whatsappHint")}</p>
        <pre dir="ltr" className="mt-3 max-h-[32rem] overflow-auto rounded-lg bg-sunk p-3 font-sans text-[13px] whitespace-pre-wrap">{wa}</pre>
      </section>
    </div>
  );
}
