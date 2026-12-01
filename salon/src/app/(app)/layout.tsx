import { requireStaff } from "@/lib/auth";
import { tr } from "@/lib/i18n";
import { isAdmin, isDesk } from "@/lib/policy";
import { LocaleProvider } from "@/components/i18n";
import { LocaleSwitch, NavLinks } from "@/components/nav";
import { setMyLocale } from "../actions";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireStaff();
  const t = tr(me.locale);
  const desk = isDesk(me.role), admin = isAdmin(me.role);
  const links = [
    { href: "/agenda", label: desk ? t("Agenda") : t("My day") },
    ...(desk ? [{ href: "/caisse", label: t("Caisse") }, { href: "/clients", label: t("Clients") }] : []),
    { href: "/journee", label: desk ? t("Day report") : t("My earnings") },
    ...(desk ? [{ href: "/stock", label: t("Stock") }] : []),
    ...(admin ? [{ href: "/rapports", label: t("Dashboard") }, { href: "/services", label: t("Services") }, { href: "/equipe", label: t("Team") }, { href: "/reglages", label: t("Settings") }] : []),
  ];
  return (
    <LocaleProvider locale={me.locale}>
      <header className="no-print sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-3 py-2 sm:px-5">
          <span className="font-display text-lg tracking-wide text-brand">VELOURS</span>
          <nav className="hidden flex-1 gap-1 md:flex"><NavLinks links={links} /></nav>
          <div className="ml-auto flex items-center gap-2">
            <LocaleSwitch locale={me.locale} action={setMyLocale} />
            <span className="hidden items-center gap-1.5 text-sm font-semibold sm:flex">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: me.color }} />{me.name}
            </span>
            <form action="/logout" method="post"><button className="btn btn-sm">{t("Switch user")}</button></form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-3 pt-4 pb-24 sm:px-5 md:pb-10">{children}</main>
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 flex gap-1 overflow-x-auto border-t border-line bg-surface px-2 py-1.5 pb-[max(6px,env(safe-area-inset-bottom))] md:hidden">
        <NavLinks links={links} mobile />
      </nav>
    </LocaleProvider>
  );
}
