import type { RowDataPacket } from "mysql2";
import { pool } from "@/db";
import { runMigrations } from "@/db/migrate";
import { BACKUP_DIR, fingerprint, importPreviousBackups, listBackups, restoreBackup, writeBackup } from "@/lib/backup";
import { cronToken, isSetupCall } from "@/lib/secrets";
import { seedInitial } from "@/lib/seed";
import { saveSetting } from "@/lib/settings";

export const dynamic = "force-dynamic";

/**
 * First start and updates. Always in this order: back up what is there, apply pending migrations,
 * create the starting data on an empty database. Starting PINs are returned once, here.
 * `?restore=<file>&confirm=RESTORE` puts a backup back instead.
 */
export async function GET(req: Request) {
  if (!isSetupCall(req)) return new Response("Refused", { status: 401 });
  const url = new URL(req.url);

  // Read-only: what is in the database right now, table by table. Used to compare two sites during a move.
  if (url.searchParams.get("fingerprint")) return Response.json({ tables: await fingerprint(), backups: await listBackups() });
  if (url.searchParams.get("import")) return Response.json({ imported: await importPreviousBackups(), backups: (await listBackups()).length });

  const restore = url.searchParams.get("restore");
  if (restore) {
    if (url.searchParams.get("confirm") !== "RESTORE") return Response.json({ error: "Add confirm=RESTORE", backups: await listBackups() }, { status: 400 });
    return Response.json({ restored: restore, rows: await restoreBackup(restore) });
  }

  let backup: { file: string; bytes: number } | { error: string } | null = null;
  const [existing] = await pool.query<RowDataPacket[]>("select count(*) as n from information_schema.tables where table_schema = database() and table_name = 'staff'");
  if (Number(existing[0].n) > 0) {
    try { backup = await writeBackup(); } catch (e) { backup = { error: String(e) }; }
    // A failed backup stops the update: never change the structure of data that could not be saved first.
    if ("error" in backup && url.searchParams.get("force") !== "1") return Response.json({ backup, migrations: [], note: "Backup failed; nothing was changed." }, { status: 500 });
  }
  const migrations = await runMigrations();
  const seed = await seedInitial();
  if (backup && "file" in backup) await saveSetting("backup", { lastAt: new Date().toISOString(), lastFile: backup.file, lastBytes: backup.bytes });
  return Response.json({ backup, backupDir: BACKUP_DIR, migrations, seeded: seed.created, pins: seed.pins, cronToken: cronToken(), backups: (await listBackups()).length });
}
