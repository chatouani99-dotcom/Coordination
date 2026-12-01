"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { MONEY_METHODS } from "@/db/schema";
type PayMethod = (typeof MONEY_METHODS)[number];
import { mad, parseMad } from "@/lib/format";
import { ACCEPTED_METHODS, CASHIER_DISCOUNT_PCT } from "@/lib/policy";
import { createTicket } from "../../actions";
import { Dialog, leaveIfSignedOut } from "@/components/form";
import { useT } from "@/components/i18n";

type Svc = { id: string; category: string; name: string; priceCents: number; variablePrice: boolean };
type Prod = { id: string; category: string; name: string; priceCents: number; qty: number };
type Person = { id: string; name: string; color?: string };
type Line = { key: number; kind: "service" | "product"; refId: string; name: string; qty: number; unitCents: number; listCents: number; variable: boolean; masterId: string | null };
const METHODS = ([{ id: "cash", label: "Cash" }, { id: "card", label: "Card" }, { id: "transfer", label: "Transfer" }] as { id: PayMethod; label: string }[]).filter((m) => ACCEPTED_METHODS.includes(m.id));
let seq = 1;

export function TicketBuilder({ admin, services, products, masters, admins, appt }: {
  admin: boolean; services: Svc[]; products: Prod[]; masters: Person[]; admins: Person[];
  appt: { id: string; clientName: string; clientPhone: string; masterId: string; serviceIds: string[] } | null;
}) {
  const t = useT();
  const router = useRouter();
  const svcLine = (s: Svc, masterId: string | null): Line => ({ key: seq++, kind: "service", refId: s.id, name: s.name, qty: 1, unitCents: s.priceCents, listCents: s.priceCents, variable: s.variablePrice, masterId });
  const [master, setMaster] = useState<string | null>(appt?.masterId ?? (masters.length === 1 ? masters[0].id : null));
  const [lines, setLines] = useState<Line[]>(() => (appt?.serviceIds ?? []).map((id) => services.find((s) => s.id === id)).filter((s): s is Svc => !!s).map((s) => svcLine(s, appt!.masterId)));
  const [clientName, setClientName] = useState(appt?.clientName ?? "");
  const [clientPhone, setClientPhone] = useState(appt?.clientPhone ?? "");
  const [tab, setTab] = useState<"service" | "product">("service");
  const [discount, setDiscount] = useState("");
  const [method, setMethod] = useState<PayMethod>(METHODS[0].id);
  const [split, setSplit] = useState<Record<PayMethod, string> | null>(null);
  const [given, setGiven] = useState("");
  const [error, setError] = useState("");
  const [needPin, setNeedPin] = useState(false);
  const [approver, setApprover] = useState({ staffId: admins[0]?.id ?? "", pin: "" });
  const [pending, start] = useTransition();

  const subtotal = lines.reduce((n, l) => n + l.qty * l.unitCents, 0);
  const disc = Math.min(parseMad(discount || "0") ?? 0, subtotal);
  const total = subtotal - disc;
  const pay: Record<PayMethod, number> = split
    ? { cash: parseMad(split.cash || "0") ?? 0, card: parseMad(split.card || "0") ?? 0, transfer: parseMad(split.transfer || "0") ?? 0 }
    : { cash: 0, card: 0, transfer: 0, [method]: total };
  const paidSum = pay.cash + pay.card + pay.transfer;
  const change = (parseMad(given || "0") ?? 0) - pay.cash;
  const noMaster = lines.some((l) => l.kind === "service" && !l.masterId);
  const ready = lines.length > 0 && !noMaster && paidSum === total;

  const patch = (key: number, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const addService = (s: Svc) => setLines((ls) => {
    const same = ls.find((l) => l.kind === "service" && l.refId === s.id && l.masterId === master && l.unitCents === s.priceCents);
    return same ? ls.map((l) => (l === same ? { ...l, qty: l.qty + 1 } : l)) : [...ls, svcLine(s, master)];
  });
  const addProduct = (p: Prod) => setLines((ls) => {
    const same = ls.find((l) => l.kind === "product" && l.refId === p.id);
    if (same) return same.qty < p.qty ? ls.map((l) => (l === same ? { ...l, qty: l.qty + 1 } : l)) : ls;
    return [...ls, { key: seq++, kind: "product", refId: p.id, name: p.name, qty: 1, unitCents: p.priceCents, listCents: p.priceCents, variable: false, masterId: null }];
  });

  const submit = (withApprover: boolean) => start(async () => {
    const r = await createTicket({
      lines: lines.map(({ kind, refId, qty, unitCents, masterId }) => ({ kind, refId, qty, unitCents, masterId })),
      discountCents: disc, clientName, clientPhone, appointmentId: appt?.id ?? null, pay, approver: withApprover ? approver : null,
    });
    leaveIfSignedOut(r);
    if (r.error === "ADMIN_PIN") { setNeedPin(true); setError(""); return; }
    if (r.error) { setError(r.error); setApprover((a) => ({ ...a, pin: "" })); return; }
    router.push(`/recu/${r.id}?print=1`);
  });

  const catalog = tab === "service" ? services : products;
  const cats = [...new Set(catalog.map((x) => x.category))];
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
      <section className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="eyebrow">{t("Master")}</span>
          {masters.map((m) => (
            <button key={m.id} aria-pressed={master === m.id} onClick={() => setMaster(m.id)}
              className={`btn btn-sm ${master === m.id ? "!border-brand !bg-brand-soft !text-brand" : ""}`}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.name}
            </button>
          ))}
          <div className="ml-auto flex rounded-lg border border-line bg-surface p-0.5">
            {(["service", "product"] as const).map((k) => <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={`min-h-9 cursor-pointer rounded-md px-3 text-sm font-semibold ${tab === k ? "bg-brand text-white" : "text-muted"}`}>{t(k === "service" ? "Services" : "Products")}</button>)}
          </div>
        </div>
        {tab === "service" && !master && <p className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">{t("Choose the master first.")}</p>}
        {catalog.length === 0 && <p className="card p-5 text-muted">{t("Nothing here yet.")}</p>}
        <div className="space-y-4">
          {cats.map((c) => (
            <div key={c}>
              <div className="eyebrow mb-1.5">{c}</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                {tab === "service"
                  ? services.filter((s) => s.category === c).map((s) => (
                    <button key={s.id} onClick={() => addService(s)} className="card flex min-h-[72px] cursor-pointer flex-col justify-between p-2.5 text-left transition hover:border-brand active:bg-brand-soft">
                      <span className="text-[13.5px] leading-tight font-semibold">{s.name}</span>
                      <span className="num text-sm text-brand">{s.variablePrice ? `${t("from")} ` : ""}{mad(s.priceCents)}</span>
                    </button>))
                  : products.filter((p) => p.category === c).map((p) => (
                    <button key={p.id} onClick={() => addProduct(p)} disabled={p.qty <= 0} className="card flex min-h-[72px] cursor-pointer flex-col justify-between p-2.5 text-left transition hover:border-brand active:bg-brand-soft disabled:cursor-default disabled:opacity-50">
                      <span className="text-[13.5px] leading-tight font-semibold">{p.name}</span>
                      <span className="flex justify-between text-sm"><span className="num text-brand">{mad(p.priceCents)}</span><span className="num text-muted">{t("Stock")}: {p.qty}</span></span>
                    </button>))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <aside className="card h-fit p-4 lg:sticky lg:top-16">
        <div className="grid grid-cols-2 gap-2">
          <input className="field" aria-label={t("Client")} placeholder={t("Client")} value={clientName} onChange={(e) => setClientName(e.target.value)} />
          <input className="field" aria-label={t("Phone")} placeholder={t("Phone")} type="tel" inputMode="tel" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} />
        </div>
        {lines.length === 0 ? <p className="py-8 text-center text-sm text-muted">{t("Tap a service or a product to start the ticket.")}</p> : (
          <ul className="mt-3 divide-y divide-line">
            {lines.map((l) => (
              <li key={l.key} className="py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm leading-tight font-semibold">{l.name}</span>
                  <span className="num shrink-0 text-sm font-semibold">{mad(l.qty * l.unitCents)}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <button className="btn btn-sm !min-h-8 !px-2.5" aria-label="-" onClick={() => (l.qty > 1 ? patch(l.key, { qty: l.qty - 1 }) : setLines((ls) => ls.filter((x) => x.key !== l.key)))}>{l.qty > 1 ? "−" : "✕"}</button>
                  <span className="num w-6 text-center text-sm font-semibold">{l.qty}</span>
                  <button className="btn btn-sm !min-h-8 !px-2.5" aria-label="+" onClick={() => patch(l.key, { qty: l.qty + 1 })}>+</button>
                  {(l.variable || admin) && (
                    <input aria-label={t("Unit price")} inputMode="decimal" className="num h-8 w-20 rounded-lg border border-line px-2 text-sm" defaultValue={mad(l.unitCents)}
                      onBlur={(e) => { const v = parseMad(e.target.value); if (v !== null && (admin || v >= l.listCents)) patch(l.key, { unitCents: v }); else e.target.value = mad(l.unitCents); }} />
                  )}
                  {l.kind === "service" && (
                    <select aria-label={t("Master")} value={l.masterId ?? ""} onChange={(e) => patch(l.key, { masterId: e.target.value || null })}
                      className={`ml-auto h-8 rounded-lg border px-1.5 text-[13px] ${l.masterId ? "border-line" : "border-crit text-crit"}`}>
                      <option value="">{t("Master")}…</option>
                      {masters.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 space-y-2 border-t border-line pt-3">
          <div className="flex items-center justify-between text-sm"><span className="text-muted">{t("Subtotal")}</span><span className="num">{mad(subtotal)}</span></div>
          <div className="flex items-center justify-between gap-2 text-sm">
            <label htmlFor="t-disc" className="text-muted">{t("Discount")}</label>
            <span className="flex items-center gap-1.5">
              {[5, 10, 20].map((p) => <button key={p} className="btn btn-sm !min-h-8 !px-2" onClick={() => setDiscount(mad(Math.round((subtotal * p) / 10000) * 100))}>{p}%</button>)}
              <input id="t-disc" inputMode="decimal" className="num h-8 w-20 rounded-lg border border-line px-2 text-right" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </span>
          </div>
          {!admin && disc * 100 > subtotal * CASHIER_DISCOUNT_PCT && <p className="text-[13px] text-warn">{t("Above {pct}%: an admin PIN will be asked.", { pct: CASHIER_DISCOUNT_PCT })}</p>}
          <div className="flex items-baseline justify-between border-t border-line pt-2"><span className="text-base font-bold">{t("Total")}</span><span className="num text-2xl font-bold">{mad(total)} <span className="text-sm font-semibold text-muted">MAD</span></span></div>
        </div>

        {METHODS.length > 1 ? (<>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {METHODS.map((m) => <button key={m.id} aria-pressed={!split && method === m.id} onClick={() => { setSplit(null); setMethod(m.id); }} className={`btn ${!split && method === m.id ? "btn-primary" : ""}`}>{t(m.label)}</button>)}
        </div>
        {split ? (
          <div className="mt-2 grid grid-cols-3 gap-2">
            {METHODS.map((m) => <input key={m.id} aria-label={t(m.label)} placeholder={t(m.label)} inputMode="decimal" className="field num" value={split[m.id]} onChange={(e) => setSplit({ ...split, [m.id]: e.target.value })} />)}
            <p className={`col-span-3 text-[13px] ${paidSum === total ? "text-ok" : "text-crit"}`}>{paidSum === total ? "✓" : t("Remaining: {n} MAD", { n: mad(total - paidSum) })}</p>
          </div>
        ) : <button className="mt-2 cursor-pointer text-[13px] font-semibold text-brand underline" onClick={() => setSplit({ cash: "", card: "", transfer: "" })}>{t("Split between several payment methods")}</button>}
        </>) : <p className="mt-3 text-sm font-semibold text-muted">{t("Payment in cash")}</p>}
        {pay.cash > 0 && (
          <div className="mt-2 flex items-center justify-between gap-2 text-sm">
            <label htmlFor="t-given" className="text-muted">{t("Cash received")}</label>
            <span className="flex items-center gap-2"><input id="t-given" inputMode="decimal" className="num h-9 w-24 rounded-lg border border-line px-2 text-right" value={given} onChange={(e) => setGiven(e.target.value)} />
              {given && change >= 0 && <span className="num font-bold text-ok">{t("Change")}: {mad(change)}</span>}</span>
          </div>
        )}
        {error && <p role="alert" className="mt-3 rounded-lg bg-crit-soft px-3 py-2 text-sm font-semibold text-crit">{t(error)}</p>}
        {noMaster && <p className="mt-3 text-[13px] font-semibold text-crit">{t("Choose the master for each service.")}</p>}
        <button className="btn btn-primary mt-3 h-14 w-full text-base" disabled={!ready || pending} onClick={() => submit(false)}>{pending ? "…" : `${t("Pay and print")} · ${mad(total)} MAD`}</button>
      </aside>

      {needPin && (
        <Dialog title={t("Admin approval")} onClose={() => setNeedPin(false)}>
          <p className="text-sm text-muted">{t("This discount is above the caisse limit. An admin enters their PIN.")}</p>
          <select aria-label={t("Admin")} className="field mt-3" value={approver.staffId} onChange={(e) => setApprover({ ...approver, staffId: e.target.value })}>{admins.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <input aria-label="PIN" placeholder="PIN" type="password" inputMode="numeric" autoComplete="off" autoFocus className="field num mt-2" value={approver.pin} onChange={(e) => setApprover({ ...approver, pin: e.target.value.replace(/\D/g, "") })} />
          {error && <p role="alert" className="mt-3 rounded-lg bg-crit-soft px-3 py-2 text-sm font-semibold text-crit">{t(error)}</p>}
          <button className="btn btn-primary mt-4 w-full" disabled={pending || approver.pin.length < 4} onClick={() => submit(true)}>{t("Approve and pay")}</button>
        </Dialog>
      )}
    </div>
  );
}
