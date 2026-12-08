import { pool } from "../src/db";
import { applyDataPatches } from "../src/lib/seed/patches";

applyDataPatches().then((a) => { console.log(a.length ? a.join("\n") : "Aucune mise à jour de données."); return pool.end(); })
  .catch((e) => { console.error(e); process.exit(1); });
