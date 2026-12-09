import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "./schema";

const url = process.env.DATABASE_URL ?? "mysql://chattal:chattal@127.0.0.1:3306/chattal";

// Un seul pool par processus (le rechargement à chaud de Next recrée les modules).
const g = globalThis as unknown as { __pool?: mysql.Pool };
// Sur l'hébergement, « localhost » peut se résoudre en IPv6 alors que l'utilisateur MySQL n'est autorisé qu'en IPv4.
const target = new URL(url);
if (target.hostname === "localhost") target.hostname = "127.0.0.1";
export const pool = g.__pool ?? mysql.createPool({
  uri: target.toString(), connectionLimit: 5, timezone: "Z", dateStrings: ["DATE"],
  // L'hébergeur ferme les connexions restées inactives : on les rend avant lui, et on garde en vie celles qui servent.
  maxIdle: 2, idleTimeout: 30_000, enableKeepAlive: true, keepAliveInitialDelay: 10_000, connectTimeout: 10_000, waitForConnections: true,
});
if (process.env.NODE_ENV !== "production") g.__pool = pool;

export const db = drizzle(pool, { schema, mode: "default" });
export { schema };
