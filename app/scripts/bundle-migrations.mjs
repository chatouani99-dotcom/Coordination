// Regroupe les migrations SQL de ./drizzle dans un module TypeScript, pour que l'application
// puisse les appliquer elle-même sur le serveur (pas d'accès en ligne de commande sur l'hébergement).
import { readFileSync, writeFileSync } from "node:fs";

const journal = JSON.parse(readFileSync(new URL("../drizzle/meta/_journal.json", import.meta.url), "utf8"));
const migrations = journal.entries.map((e) => ({
  tag: e.tag,
  statements: readFileSync(new URL(`../drizzle/${e.tag}.sql`, import.meta.url), "utf8").split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean),
}));
writeFileSync(new URL("../src/db/migrations.generated.ts", import.meta.url),
  `// Fichier généré par scripts/bundle-migrations.mjs — ne pas modifier à la main.\nexport const MIGRATIONS: { tag: string; statements: string[] }[] = ${JSON.stringify(migrations, null, 2)};\n`);
console.log(`${migrations.length} migration(s) regroupée(s)`);
