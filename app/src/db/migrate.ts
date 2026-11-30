import type { RowDataPacket } from "mysql2";
import { pool } from "./index";
import { MIGRATIONS } from "./migrations.generated";

/** Applique, dans l'ordre, les migrations qui ne l'ont pas encore été. Sans effet si la base est à jour. */
export async function runMigrations(): Promise<string[]> {
  await pool.query("create table if not exists app_migrations (tag varchar(100) primary key, applied_at datetime not null default current_timestamp)");
  const [rows] = await pool.query<RowDataPacket[]>("select tag from app_migrations");
  const done = new Set(rows.map((r) => r.tag as string));
  const applied: string[] = [];
  for (const m of MIGRATIONS) {
    if (done.has(m.tag)) continue;
    for (const sql of m.statements) await pool.query(sql);
    await pool.query("insert into app_migrations (tag) values (?)", [m.tag]);
    applied.push(m.tag);
  }
  return applied;
}
