import "server-only";
import { mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import type { RowDataPacket } from "mysql2";
import { pool } from "@/db";

// Outside the website folder: never served to the public, and kept from one version of the app to the next.
export const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR ?? path.join(homedir(), "velours-backups"));
// When the site is moved to another address, the previous site's backup folder: read from, never written to.
const PREVIOUS_DIR = process.env.RESTORE_FROM_DIR ? path.resolve(process.env.RESTORE_FROM_DIR) : null;
const KEEP = 45;
const NAME = /^velours-\d{4}-\d{2}-\d{2}-\d{4,6}(-\d+)?\.json\.gz$/;

type Dump = { version: 1; takenAt: string; tables: Record<string, Record<string, unknown>[]> };

async function tableNames(): Promise<string[]> {
  const [rows] = await pool.query<RowDataPacket[]>("select table_name as t from information_schema.tables where table_schema = database() and table_type = 'BASE TABLE'");
  return rows.map((r) => String(r.t)).sort();
}

/** Every table, every row, as one compressed JSON document. Reads the database as it is, whatever the app version. */
export async function dumpDatabase(): Promise<Buffer> {
  const dump: Dump = { version: 1, takenAt: new Date().toISOString(), tables: {} };
  for (const t of await tableNames()) {
    const [rows] = await pool.query<RowDataPacket[]>(`select * from \`${t}\``);
    dump.tables[t] = rows as Record<string, unknown>[];
  }
  return gzipSync(Buffer.from(JSON.stringify(dump)));
}

export async function writeBackup(): Promise<{ file: string; bytes: number }> {
  await mkdir(BACKUP_DIR, { recursive: true, mode: 0o700 });
  const data = await dumpDatabase();
  const d = new Date().toISOString();
  const stem = `velours-${d.slice(0, 10)}-${d.slice(11, 13)}${d.slice(14, 16)}${d.slice(17, 19)}`;
  // "wx": an existing backup is never overwritten. Two backups in the same second get different names.
  let file = `${stem}.json.gz`;
  for (let n = 2; ; n++) {
    try { await writeFile(path.join(BACKUP_DIR, file), data, { mode: 0o600, flag: "wx" }); break; }
    catch (e) { if ((e as { code?: string }).code !== "EEXIST" || n > 50) throw e; file = `${stem}-${n}.json.gz`; }
  }
  const all = (await readdir(BACKUP_DIR)).filter((f) => NAME.test(f)).sort();
  for (const old of all.slice(0, Math.max(0, all.length - KEEP))) await unlink(path.join(BACKUP_DIR, old));
  return { file, bytes: data.length };
}

export async function listBackups(): Promise<{ file: string; bytes: number }[]> {
  try {
    const files = (await readdir(BACKUP_DIR)).filter((f) => NAME.test(f)).sort().reverse();
    return Promise.all(files.map(async (file) => ({ file, bytes: (await stat(path.join(BACKUP_DIR, file))).size })));
  } catch { return []; }
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
/**
 * Puts a backup file back: every table in the file is emptied and refilled, in one transaction.
 * Tables that exist now but not in the file are left alone. A fresh backup is written first.
 */
export async function restoreBackup(file: string): Promise<Record<string, number>> {
  if (!NAME.test(file)) throw new Error("Unknown backup file");
  const raw = await readFile(path.join(BACKUP_DIR, file)).catch(async (e) => { if (!PREVIOUS_DIR) throw e; return readFile(path.join(PREVIOUS_DIR, file)); });
  const dump = JSON.parse(gunzipSync(raw).toString()) as Dump;
  if (dump.version !== 1) throw new Error("Unsupported backup format");
  await writeBackup();
  const existing = new Set(await tableNames());
  const counts: Record<string, number> = {};
  const conn = await pool.getConnection();
  try {
    await conn.query("set foreign_key_checks = 0");
    await conn.beginTransaction();
    for (const [t, rows] of Object.entries(dump.tables)) {
      if (!existing.has(t) || !/^[a-z_]+$/.test(t)) continue;
      const [cols] = await conn.query<RowDataPacket[]>("select column_name as c, data_type as d from information_schema.columns where table_schema = database() and table_name = ?", [t]);
      const types = new Map(cols.map((c) => [String(c.c), String(c.d)]));
      await conn.query(`delete from \`${t}\``);
      for (const row of rows) {
        const keys = Object.keys(row).filter((k) => types.has(k));
        const values = keys.map((k) => {
          const v = row[k], type = types.get(k);
          if (v === null || v === undefined) return null;
          // Structured values (lists of services on a booking…) go back as text, whatever the server calls the column type.
          if (typeof v === "object") return JSON.stringify(v);
          if (type === "datetime" && typeof v === "string" && ISO.test(v)) return new Date(v);
          return v;
        });
        await conn.query(`insert into \`${t}\` (${keys.map((k) => `\`${k}\``).join(",")}) values (${keys.map(() => "?").join(",")})`, values);
      }
      counts[t] = rows.length;
    }
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; }
  finally { await conn.query("set foreign_key_checks = 1"); conn.release(); }
  return counts;
}

/** Copies the previous site's backups into this site's folder, without replacing any file already here. */
export async function importPreviousBackups(): Promise<string[]> {
  if (!PREVIOUS_DIR) return [];
  await mkdir(BACKUP_DIR, { recursive: true, mode: 0o700 });
  const copied: string[] = [];
  for (const f of (await readdir(PREVIOUS_DIR)).filter((x) => NAME.test(x)).sort()) {
    try { await writeFile(path.join(BACKUP_DIR, f), await readFile(path.join(PREVIOUS_DIR, f)), { mode: 0o600, flag: "wx" }); copied.push(f); }
    catch (e) { if ((e as { code?: string }).code !== "EEXIST") throw e; }
  }
  return copied;
}

/** Row count and a fingerprint of every table, to prove two databases hold the same data. */
export async function fingerprint(): Promise<Record<string, { rows: number; hash: string }>> {
  const { createHash } = await import("node:crypto");
  const out: Record<string, { rows: number; hash: string }> = {};
  for (const t of await tableNames()) {
    const [rows] = await pool.query<RowDataPacket[]>(`select * from \`${t}\``);
    // Sorted by content, so the order rows come back in does not matter.
    // The "last backup" note is rewritten by the very act of backing up: it is the one row allowed to differ.
    const lines = (rows as Record<string, unknown>[]).filter((r) => !(t === "settings" && r.key === "backup")).map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k] instanceof Date ? (r[k] as Date).toISOString() : typeof r[k] === "object" && r[k] !== null ? JSON.stringify(r[k]) : r[k]]))).sort();
    out[t] = { rows: lines.length, hash: createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 16) };
  }
  return out;
}
