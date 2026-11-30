// Usage : SEED_ADMIN_EMAIL=… [SEED_ADMIN_PASSWORD=…] npx tsx scripts/seed.ts
import { pool } from "../src/db";
import { seedInitial } from "../src/lib/seed";

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL;
  if (!email) throw new Error("SEED_ADMIN_EMAIL est requis");
  const r = await seedInitial({ email, name: process.env.SEED_ADMIN_NAME ?? "Yahia", password: process.env.SEED_ADMIN_PASSWORD });
  console.log(r.created ? `Créé : ${r.sites} sites, administrateur ${email}` : "Base déjà initialisée : rien à faire.");
}

main().then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
