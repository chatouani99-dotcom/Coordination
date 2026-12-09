import { currentUser, loadProject } from "@/lib/auth";
import { statementCsv, statementData, statementPdf } from "@/lib/finance-reports";
import { pdfResponse, slug } from "@/lib/pdf-response";
import { canSeeFinances } from "@/lib/policy";

const missing = () => new Response("Introuvable", { status: 404 });

/** Édition d'un décompte en PDF ou pour Excel. Pilotage uniquement : même réponse qu'une page inexistante sinon. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; sid: string; format: string }> }) {
  const { id, sid, format } = await params;
  const user = await currentUser();
  const loaded = user && (await loadProject(user, id));
  if (!loaded || !canSeeFinances(user, loaded.ctx) || !/^[0-9a-f-]{36}$/.test(sid) || (format !== "pdf" && format !== "csv")) return missing();
  const d = await statementData(id, sid);
  if (!d) return missing();
  const name = `${slug(loaded.project.name)}-${slug(d.org.name)}-decompte-${d.st.number}${d.st.isFinal ? "-definitif" : ""}`;
  if (format === "pdf") return pdfResponse(await statementPdf(d), `${name}.pdf`);
  return new Response(statementCsv(d), { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "private, no-store", "Content-Disposition": `attachment; filename="${name}.csv"` } });
}
