import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { login } from "@/app/actions";
import { currentUser } from "@/lib/auth";

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  if (await currentUser()) redirect("/");
  const t = await getTranslations("auth");
  const { erreur } = await searchParams;
  return (
    <form action={login} className="space-y-4">
      <h1 className="text-xl font-bold">{t("title")}</h1>
      {erreur && <p role="alert" className="rounded-lg bg-crit-soft px-3 py-2 text-sm text-crit">{t(erreur === "lien" ? "badLink" : "badLogin")}</p>}
      <div>
        <label className="label" htmlFor="email">{t("email")}</label>
        <input className="field" id="email" name="email" type="email" autoComplete="username" required dir="ltr" />
      </div>
      <div>
        <label className="label" htmlFor="password">{t("password")}</label>
        <input className="field" id="password" name="password" type="password" autoComplete="current-password" required dir="ltr" />
      </div>
      <button className="btn btn-primary w-full">{t("submit")}</button>
      <p className="text-[13px] text-muted">{t("forgot")}</p>
    </form>
  );
}
