import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { meetings } from "@/db/schema";
import { currentUser, loadProject } from "@/lib/auth";
import { pdfResponse, slug } from "@/lib/pdf-response";
import { minutesPdf } from "@/lib/reports";
import { localDate } from "@/lib/time";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; mid: string }> }) {
  const { id, mid } = await params;
  const user = await currentUser();
  const loaded = user && (await loadProject(user, id));
  const [m] = loaded ? await db.select().from(meetings).where(and(eq(meetings.id, mid), eq(meetings.projectId, id))).limit(1) : [];
  if (!loaded || !m) return new Response("Introuvable", { status: 404 });
  return pdfResponse(await minutesPdf(mid), `${slug(loaded.project.name)}-CR-${localDate(m.startsAt)}.pdf`);
}
