import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { logout, setLocale } from "@/app/actions";
import { requireUser } from "@/lib/auth";
import { canManageDirectory } from "@/lib/policy";
import { Dropdown } from "@/components/client";
import { Icon } from "@/components/icons";

const LANGS = [["fr", "Français"], ["ar", "العربية"], ["en", "English"]] as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const t = await getTranslations("nav");
  const directory = canManageDirectory(user);
  return (
    <>
      {/* Bandeau blanc : le logo CHATTAL est dessiné pour un fond clair. Le liseré rouge porte la couleur de marque. */}
      <header className="sticky top-0 z-30 border-b-[3px] border-brand bg-surface">
        <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-5 px-4">
          <Link href="/" className="flex-none" aria-label="CHATTAL Ingénierie & Coordination">
            <Image src="/logo-chattal.png" alt="CHATTAL Ingénierie & Coordination" width={300} height={100} priority unoptimized className="h-11 w-auto" />
          </Link>
          <nav className="hidden gap-1 text-sm font-semibold md:flex">
            <Link href="/" className="rounded-md px-2.5 py-1.5 hover:bg-sunk">{t("sites")}</Link>
            {directory && <Link href="/annuaire" className="rounded-md px-2.5 py-1.5 hover:bg-sunk">{t("directory")}</Link>}
          </nav>
          <Dropdown className="relative ms-auto" summary={
            <summary className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-sunk" aria-label={t("menu")}>
              <span className="hidden text-end text-[13px] leading-tight md:block"><b className="block">{user.fullName}</b><span className="text-muted">{user.orgName}</span></span>
              <Icon name="menu" className="size-6" />
            </summary>}>
            <div className="absolute end-0 top-full mt-2 w-64 rounded-[10px] border border-line bg-surface p-2 text-ink shadow-xl">
              <div className="border-b border-line px-3 py-2">
                <b className="block text-sm">{user.fullName}</b>
                <span className="block truncate text-[13px] text-muted">{user.orgName}</span>
              </div>
              <Link href="/" className="block rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-sunk md:hidden">{t("sites")}</Link>
              {directory && <Link href="/annuaire" className="block rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-sunk md:hidden">{t("directory")}</Link>}
              <form action={setLocale} className="my-1 flex gap-1 border-y border-line px-1 py-2">
                {LANGS.map(([code, label]) => (
                  <button key={code} name="locale" value={code} aria-pressed={user.locale === code}
                    className={`flex-1 rounded-lg px-1 py-2 text-[13px] font-semibold ${user.locale === code ? "bg-brand text-white" : "hover:bg-sunk"}`}>{label}</button>
                ))}
              </form>
              <form action={logout}><button className="w-full rounded-lg px-3 py-2.5 text-start text-sm font-semibold text-crit hover:bg-sunk">{t("logout")}</button></form>
            </div>
          </Dropdown>
        </div>
      </header>
      <main className="mx-auto max-w-[1180px] px-4 pt-5 pb-20">{children}</main>
    </>
  );
}
