import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "./schema";

const url = process.env.DATABASE_URL ?? "mysql://chattal:chattal@127.0.0.1:3306/chattal";

// Un seul pool par processus (le rechargement à chaud de Next recrée les modules).
const g = globalThis as unknown as { __pool?: mysql.Pool };
export const pool = g.__pool ?? mysql.createPool({ uri: url, connectionLimit: 5, timezone: "Z", dateStrings: ["DATE"] });
if (process.env.NODE_ENV !== "production") g.__pool = pool;

export const db = drizzle(pool, { schema, mode: "default" });
export { schema };
