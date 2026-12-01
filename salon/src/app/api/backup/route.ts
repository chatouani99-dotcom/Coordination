import { db } from "@/db";
import { auditLog } from "@/db/schema";
import { currentStaff } from "@/lib/auth";
import { dumpDatabase } from "@/lib/backup";
import { newId } from "@/lib/crypto";
import { salonDay } from "@/lib/format";

export const dynamic = "force-dynamic";

/** A full copy of the database, downloaded by the owner to keep somewhere other than the server. */
export async function GET() {
  const me = await currentStaff();
  if (!me || me.role !== "owner") return new Response("Refused", { status: 403 });
  const data = await dumpDatabase();
  await db.insert(auditLog).values({ id: newId(), staffId: me.id, action: "backup.download", entity: "backup", entityId: "full", data: { bytes: data.length } });
  return new Response(new Uint8Array(data), { headers: {
    "Content-Type": "application/gzip", "Content-Disposition": `attachment; filename="velours-sauvegarde-${salonDay()}.json.gz"`, "Cache-Control": "no-store",
  } });
}
