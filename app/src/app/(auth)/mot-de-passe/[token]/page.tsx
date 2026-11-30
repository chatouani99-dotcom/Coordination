import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { setPassword } from "@/app/actions";
import { findAuthToken } from "@/lib/auth";

export default async function Page({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ erreur?: string }> }) {
  const { token } = await params;
  if (!(await findAuthToken(token))) redirect("/connexion?erreur=lien");
  const t = await getTranslations("auth");
  const { erreur } = await searchParams;
  return (
    <form action={setPassword} className="space-y-4">
      <h1 className="text-xl font-bold">{t("choosePassword")}</h1>
      {erreur && <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-sm text-crit">{t("badPassword")}</p>}
      <input type="hidden" name="token" value={token} />
      <div>
        <label className="label" htmlFor="password">{t("newPassword")}</label>
        <input className="field" id="password" name="password" type="password" autoComplete="new-password" minLength={10} required dir="ltr" />
        <p className="mt-1 text-[13px] text-muted">{t("passwordRule")}</p>
      </div>
      <div>
        <label className="label" htmlFor="confirm">{t("confirm")}</label>
        <input className="field" id="confirm" name="confirm" type="password" autoComplete="new-password" required dir="ltr" />
      </div>
      <button className="btn btn-primary w-full">{t("save")}</button>
    </form>
  );
}
