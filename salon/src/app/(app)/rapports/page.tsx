import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { isDay, mad, salonDay } from "@/lib/format";
import { INTL, tr } from "@/lib/i18n";
import { commissionPaid, periodReport, presetRange } from "@/lib/reports";
import { paySheetBytes } from "@/lib/escpos";
import { ActionForm } from "@/components/form";
import { payCommission } from "../../actions";
import { openSession } from "@/lib/cash";
import { timeLabel } from "@/lib/format";
import { PrintPage } from "./print";

const PRESETS = [["today", "Today"], ["yesterday", "Yesterday"], ["week", "This week"], ["month", "This month"], ["last-month", "Last month"]] as const;
const salonDayLabel = (d: Date) => salonDay(d).slice(5).split("-").reverse().join("/");
const METHOD: Record<string, string> = { cash: "Cash", card: "Card", transfer: "Transfer", voucher: "Gift voucher", package: "Package", points: "Points" };

export default async function Rapports({ searchParams }: { searchParams: Promise<{ p?: string; from?: string; to?: string; m?: string }> }) {
  const me = await requireAdmin();
  const t = tr(me.locale);
  const sp = await searchParams, today = salonDay();
  const custom = isDay(sp.from) && isDay(sp.to) && sp.from <= sp.to;
  const preset = custom ? "" : sp.p ?? "month";
  const { from, to } = custom ? { from: sp.from!, to: sp.to! } : presetRange(preset, today);
  const r = await periodReport(from, to);
  const fmt = (d: string) => new Intl.DateTimeFormat(INTL[me.locale], { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${d}T12:00:00Z`));
  const qs = `from=${from}&to=${to}`;
  const peak = Math.max(1, ...r.days.map((d) => d.revenue));
  const sheet = sp.m ? r.masters.find((x) => x.id === sp.m) : undefined;

  if (sheet) {
    // Pay sheet: one master, one period, every paid line, ready to print and sign.
    const byDay = [...new Set(sheet.lines.map((l) => l.day))].sort();
    const done = await commissionPaid(sheet.id, from, to);
    const due = sheet.commission + sheet.tips, remaining = Math.max(0, due - done.paid);
    const drawerOpen = !!(await openSession());
    const dm = (d: string) => d.slice(5).split("-").reverse().join("/");
    const raw = Buffer.from(paySheetBytes({
      salon: "VELOURS DE MOSCOU", name: sheet.name, period: `${from.split("-").reverse().join("/")} - ${to.split("-").reverse().join("/")}`,
      lines: byDay.flatMap((d) => sheet.lines.filter((l) => l.day === d).map((l) => ({ day: dm(d), name: l.name + (l.ticketKind !== "normal" ? (l.ticketKind === "staff" ? " (equipe)" : " (offert)") : ""), qty: l.qty, amount: mad(l.base) }))),
      count: sheet.count, revenue: mad(sheet.base), pct: sheet.commissionPct, commission: mad(sheet.commission), tips: sheet.tips ? mad(sheet.tips) : undefined, total: mad(due),
      paid: done.paid ? mad(done.paid) : undefined, remaining: mad(remaining),
    })).toString("base64");
    return (
      <div className="mx-auto max-w-2xl">
        <div className="no-print mb-4 flex gap-2"><Link href={`/rapports?${qs}`} className="btn">← {t("Dashboard")}</Link><PrintPage label={t("Print")} raw={raw} failed={t("The printer did not answer. Check the USB cable, then try again.")} /></div>
        <div className="card p-6">
          <div className="font-display text-xl tracking-wide text-brand">VELOURS DE MOSCOU</div>
          <h1 className="h1 mt-2">{t("Pay sheet")} — {sheet.name}</h1>
          <p className="num text-sm text-muted">{from.split("-").reverse().join("/")} → {to.split("-").reverse().join("/")}</p>
          <table className="tbl mt-4">
            <thead><tr><th>{t("Date")}</th><th>{t("Service")}</th><th className="!text-right">{t("Qty")}</th><th className="!text-right">{t("Amount")}</th></tr></thead>
            <tbody>
              {byDay.flatMap((d) => sheet.lines.filter((l) => l.day === d).map((l) => (
                <tr key={l.id}><td className="num">{d.slice(5).split("-").reverse().join("/")}</td><td>{l.name}{l.ticketKind !== "normal" && <span className="pill ml-1.5 bg-brand-soft text-brand">{t(l.ticketKind === "staff" ? "Team rate" : "Offered")}{l.commissionCents !== null ? ` → ${mad(l.commissionCents)}` : ""}</span>}</td><td className="num text-right">{l.qty}</td><td className="num text-right">{mad(l.base)}</td></tr>
              )))}
              {!sheet.lines.length && <tr><td colSpan={4} className="!py-5 text-muted">{t("No paid service in this period.")}</td></tr>}
            </tbody>
          </table>
          <dl className="num mt-4 grid grid-cols-2 gap-y-1 border-t-2 border-ink pt-3 text-sm">
            <dt>{t("Services")}</dt><dd className="text-right">{sheet.count}</dd>
            <dt>{t(sheet.base !== sheet.revenue ? "Work done at normal prices" : "Revenue")}</dt><dd className="text-right">{mad(sheet.base)} MAD</dd>
            <dt>{t("Commission")} ({sheet.commissionPct}%)</dt><dd className="text-right text-lg font-bold">{mad(sheet.commission)} MAD</dd>
            {sheet.tips > 0 && <><dt>{t("Tips")} ({sheet.tipRows.length})</dt><dd className="text-right">{mad(sheet.tips)} MAD</dd>
              <dt className="font-bold">{t("Total to pay")}</dt><dd className="text-right text-lg font-bold">{mad(due)} MAD</dd></>}
            {done.paid > 0 && <><dt>{t("Already paid")}</dt><dd className="text-right">{mad(done.paid)} MAD</dd>
              <dt className="font-bold">{t("Still to pay")}</dt><dd className="text-right text-lg font-bold">{mad(remaining)} MAD</dd></>}
          </dl>
          {sheet.tipRows.length > 0 && <ul className="num mt-2 text-[13px] text-muted">{sheet.tipRows.map((x) => <li key={x.id}>{t("Tip")} — {dm(x.day)} — ticket #{x.ticketId} — {t(METHOD[x.method])} — {mad(x.amountCents)} MAD</li>)}</ul>}
          {done.payments.length > 0 && <ul className="num mt-2 text-[13px] text-muted">{done.payments.map((p) => <li key={p.id}>✓ {mad(-p.amountCents)} MAD — {salonDayLabel(p.createdAt)} {timeLabel(p.createdAt)} — {r.team.find((x) => x.id === p.staffId)?.name}</li>)}</ul>}
          <div className="no-print mt-4 rounded-lg border border-line p-3">
            {done.straddling.length > 0 ? <p className="text-sm font-semibold">{t("A commission payment already covers part of this period. Choose the same dates as that payment.")} ({done.straddling.map((p) => `${dm(p.payFrom!)}–${dm(p.payTo!)}`).join(", ")})</p>
              : remaining <= 0 ? <p className="text-sm font-semibold text-ok">{due > 0 ? t("Commission paid in full for this period.") : t("No commission to pay for this period.")}</p>
              : !drawerOpen ? <p className="text-sm font-semibold">{t("Open the drawer to pay the commission from it.")}</p>
              : <ActionForm action={payCommission} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="staffId" value={sheet.id} /><input type="hidden" name="from" value={from} /><input type="hidden" name="to" value={to} />
                  <label className="text-sm">{t("Pay from the drawer (MAD)")}<input name="amount" inputMode="decimal" defaultValue={mad(remaining).replace(/\s/g, "")} key={remaining} className="input mt-1 w-32" /></label>
                  <button className="btn btn-primary">{t("Pay the commission")}</button>
                  <p className="basis-full text-[13px] text-muted">{t("The amount leaves the drawer count as a cash withdrawal in her name. Print the sheet after paying so she can sign it.")}</p>
                </ActionForm>}
          </div>
          <div className="mt-10 grid grid-cols-2 gap-8 text-sm text-muted"><div className="border-t border-line pt-1">{t("Salon signature")}</div><div className="border-t border-line pt-1">{t("Received by")} {sheet.name}</div></div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="h1 mr-auto">{t("Dashboard")}</h1>
        <a href={`/api/export?${qs}`} className="btn btn-sm">⬇ Excel</a>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {PRESETS.map(([k, label]) => <Link key={k} href={`/rapports?p=${k}`} className={`btn btn-sm ${preset === k ? "btn-primary" : ""}`}>{t(label)}</Link>)}
        <form className="flex flex-wrap items-center gap-1.5">
          <input type="date" name="from" defaultValue={from} max={today} aria-label={t("From")} className="field !min-h-9 !w-auto !py-1 text-sm" />
          <span className="text-muted">→</span>
          <input type="date" name="to" defaultValue={to} max={today} aria-label={t("To")} className="field !min-h-9 !w-auto !py-1 text-sm" />
          <button className={`btn btn-sm ${custom ? "btn-primary" : ""}`}>{t("Show")}</button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label={t("Revenue")} value={`${mad(r.revenue)} MAD`} hint={t("services and products, after discounts")} strong />
        <Tile label={t("Money collected")} value={`${mad(r.collected)} MAD`} hint={t(r.tips > 0 ? "paid by clients, tips included" : "paid by clients") + " · " + Object.entries(r.byMethod).map(([k, v]) => `${t(METHOD[k] ?? k)} ${mad(v)}`).join(" · ")} />
        <Tile label={t(r.tips > 0 ? "Commissions and tips" : "Commissions")} value={`${mad(r.commissionsDue + r.tips)} MAD`} hint={`${t("Already paid")} ${mad(r.commissionsPaid)} · ${t("Still to pay")} ${mad(Math.max(0, r.commissionsDue + r.tips - r.commissionsPaid))}`} />
        <Tile label={t("Left for the salon")} value={`${mad(r.revenue - r.commissionsDue)} MAD`} hint={t("revenue minus the masters' commissions")} />
        {r.tips > 0 && <Tile label={t("Tips")} value={`${mad(r.tips)} MAD`} hint={t("left by clients for the team, not part of the revenue")} />}
        {r.special.count > 0 && <Tile label={t("Offered / team rate")} value={String(r.special.count)} hint={`${t("paid")} ${mad(r.special.paid)} · ${t("cost for the salon")} ${mad(Math.max(0, r.special.cost))} MAD`} />}
        <Tile label={t("Tickets")} value={String(r.count)} hint={`${t("average")} ${mad(r.average)} MAD`} />
        <Tile label={t("Discounts")} value={mad(r.discounts)} hint={r.voided ? `${r.voided} ${t("cancelled tickets")}` : ""} />
        <Tile label={t("Appointments")} value={String(r.appointments.total)} hint={`${r.appointments.online} ${t("online")} · ${r.appointments.noShow} ${t("No-show")}`} />
        <Tile label={t("New clients")} value={String(r.newClients)} />
        <Tile label={t("Packages & vouchers sold")} value={mad(r.prepaidSold)} />
        <Tile label={t("Still owed to clients")} value={mad(r.owedVouchers + r.owedSessions)} hint={t("unused vouchers and package sessions, all time")} />
      </div>

      {r.days.length > 1 && (
        <section className="card mt-4 p-4">
          <h2 className="eyebrow mb-3">{t("Revenue per day")}</h2>
          <div className="overflow-x-auto">
            <div className="flex h-44 items-end gap-1" style={{ minWidth: r.days.length * 22 }}>
              {r.days.map((d) => (
                <Link key={d.day} href={`/journee?d=${d.day}`} title={`${fmt(d.day)} · ${mad(d.revenue)} MAD · ${d.tickets} tickets`} className="group flex h-full min-w-4 flex-1 flex-col justify-end">
                  <span className="num mb-0.5 text-center text-[10px] text-muted opacity-0 group-hover:opacity-100">{d.revenue ? mad(d.revenue) : ""}</span>
                  <span className="rounded-t bg-brand/80 group-hover:bg-brand" style={{ height: `${Math.max(d.revenue ? 2 : 0, (d.revenue / peak) * 88)}%` }} />
                  <span className="num mt-1 border-t border-line pt-0.5 text-center text-[10px] text-muted">{d.day.slice(8)}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card overflow-x-auto">
          <h2 className="eyebrow px-3 pt-3">{t("By master")}</h2>
          <table className="tbl mt-1">
            <thead><tr><th>{t("Master")}</th><th className="!text-right">{t("Services")}</th><th className="!text-right">{t("Revenue")}</th><th className="!text-right">{t("Commission")}</th><th className="!text-right">{t("Tips")}</th><th /></tr></thead>
            <tbody>
              {r.masters.map((m) => (
                <tr key={m.id}><td><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.name}</td>
                  <td className="num text-right">{m.count}</td><td className="num text-right font-semibold">{mad(m.revenue)}</td>
                  <td className="num text-right">{m.commissionPct ? `${mad(m.commission)} (${m.commissionPct}%)` : "—"}</td><td className="num text-right">{m.tips ? mad(m.tips) : "—"}</td>
                  <td className="text-right"><Link href={`/rapports?${qs}&m=${m.id}`} className="btn btn-sm">{t("Pay sheet")}</Link></td></tr>
              ))}
            </tbody>
          </table>
        </section>
        <Top title={t("Top services")} rows={r.services} empty={t("No ticket yet.")} />
        <Top title={t("Top products")} rows={r.products} empty={t("No ticket yet.")} />
        <section className="card overflow-x-auto">
          <h2 className="eyebrow px-3 pt-3">{t("Gift vouchers still open")}</h2>
          <table className="tbl mt-1">
            <thead><tr><th>{t("Code")}</th><th>{t("Client")}</th><th className="!text-right">{t("Left")}</th><th>{t("Valid until")}</th></tr></thead>
            <tbody>
              {r.openVouchers.map((v) => <tr key={v.id}><td className="num font-semibold">{v.code}</td><td>{v.note ?? "—"}</td><td className="num text-right">{mad(v.balanceCents)} / {mad(v.initialCents)}</td><td className="num">{v.expiresOn?.split("-").reverse().join("/")}</td></tr>)}
              {!r.openVouchers.length && <tr><td colSpan={4} className="!py-4 text-muted">—</td></tr>}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}

function Tile({ label, value, hint, strong }: { label: string; value: string; hint?: string; strong?: boolean }) {
  return <div className={`card p-3 ${strong ? "border-brand bg-brand-soft" : ""}`}><div className="eyebrow">{label}</div><div className="num mt-1 text-xl font-bold">{value}</div>{hint && <div className="num mt-0.5 text-[12px] text-muted">{hint}</div>}</div>;
}
function Top({ title, rows, empty }: { title: string; rows: { name: string; qty: number; revenue: number }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((x) => x.revenue));
  return (
    <section className="card p-4">
      <h2 className="eyebrow mb-2">{title}</h2>
      <ul className="space-y-2">
        {rows.slice(0, 8).map((x) => (
          <li key={x.name} className="text-sm">
            <div className="flex justify-between gap-2"><span className="truncate">{x.name}</span><span className="num shrink-0"><span className="text-muted">{x.qty} ×</span> {mad(x.revenue)}</span></div>
            <div className="mt-1 h-1.5 rounded bg-sunk"><div className="h-full rounded bg-brand/70" style={{ width: `${(x.revenue / max) * 100}%` }} /></div>
          </li>
        ))}
        {!rows.length && <li className="text-sm text-muted">{empty}</li>}
      </ul>
    </section>
  );
}
