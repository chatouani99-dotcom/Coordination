import { lt } from "drizzle-orm";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { writeBackup } from "@/lib/backup";
import { isCronCall } from "@/lib/secrets";
import { getSettings, saveSetting } from "@/lib/settings";
import { pruneThrottle } from "@/lib/throttle";

export const dynamic = "force-dynamic";
const BACKUP_EVERY_HOURS = 20;

/** Called every hour by the hosting's scheduler: one backup a day, and housekeeping. */
export async function GET(req: Request) {
  if (!isCronCall(req)) return new Response("Refused", { status: 401 });
  const s = await getSettings();
  const due = !s.backup.lastAt || Date.now() - Date.parse(s.backup.lastAt) > BACKUP_EVERY_HOURS * 3600000;
  let backup: string | null = null;
  if (due) {
    const b = await writeBackup();
    await saveSetting("backup", { lastAt: new Date().toISOString(), lastFile: b.file, lastBytes: b.bytes });
    backup = b.file;
  }
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await pruneThrottle();
  return Response.json({ ok: true, backup });
}
