import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "./schema";

const url = process.env.DATABASE_URL ?? "mysql://salon:salon@127.0.0.1:3306/salon";

// Un seul pool par processus (le rechargement à chaud de Next recrée les modules).
const g = globalThis as unknown as { __pool?: mysql.Pool };
// Sur l'hébergement, « localhost » peut se résoudre en IPv6 alors que l'utilisateur MySQL n'est autorisé qu'en IPv4.
const target = new URL(url);
if (target.hostname === "localhost") target.hostname = "127.0.0.1";
export const pool = g.__pool ?? mysql.createPool({
  uri: target.toString(), connectionLimit: 4, timezone: "Z", dateStrings: ["DATE"],
  // The database server drops connections left idle; close ours first so no request ever picks up a dead one.
  maxIdle: 0, idleTimeout: 15000, enableKeepAlive: true,
});
if (process.env.NODE_ENV !== "production") g.__pool = pool;

/** A connection the database server dropped while it sat idle fails on first use; the next one from the pool works. */
export const isConnectionError = (e: unknown) => {
  const x = e as { code?: string; message?: string; fatal?: boolean } | null;
  return !!x && (["PROTOCOL_CONNECTION_LOST", "ECONNRESET", "EPIPE", "ETIMEDOUT", "ECONNREFUSED", "PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR"].includes(x.code ?? "") || /closed state|Connection lost|Pool is closed/i.test(x.message ?? ""));
};
// Reads are repeated once, transparently: asking again cannot change anything. Writes are never repeated here.
const g2 = pool as unknown as { __retry?: boolean; query: (...a: unknown[]) => Promise<unknown>; execute: (...a: unknown[]) => Promise<unknown> };
if (!g2.__retry) {
  g2.__retry = true;
  for (const m of ["query", "execute"] as const) {
    const raw = g2[m].bind(pool);
    g2[m] = async (...a: unknown[]) => {
      const sql = typeof a[0] === "string" ? a[0] : (a[0] as { sql?: string })?.sql ?? "";
      try { return await raw(...a); }
      catch (e) { if (isConnectionError(e) && /^\s*select\b/i.test(sql)) return raw(...a); throw e; }
    };
  }
}

export const db = drizzle(pool, { schema, mode: "default" });
export { schema };
