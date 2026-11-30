import { Readable } from "node:stream";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentVersions, documents, dossiers } from "@/db/schema";
import { currentUser, loadProject } from "@/lib/auth";
import { canSeeDocument } from "@/lib/policy";
import { openStored } from "@/lib/storage";

// Seule porte de sortie des fichiers : chaque téléchargement repasse par les règles d'accès.
export async function GET(_req: Request, { params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  const user = await currentUser();
  if (!user) return new Response("Non connecté", { status: 401 });
  const [row] = await db.select({ v: documentVersions, d: documents }).from(documentVersions)
    .innerJoin(documents, eq(documents.id, documentVersions.documentId)).where(eq(documentVersions.id, versionId)).limit(1);
  // Même réponse pour « n'existe pas » et « pas le droit » : on ne confirme pas l'existence d'un fichier.
  const notFound = new Response("Introuvable", { status: 404 });
  if (!row) return notFound;
  const loaded = await loadProject(user, row.d.projectId);
  if (!loaded) return notFound;
  const [dossier] = row.d.dossierId
    ? await db.select().from(dossiers).where(and(eq(dossiers.id, row.d.dossierId), eq(dossiers.projectId, row.d.projectId))).limit(1) : [];
  if (!canSeeDocument(user, loaded.ctx, { category: row.d.category, dossier: dossier ?? null })) return notFound;
  try {
    const { stream, size } = await openStored(row.v.storagePath);
    const inline = row.v.mimeType.startsWith("image/") || row.v.mimeType === "application/pdf";
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      headers: {
        "Content-Type": row.v.mimeType, "Content-Length": String(size), "Cache-Control": "private, max-age=3600",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(row.v.fileName)}`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch { return notFound; }
}
