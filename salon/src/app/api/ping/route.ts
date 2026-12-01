import { pool } from "@/db";

export const dynamic = "force-dynamic";

/**
 * Keeps the app awake. The hosting stops it after five minutes without a request, and the first click after that
 * has to wait for it to start again; open screens and the scheduler call this so that never happens during the day.
 * It also touches the database, so its connection is ready too.
 */
export async function GET() {
  try { await pool.query("select 1"); return Response.json({ ok: true }); }
  catch { return Response.json({ ok: false }, { status: 503 }); }
}
