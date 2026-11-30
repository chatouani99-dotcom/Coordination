import { currentUser, loadProject } from "@/lib/auth";
import { pdfResponse, slug } from "@/lib/pdf-response";
import { today } from "@/lib/progress";
import { progressPdf } from "@/lib/reports";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  const loaded = user && (await loadProject(user, id));
  if (!loaded) return new Response("Introuvable", { status: 404 });
  return pdfResponse(await progressPdf(id), `${slug(loaded.project.name)}-avancement-${today()}.pdf`);
}
