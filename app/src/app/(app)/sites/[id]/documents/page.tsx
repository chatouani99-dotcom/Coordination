import { notFound } from "next/navigation";
import { asc, desc, eq, isNull, and } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { addDocumentVersion, deleteDocument, uploadDocument } from "@/app/actions-site";
import { db } from "@/db";
import { DOC_CATEGORIES, documentVersions, documents, dossiers, lots, users, type DocCategory } from "@/db/schema";
import { requireUser, loadProject } from "@/lib/auth";
import { canSeeDocument, canUploadDocument, isStaff } from "@/lib/policy";
import { localDate } from "@/lib/time";
import { fmtDate } from "@/components/ui";
import { ConfirmButton } from "@/components/client";

const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);
/** Les plans portent un indice : la dernière version est mise en avant, les précédentes restent consultables. */
const VERSIONED: DocCategory[] = ["plans", "plans_autorises", "planning"];

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string }> }) {
  const { id } = await params;
  const { erreur } = await searchParams;
  const user = await requireUser();
  const loaded = await loadProject(user, id);
  if (!loaded) notFound();
  const [t, tk, tc] = await Promise.all([getTranslations("doc"), getTranslations("docCat"), getTranslations("common")]);
  const [docs, versions, ds, ls, people] = await Promise.all([
    // Les photos jointes à une réserve, une visite ou une réunion s'affichent à leur place, pas ici.
    db.select().from(documents).where(and(eq(documents.projectId, id), isNull(documents.entityType))).orderBy(asc(documents.title)),
    db.select({ v: documentVersions }).from(documentVersions).innerJoin(documents, eq(documents.id, documentVersions.documentId))
      .where(eq(documents.projectId, id)).orderBy(desc(documentVersions.createdAt)),
    db.select().from(dossiers).where(eq(dossiers.projectId, id)).orderBy(asc(dossiers.sort)),
    db.select().from(lots).where(eq(lots.projectId, id)).orderBy(asc(lots.sort)),
    db.select({ id: users.id, name: users.fullName }).from(users),
  ]);
  const dossierOf = new Map(ds.map((d) => [d.id, d])), who = new Map(people.map((p) => [p.id, p.name])), lotName = new Map(ls.map((l) => [l.id, l.name]));
  const ctxOf = (d: (typeof docs)[number]) => ({ category: d.category, dossier: d.dossierId ? dossierOf.get(d.dossierId) ?? null : null });
  const visible = docs.filter((d) => canSeeDocument(user, loaded.ctx, ctxOf(d)));
  // Catégories où l'utilisateur peut déposer ; « dossier » demande de choisir un dossier qu'il peut modifier.
  const uploadDossiers = ds.filter((d) => canUploadDocument(user, loaded.ctx, { category: "dossier", dossier: d }));
  const uploadCats = DOC_CATEGORIES.filter((c) => c === "dossier" ? uploadDossiers.length > 0 : canUploadDocument(user, loaded.ctx, { category: c, dossier: null }));
  const cats = DOC_CATEGORIES.filter((c) => visible.some((d) => d.category === c));
  const staff = isStaff(user, loaded.ctx);
  const ERR: Record<string, string> = { fichier: t("errFile"), taille: t("errSize"), type: t("errType"), vide: t("errFile") };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="order-2 space-y-4 lg:order-1">
        {erreur && <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-sm text-crit">{ERR[erreur] ?? t("errFile")}</p>}
        {cats.length === 0 && <div className="rounded-xl border border-dashed border-line p-8 text-center text-muted">{t("empty")}</div>}
        {cats.map((c) => (
          <section key={c} id={c} className="card scroll-mt-20">
            <h2 className="border-b border-line px-4 py-3 text-[15px] font-bold">{tk(c)} <span className="num font-normal text-muted">({visible.filter((d) => d.category === c).length})</span></h2>
            <ul>
              {visible.filter((d) => d.category === c).map((d) => {
                const vs = versions.filter((x) => x.v.documentId === d.id).map((x) => x.v);
                const [last, ...older] = vs;
                if (!last) return null;
                const canAdd = canUploadDocument(user, loaded.ctx, ctxOf(d));
                return (
                  <li key={d.id} className="border-b border-line px-4 py-3 last:border-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <a href={`/fichiers/${last.id}`} target="_blank" rel="noopener" className="min-w-0 flex-1 font-semibold break-words hover:text-brand">{d.title}</a>
                      {last.indice && <span className="pill bg-brand-soft text-brand">{t("indice")} {last.indice}</span>}
                      <a href={`/fichiers/${last.id}`} target="_blank" rel="noopener" className="btn btn-sm">{t("open")}</a>
                    </div>
                    <div className="num mt-0.5 text-[13px] text-muted">
                      {fmtDate(localDate(last.createdAt))} · {who.get(last.uploadedBy)} · {size(last.sizeBytes)}
                      {d.lotId && <> · {lotName.get(d.lotId)}</>}{d.dossierId && <> · {dossierOf.get(d.dossierId)?.title}</>}
                    </div>
                    {last.note && <div className="mt-0.5 text-[13px]">{last.note}</div>}
                    {(older.length > 0 || canAdd || staff || d.createdBy === user.userId) && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-[13px] text-muted hover:text-ink">
                          {older.length > 0 ? t("history", { n: older.length }) : VERSIONED.includes(c) ? t("newVersion") : tc("edit")}
                        </summary>
                        {older.length > 0 && (
                          <ul className="mt-1.5 space-y-1 border-s-2 border-line ps-2.5 text-[13px] text-muted">
                            {older.map((v) => (
                              <li key={v.id}><a href={`/fichiers/${v.id}`} target="_blank" rel="noopener" className="font-medium text-ink underline decoration-line hover:text-brand">
                                {v.indice ? `${t("indice")} ${v.indice}` : v.fileName}</a> <span className="num">· {fmtDate(localDate(v.createdAt))} · {who.get(v.uploadedBy)}</span>{v.note ? ` — ${v.note}` : ""} <span className="text-warn">({t("superseded")})</span></li>
                            ))}
                          </ul>
                        )}
                        {canAdd && (
                          <form action={addDocumentVersion} className="mt-2 grid gap-2 rounded-lg bg-sunk/60 p-3 sm:grid-cols-[5rem_1fr]">
                            <input type="hidden" name="documentId" value={d.id} />
                            <input className="field" name="indice" placeholder={t("indice")} maxLength={10} aria-label={t("indice")} />
                            <input className="field" name="note" placeholder={t("changeNote")} aria-label={t("changeNote")} />
                            <input className="field sm:col-span-2" type="file" name="file" required />
                            <div className="flex justify-end sm:col-span-2"><button className="btn btn-sm btn-primary">{t("addVersion")}</button></div>
                          </form>
                        )}
                        {(staff || d.createdBy === user.userId) && (
                          <form action={deleteDocument} className="mt-2"><input type="hidden" name="documentId" value={d.id} /><ConfirmButton message={tc("confirmDelete")}>{t("delete")}</ConfirmButton></form>
                        )}
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      {uploadCats.length > 0 && (
        <details className="card order-1 lg:sticky lg:top-20 lg:order-2" open={!!erreur}>
          <summary className="cursor-pointer p-4 text-sm font-semibold text-brand">+ {t("upload")}</summary>
          <form action={uploadDocument} className="space-y-3 px-4 pb-4">
          <input type="hidden" name="projectId" value={id} />
          <div><label className="label" htmlFor="category">{t("category")}</label>
            <select className="field" id="category" name="category" defaultValue={uploadCats[0]}>{uploadCats.map((c) => <option key={c} value={c}>{tk(c)}</option>)}</select></div>
          <div><label className="label" htmlFor="file">{t("file")}</label><input className="field" id="file" type="file" name="file" multiple required /></div>
          <div><label className="label" htmlFor="title">{t("title")}</label><input className="field" id="title" name="title" placeholder={t("titlePlaceholder")} /></div>
          <div className="grid grid-cols-[5rem_1fr] gap-2">
            <div><label className="label" htmlFor="indice">{t("indice")}</label><input className="field" id="indice" name="indice" placeholder="A" maxLength={10} /></div>
            <div><label className="label" htmlFor="lotId">{t("lot")}</label>
              <select className="field" id="lotId" name="lotId" defaultValue=""><option value="">—</option>{ls.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
          </div>
          {uploadDossiers.length > 0 && (
            <div><label className="label" htmlFor="dossierId">{t("dossier")}</label>
              <select className="field" id="dossierId" name="dossierId" defaultValue=""><option value="">—</option>{uploadDossiers.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select>
              <p className="mt-1 text-[13px] text-muted">{t("dossierHint")}</p></div>
          )}
          <button className="btn btn-primary w-full">{t("send")}</button>
          <p className="text-[13px] text-muted">{t("limits")}</p>
        </form>
        </details>
      )}
    </div>
  );
}
