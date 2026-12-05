import Link from "next/link";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { cashMovements, cashSessions, payments, staff, ticketLines, tickets, tips } from "@/db/schema";
import { requireStaff } from "@/lib/auth";
import { expectedCash, openSession } from "@/lib/cash";
import { addDays, dayLabel, isDay, mad, salonDay, timeLabel } from "@/lib/format";
import { INTL, tr } from "@/lib/i18n";
import { isAdmin, isDesk } from "@/lib/policy";
import { Fragment } from "react";
import { commissionBase, CURRENCY_SIGN, isRevenue, masterCommission, netByLine } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { ActionForm } from "@/components/form";
import { addCashMovement, closeCash, openCash, payCommission } from "../../actions";
import { commissionPaid } from "@/lib/reports";
import { drawerBytes, paySheetBytes } from "@/lib/escpos";
import { OpenDrawer, RollPrint } from "./drawer";

const METHODS = [{ id: "cash", label: "Cash" }, { id: "card", label: "Card" }, { id: "transfer", label: "Transfer" }, { id: "voucher", label: "Gift voucher" }, { id: "package", label: "Package" }, { id: "points", label: "Points" }] as const;

export default async function Journee({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const me = await requireStaff();
  const t = tr(me.locale);
  const today = salonDay();
  const q = (await searchParams).d;
  const day = isDay(q) ? q : today;
  const desk = isDesk(me.role), admin = isAdmin(me.role);

  const team = await db.select({ id: staff.id, name: staff.name, role: staff.role, color: staff.color, commissionPct: staff.commissionPct }).from(staff);
  const name = (id: string | null) => team.find((s) => s.id === id)?.name ?? "";
  const dayTickets = await db.select().from(tickets).where(eq(tickets.day, day)).orderBy(desc(tickets.id));
  const paid = dayTickets.filter((x) => x.status === "paid");
  const ids = paid.map((x) => x.id);
  const lines = ids.length ? await db.select().from(ticketLines).where(inArray(ticketLines.ticketId, ids)) : [];
  const pays = ids.length ? await db.select().from(payments).where(inArray(payments.ticketId, ids)) : [];

  const tipRows = ids.length ? await db.select().from(tips).where(inArray(tips.ticketId, ids)) : [];
  const tipsOf = (staffId: string) => tipRows.filter((x) => x.staffId === staffId).reduce((n, x) => n + x.amountCents, 0);
  const tipTotal = tipRows.reduce((n, x) => n + x.amountCents, 0);

  // A ticket discount is shared between its lines in proportion, so each master's figure is what was really paid for her work.
  const nets = netByLine(paid, lines);
  const net = (l: (typeof lines)[number]) => nets.get(l.id) ?? 0;
  // On an offered or team-rate ticket the master is paid on the normal price.
  const bases = commissionBase(paid, lines, nets);
  const base = (l: (typeof lines)[number]) => bases.get(l.id) ?? 0;
  const special = paid.filter((x) => x.kind !== "normal");
  const perMaster = team.filter((s) => s.role === "master" || tipsOf(s.id) > 0).map((m) => {
    const mine = lines.filter((l) => l.masterId === m.id);
    const revenue = mine.reduce((n, l) => n + net(l), 0), b = mine.reduce((n, l) => n + base(l), 0);
    return { ...m, count: mine.reduce((n, l) => n + l.qty, 0), revenue, base: b, commission: masterCommission(mine, bases, m.commissionPct), tips: tipsOf(m.id), lines: mine };
  }).sort((a, b) => Number(b.role === "master") - Number(a.role === "master"));
  const nav = (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <h1 className="h1 mr-auto capitalize">{dayLabel(day, INTL[me.locale])}</h1>
      <Link href={`/journee?d=${addDays(day, -1)}`} className="btn btn-sm" aria-label={t("Previous day")}>←</Link>
      <Link href="/journee" className={`btn btn-sm ${day === today ? "btn-primary" : ""}`}>{t("Today")}</Link>
      {day < today && <Link href={`/journee?d=${addDays(day, 1)}`} className="btn btn-sm" aria-label={t("Next day")}>→</Link>}
    </div>
  );

  if (!desk) {
    const mine = perMaster.find((m) => m.id === me.id) ?? null;
    return (
      <>
        {nav}
        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <Tile label={t("My services")} value={String(mine?.count ?? 0)} />
          <Tile label={t("My revenue")} value={`${mad(mine?.revenue ?? 0)} MAD`} />
          {!!mine?.commissionPct && <Tile label={`${t("My commission")} (${mine.commissionPct}%)`} value={`${mad(mine.commission)} MAD`} />}
          {!!mine?.tips && <Tile label={t("My tips")} value={`${mad(mine.tips)} MAD`} />}
        </div>
        <ul className="card mt-4 divide-y divide-line sm:max-w-md">
          {(mine?.lines ?? []).map((l) => <li key={l.id} className="flex justify-between gap-3 px-3 py-2 text-sm"><span>{l.qty > 1 ? `${l.qty} × ` : ""}{l.name}</span><span className="num">{mad(base(l))}</span></li>)}
          {!mine?.lines.length && <li className="px-3 py-4 text-sm text-muted">{t("No paid service yet today.")}</li>}
        </ul>
      </>
    );
  }

  // Revenue is the work done and goods sold today; vouchers and packages sold are money received in advance.
  const revenue = lines.filter(isRevenue).reduce((n, l) => n + net(l), 0);
  const prepaid = lines.filter((l) => !isRevenue(l)).reduce((n, l) => n + net(l), 0);
  const methods = (await getSettings()).payments.methods;
  // Money received by each method, tips included: a 500 ticket with a 50 tip paid by one transfer counts 550 under transfer.
  const by = (m: string) => pays.filter((p) => p.method === m).reduce((n, p) => n + p.amountCents, 0) + tipRows.filter((x) => x.method === m).reduce((n, x) => n + x.amountCents, 0);
  const productSales = lines.filter((l) => l.kind === "product").reduce((n, l) => n + net(l), 0);
  const sessions = await db.select().from(cashSessions).where(eq(cashSessions.day, day)).orderBy(asc(cashSessions.openedAt));
  // One drawer at a time. A drawer left open overnight shows up today so it can be counted and closed.
  const anyOpen = await openSession();
  const current = anyOpen && (day === today || anyOpen.day === day) ? anyOpen : null;
  const live = current ? await expectedCash(current) : null;
  // What each master is still owed for this day, and her pay sheet for the receipt roll.
  const dm = day.slice(5).split("-").reverse().join("/"), dmy = day.split("-").reverse().join("/");
  const owed = new Map(await Promise.all(perMaster.map(async (m) => {
    const done = await commissionPaid(m.id, day, day);
    const left = Math.max(0, m.commission + m.tips - done.paid);
    const sheet = Buffer.from(paySheetBytes({
      salon: "VELOURS DE MOSCOU", name: m.name, period: `${dmy} - ${dmy}`, lines: m.lines.map((l) => ({ day: dm, name: l.name + (base(l) !== net(l) ? " (offert/equipe)" : ""), qty: l.qty, amount: mad(base(l)) })),
      count: m.count, revenue: mad(m.base), pct: m.commissionPct, commission: mad(m.commission), tips: m.tips ? mad(m.tips) : undefined, total: mad(m.commission + m.tips), paid: done.paid ? mad(done.paid) : undefined, remaining: mad(left),
    })).toString("base64");
    return [m.id, { paid: done.paid, left, blocked: done.straddling.length > 0, sheet }] as const;
  })));
  const moves = current ? await db.select().from(cashMovements).where(eq(cashMovements.sessionId, current.id)).orderBy(asc(cashMovements.createdAt)) : [];

  return (
    <>
      {nav}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile label={t("Revenue")} value={`${mad(revenue)} MAD`} strong />
        <Tile label={t("Tickets")} value={String(paid.length)} />
        {METHODS.filter((m) => (methods as string[]).includes(m.id) || by(m.id) > 0).map((m) => <Tile key={m.id} label={t(m.label)} value={mad(by(m.id))} />)}
        {prepaid > 0 && <Tile label={t("Packages & vouchers sold")} value={mad(prepaid)} />}
        {tipTotal > 0 && <Tile label={t("Tips")} value={mad(tipTotal)} />}
        <Tile label={t("Discounts")} value={mad(paid.filter((x) => x.kind === "normal").reduce((n, x) => n + x.discountCents, 0))} />
        {special.length > 0 && <Tile label={t("Offered / team rate")} value={String(special.length)} />}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card overflow-x-auto">
          <h2 className="eyebrow px-3 pt-3">{t("By master")}</h2>
          <table className="tbl mt-1">
            <thead><tr><th>{t("Master")}</th><th className="!text-right">{t("Services")}</th><th className="!text-right">{t("Revenue")}</th><th className="!text-right">{t("Commission")}</th><th className="!text-right">{t("Tips")}</th></tr></thead>
            <tbody>
              {perMaster.map((m) => (
                <tr key={m.id}><td><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.name}</td>
                  <td className="num text-right">{m.count}</td><td className="num text-right font-semibold">{mad(m.revenue)}</td>
                  <td className="num text-right">{m.commissionPct ? `${mad(m.commission)} (${m.commissionPct}%)` : "—"}</td><td className="num text-right">{m.tips ? mad(m.tips) : "—"}{m.tips > 0 && <div className="text-[12px] text-muted">{METHODS.slice(0, 3).filter((k) => tipRows.some((x) => x.staffId === m.id && x.method === k.id)).map((k) => `${t(k.label)} ${mad(tipRows.filter((x) => x.staffId === m.id && x.method === k.id).reduce((n, x) => n + x.amountCents, 0))}`).join(" · ")}</div>}</td></tr>
              )).flatMap((row, i) => {
                // Under each master with a commission: what was handed over, and the button that takes the rest out of the drawer.
                const m = perMaster[i], o = owed.get(m.id)!;
                if (!m.commission && !m.tips && !o.paid) return [row];
                return [row, (
                  <tr key={`${m.id}-pay`}><td colSpan={5} className="!pt-0">
                    <div className="flex flex-wrap items-center justify-end gap-2 text-[13px]">
                      {o.paid > 0 && <span className="num font-semibold text-ok">✓ {t("Already paid")} {mad(o.paid)}</span>}
                      {o.blocked ? <span className="text-muted">{t("Paid on a pay sheet covering several days.")}</span>
                        : o.left > 0 && (anyOpen ? (
                          <ActionForm action={payCommission} className="flex flex-wrap items-center justify-end gap-2">
                            <input type="hidden" name="staffId" value={m.id} /><input type="hidden" name="from" value={day} /><input type="hidden" name="to" value={day} />
                            <input name="amount" inputMode="decimal" aria-label={t("Pay from the drawer (MAD)")} defaultValue={mad(o.left).replace(/\s/g, "")} key={o.left} className="field num !min-h-9 !w-24 !py-1" />
                            <button className="btn btn-sm btn-primary">{t("Pay the commission")}</button>
                          </ActionForm>
                        ) : <span className="text-muted">{t("Still to pay")} {mad(o.left)} — {t("Open the drawer to pay the commission from it.")}</span>)}
                      <RollPrint bytes={o.sheet} label={`${t("Pay sheet")} ${m.name}`} />
                    </div>
                  </td></tr>
                )];
              })}
              <tr><td>{t("Products")}</td><td /><td className="num text-right font-semibold">{mad(productSales)}</td><td /><td /></tr>
            </tbody>
          </table>
        </section>

        <section className="card p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="eyebrow">{t("Cash drawer")}</h2>
            <OpenDrawer bytes={Buffer.from(drawerBytes()).toString("base64")} label={t("Open the cash drawer")} />
          </div>
          {current && live ? (
            <>
              <dl className="num grid grid-cols-2 gap-y-1 text-sm">
                <dt className="text-muted">{t("Opened by")}</dt><dd className="text-right">{name(current.openedBy)} · {current.day !== day ? `${current.day} ` : ""}{timeLabel(current.openedAt)}</dd>
                <dt className="text-muted">{t("Starting float")}</dt><dd className="text-right">{mad(current.floatCents)}</dd>
                <dt className="text-muted">{t("Cash sales")}</dt><dd className="text-right">{mad(live.cashSales)}</dd>
                {live.cashTips > 0 && <><dt className="text-muted">{t("Tips left in cash")}</dt><dd className="text-right">{mad(live.cashTips)}</dd></>}
                <dt className="text-muted">{t("Money in / out")}</dt><dd className="text-right">{mad(live.movements)}</dd>
                <dt className="font-bold">{t("Should be in the drawer")}</dt><dd className="text-right text-base font-bold">{mad(live.expected)} MAD</dd>
                {Object.entries(live.foreign).map(([c, n]) => <Fragment key={c}><dt className="font-bold">{t("and in {currency}", { currency: c })}</dt><dd className="text-right text-base font-bold">{mad(n)} {CURRENCY_SIGN[c]}</dd></Fragment>)}
              </dl>
              {moves.length > 0 && <ul className="mt-2 divide-y divide-line border-t border-line text-[13px]">{moves.map((m) => <li key={m.id} className="flex justify-between gap-2 py-1"><span>{m.reason} · {name(m.staffId)}</span><span className="num">{mad(m.amountCents)}</span></li>)}</ul>}
              <ActionForm action={addCashMovement} resetOnOk className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                <select name="direction" aria-label={t("Direction")} className="field !w-auto"><option value="out">{t("Taken out")}</option><option value="in">{t("Added")}</option></select>
                <input name="amount" required inputMode="decimal" aria-label={t("Amount")} placeholder={t("Amount")} className="field num !w-24" />
                <input name="reason" required minLength={2} aria-label={t("Reason")} placeholder={t("Reason")} className="field min-w-32 flex-1" />
                <button className="btn">{t("Record")}</button>
              </ActionForm>
              <ActionForm action={closeCash} className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                <input name="counted" required inputMode="decimal" aria-label={t("Cash counted")} placeholder={`${t("Cash counted")} (MAD)`} className="field num !w-40" />
                {Object.keys(live.foreign).map((c) => <input key={c} name={`counted_${c}`} required inputMode="decimal" aria-label={`${t("Cash counted")} ${c}`} placeholder={`${t("Counted")} ${CURRENCY_SIGN[c]}`} className="field num !w-32" />)}
                <input name="note" aria-label={t("Note")} placeholder={t("Note")} className="field min-w-32 flex-1" />
                <button className="btn btn-primary">{t("Close the drawer")}</button>
              </ActionForm>
            </>
          ) : day === today ? (
            <ActionForm action={openCash} className="flex flex-wrap items-end gap-2">
              <div><label className="label" htmlFor="float">{t("Starting float")} (MAD)</label><input id="float" name="float" required inputMode="decimal" className="field num !w-36" defaultValue="0" /></div>
              <button className="btn btn-primary">{t("Open the drawer")}</button>
            </ActionForm>
          ) : !sessions.length && <p className="text-sm text-muted">{t("The drawer was not opened that day.")}</p>}
          {sessions.filter((s) => s.closedAt).map((s) => {
            const diff = (s.countedCents ?? 0) - (s.expectedCents ?? 0);
            return (
              <div key={s.id} className="num mt-3 rounded-lg bg-sunk px-3 py-2 text-sm">
                <div>{t("Opened by")} {name(s.openedBy)} · {timeLabel(s.openedAt)} — {t("Starting float")} <strong>{mad(s.floatCents)} MAD</strong></div>
                {t("Closed by")} {name(s.closedBy)} · {timeLabel(s.closedAt!)} — {t("expected")} {mad(s.expectedCents ?? 0)}, {t("counted")} {mad(s.countedCents ?? 0)}{" "}
                <span className={`pill ${diff === 0 ? "bg-ok-soft text-ok" : "bg-crit-soft text-crit"}`}>{diff === 0 ? "✓" : `${diff > 0 ? "+" : ""}${mad(diff)}`}</span>
                {Object.entries(s.foreign ?? {}).map(([c, f]) => (
                  <div key={c}>{c} — {t("expected")} {mad(f.expected)}, {t("counted")} {mad(f.counted)}{" "}
                    <span className={`pill ${f.counted === f.expected ? "bg-ok-soft text-ok" : "bg-crit-soft text-crit"}`}>{f.counted === f.expected ? "✓" : `${f.counted > f.expected ? "+" : ""}${mad(f.counted - f.expected)}`}</span></div>
                ))}
                {s.note && <div className="text-muted">{s.note}</div>}
              </div>
            );
          })}
        </section>
      </div>

      <section className="card mt-4 overflow-x-auto">
        <h2 className="eyebrow px-3 pt-3">{t("Tickets")}</h2>
        <table className="tbl mt-1">
          <thead><tr><th>#</th><th>{t("Time")}</th><th>{t("Client")}</th><th>{t("Caisse")}</th><th className="!text-right">{t("Discount")}</th><th className="!text-right">{t("Total")}</th><th /></tr></thead>
          <tbody>
            {dayTickets.map((x) => (
              <tr key={x.id} className={x.status === "void" ? "text-muted line-through" : ""}>
                <td className="num">{x.id}</td><td className="num">{timeLabel(x.createdAt)}</td><td>{x.clientName ?? "—"}{x.kind !== "normal" && <span className="pill ml-1.5 bg-brand-soft text-brand no-underline">{t(x.kind === "staff" ? "Team rate" : "Offered")}</span>}</td><td>{name(x.cashierId)}</td>
                <td className="num text-right">{x.discountCents && x.kind === "normal" ? mad(x.discountCents) : ""}</td><td className="num text-right font-semibold">{mad(x.totalCents + tipRows.filter((y) => y.ticketId === x.id).reduce((n, y) => n + y.amountCents, 0))}</td>
                <td className="text-right no-underline"><Link href={`/recu?id=${x.id}`} className="btn btn-sm">{t("Receipt")}</Link></td>
              </tr>
            ))}
            {!dayTickets.length && <tr><td colSpan={7} className="!py-5 text-muted">{t("No ticket yet.")}</td></tr>}
          </tbody>
        </table>
      </section>
    </>
  );
}

function Tile({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={`card p-3 ${strong ? "col-span-2 border-brand bg-brand-soft lg:col-span-1" : ""}`}><div className="eyebrow">{label}</div><div className="num mt-1 text-xl font-bold">{value}</div></div>;
}
