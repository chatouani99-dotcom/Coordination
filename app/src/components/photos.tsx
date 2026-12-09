import { getTranslations } from "next-intl/server";
import { Gallery } from "./gallery";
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

/** Fichiers joints : les photos s'ouvrent dans une visionneuse avec balayage. */
export async function Photos({ items }: { items?: Photo[] }) {
  if (!items?.length) return null;
  const t = await getTranslations("common");
  return <Gallery items={items} labels={{ close: t("close"), previous: t("previous"), next: t("next") }} />;
}
