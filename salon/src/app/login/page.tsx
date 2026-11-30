import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { staff } from "@/db/schema";
import { currentStaff, deviceTrusted } from "@/lib/auth";
import { enterSalonCode } from "../actions";
import { ActionForm } from "@/components/form";
import { LocaleProvider } from "@/components/i18n";
import { PinLogin } from "./pin";

export const dynamic = "force-dynamic";

export default async function Login() {
  if (await currentStaff()) redirect("/agenda");
  const trusted = await deviceTrusted();
  const team = trusted ? await db.select({ id: staff.id, name: staff.name, role: staff.role, color: staff.color, locale: staff.locale })
    .from(staff).where(eq(staff.active, true)).orderBy(asc(staff.createdAt), asc(staff.name)) : [];
  return (
    <LocaleProvider locale="fr">
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-8 px-4 py-10">
        <div className="text-center">
          <div className="font-display text-3xl tracking-wide text-brand">VELOURS DE MOSCOU</div>
          <div className="eyebrow mt-1">Nails &amp; Lashes</div>
        </div>
        {trusted ? <PinLogin team={team} /> : (
          <ActionForm action={enterSalonCode} className="card w-full p-5">
            <label className="label" htmlFor="code">Code du salon</label>
            <input id="code" name="code" type="password" autoComplete="off" required autoFocus className="field" />
            <p className="mt-2 text-[13px] text-muted">À saisir une seule fois sur cet appareil.</p>
            <button className="btn btn-primary mt-4 w-full">Continuer</button>
          </ActionForm>
        )}
      </main>
    </LocaleProvider>
  );
}
