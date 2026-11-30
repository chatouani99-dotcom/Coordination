import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { logout, setLocale } from "@/app/actions";
import { requireUser } from "@/lib/auth";
import { canManageDirectory } from "@/lib/policy";

const LANGS = [["fr", "FR"], ["ar", "ع"], ["en", "EN"]] as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const t = await getTranslations("nav");
  return (
    <>
      <header className="sticky top-0 z-20 bg-brand text-white">
        <div className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-md border-2 border-white text-sm font-bold">C</span>
            <span className="leading-tight">
              <b className="block text-[15px] tracking-[.12em]">CHATTAL</b>
              <span className="block text-[11.5px] opacity-85">Project Control</span>
            </span>
          </Link>
          <nav className="flex gap-1 text-sm font-semibold">
            <Link href="/" className="rounded-md px-2.5 py-1.5 hover:bg-white/15">{t("sites")}</Link>
            {canManageDirectory(user) && <Link href="/annuaire" className="rounded-md px-2.5 py-1.5 hover:bg-white/15">{t("directory")}</Link>}
          </nav>
          <div className="ms-auto flex items-center gap-3 text-[13px]">
            <form action={setLocale} className="flex overflow-hidden rounded-md border border-white/40">
              {LANGS.map(([code, label]) => (
                <button key={code} name="locale" value={code} aria-pressed={user.locale === code}
                  className={`px-2 py-1 font-semibold ${user.locale === code ? "bg-white text-brand" : "hover:bg-white/15"}`}>{label}</button>
              ))}
            </form>
            <span className="hidden text-end leading-tight sm:block">
              <b className="block">{user.fullName}</b>
              <span className="opacity-85">{user.orgName}</span>
            </span>
            <form action={logout}><button className="rounded-md border border-white/40 px-2.5 py-1 font-semibold hover:bg-white/15">{t("logout")}</button></form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-20">{children}</main>
    </>
  );
}
