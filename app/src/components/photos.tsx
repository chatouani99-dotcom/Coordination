import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentVersions, documents } from "@/db/schema";

export type Photo = { versionId: string; fileName: string; isImage: boolean };

/** Fichiers joints aux réserves, visites ou réunions d'un site, regroupés par élément. */
export async function attachmentsFor(projectId: string, entityType: string): Promise<Map<string, Photo[]>> {
  const rows = await db.select({ entityId: documents.entityId, v: documentVersions }).from(documentVersions)
    .innerJoin(documents, eq(documents.id, documentVersions.documentId))
    .where(and(eq(documents.projectId, projectId), eq(documents.entityType, entityType))).orderBy(asc(documentVersions.createdAt));
  const map = new Map<string, Photo[]>();
  for (const r of rows) {
    if (!r.entityId) continue;
    const list = map.get(r.entityId) ?? [];
    list.push({ versionId: r.v.id, fileName: r.v.fileName, isImage: r.v.mimeType.startsWith("image/") });
    map.set(r.entityId, list);
  }
  return map;
}

export function Photos({ items }: { items?: Photo[] }) {
  if (!items?.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {items.map((p) => (
        <a key={p.versionId} href={`/fichiers/${p.versionId}`} target="_blank" rel="noopener" title={p.fileName}>
          {/* eslint-disable-next-line @next/next/no-img-element -- fichier privé servi après contrôle des droits */}
          {p.isImage ? <img src={`/fichiers/${p.versionId}`} alt={p.fileName} loading="lazy" className="size-16 rounded-md border border-line object-cover" />
            : <span className="grid size-16 place-items-center rounded-md border border-line bg-sunk text-xs text-muted">PDF</span>}
        </a>
      ))}
    </div>
  );
}
