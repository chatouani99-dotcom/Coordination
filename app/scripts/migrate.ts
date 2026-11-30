import { pool } from "../src/db";
import { runMigrations } from "../src/db/migrate";

runMigrations().then((a) => { console.log(a.length ? `Migrations appliquées : ${a.join(", ")}` : "Base à jour."); return pool.end(); })
  .catch((e) => { console.error(e); process.exit(1); });
