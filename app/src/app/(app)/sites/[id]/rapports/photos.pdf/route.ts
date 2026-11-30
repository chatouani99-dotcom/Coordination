import { currentUser, loadProject } from "@/lib/auth";
import { pdfResponse, slug } from "@/lib/pdf-response";
import { today } from "@/lib/progress";
import { photosPdf } from "@/lib/reports";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  const loaded = user && (await loadProject(user, id));
  if (!loaded) return new Response("Introuvable", { status: 404 });
  const q = new URL(req.url).searchParams;
  const to = DATE.test(q.get("au") ?? "") ? q.get("au")! : today();
  const from = DATE.test(q.get("du") ?? "") ? q.get("du")! : to;
  const { pdf } = await photosPdf(id, from, to);
  return pdfResponse(pdf, `${slug(loaded.project.name)}-photos-${to}.pdf`);
}
