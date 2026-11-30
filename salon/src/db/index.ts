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

export const db = drizzle(pool, { schema, mode: "default" });
export { schema };
