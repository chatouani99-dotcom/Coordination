import { currentUser, loadProject } from "@/lib/auth";
import { siteFinanceCsv } from "@/lib/finance-reports";
import { slug } from "@/lib/pdf-response";
import { canSeeFinances } from "@/lib/policy";
import { today } from "@/lib/progress";

/** Situation financière du site pour Excel. Pilotage uniquement. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  const loaded = user && (await loadProject(user, id));
  if (!loaded || !canSeeFinances(user, loaded.ctx)) return new Response("Introuvable", { status: 404 });
  return new Response(await siteFinanceCsv(id), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "private, no-store", "Content-Disposition": `attachment; filename="${slug(loaded.project.name)}-situation-financiere-${today()}.csv"` },
  });
}
