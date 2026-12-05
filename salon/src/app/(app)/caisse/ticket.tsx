"use client";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CURRENCIES, type Currency, type LineKind, type MONEY_METHODS } from "@/db/schema";
import { mad, parseMad } from "@/lib/format";
import { CURRENCY_SIGN, foreignTender, isDiscountable } from "@/lib/money";
import { checkVoucher, createTicket, findClients, type ClientCard } from "../../actions-caisse";
import { callAction, Dialog, leaveIfSignedOut } from "@/components/form";
import { useT } from "@/components/i18n";

type Money = (typeof MONEY_METHODS)[number];
type Svc = { id: string; category: string; name: string; priceCents: number; variablePrice: boolean };
type Prod = { id: string; category: string; name: string; priceCents: number; qty: number };
type Pkg = { id: string; name: string; sessions: number; priceCents: number; service: string };
type Person = { id: string; name: string; color?: string; commissionPct?: number };
type Kind = "normal" | "gift" | "staff" | "master" | "free";
const KIND_LABEL: Record<Exclude<Kind, "normal">, string> = { gift: "Offered by the salon", staff: "Team rate", master: "Offered by the master", free: "Free: nobody is paid" };
const KIND_HELP: Record<Exclude<Kind, "normal">, string> = {
  gift: "The client pays nothing. The salon pays the master her usual part.",
  staff: "The person pays the master's part. The salon takes nothing.",
  master: "The master gives up her part. The client pays the salon's part.",
  free: "The client pays nothing and the master receives nothing.",
};
type Extra = "discount" | "tip" | "voucher" | "special";
type Rules = { methods: Money[]; currencies: Record<Currency, number>; discountLimitPct: number; loyalty: { enabled: boolean; pointsPer10Mad: number; pointValueCents: number; minRedeem: number } };
type Line = { key: number; kind: LineKind; refId: string; name: string; qty: number; unitCents: number; listCents: number; variable: boolean; masterId: string | null; clientPackageId: string | null; max?: number };
const LABEL: Record<Money, string> = { cash: "Cash", card: "Card", transfer: "Transfer" };
let seq = 1;

export function TicketBuilder({ admin, drawerOpen, rules, services, products, packages, masters, team, admins, appt }: {
  admin: boolean; drawerOpen: boolean; rules: Rules; services: Svc[]; products: Prod[]; packages: Pkg[]; masters: Person[]; team: Person[]; admins: Person[];
  appt: { id: string; clientName: string; clientPhone: string; masterId: string; serviceIds: string[] } | null;
}) {
  const t = useT();
  const router = useRouter();
  const svcLine = (s: Svc, masterId: string | null): Line => ({ key: seq++, kind: "service", refId: s.id, name: s.name, qty: 1, unitCents: s.priceCents, listCents: s.priceCents, variable: s.variablePrice, masterId, clientPackageId: null });
  const [master, setMaster] = useState<string | null>(appt?.masterId ?? (masters.length === 1 ? masters[0].id : null));
  const [lines, setLines] = useState<Line[]>(() => (appt?.serviceIds ?? []).map((id) => services.find((s) => s.id === id)).filter((s): s is Svc => !!s).map((s) => svcLine(s, appt!.masterId)));
  const [clientName, setClientName] = useState(appt?.clientName ?? "");
  const [clientPhone, setClientPhone] = useState(appt?.clientPhone ?? "");
  const [client, setClient] = useState<ClientCard | null>(null);
  const [found, setFound] = useState<ClientCard[]>([]);
  const [tab, setTab] = useState<"service" | "product" | "prepaid">("service");
  const [discount, setDiscount] = useState("");
  const [method, setMethod] = useState<Money>(rules.methods[0]);
  const [split, setSplit] = useState<Record<Money, string> | null>(null);
  const [given, setGiven] = useState("");
  const [kind, setKind] = useState<Kind>("normal");
  const [kindNote, setKindNote] = useState("");
  const [staffPay, setStaffPay] = useState("");
  const [masterPayText, setMasterPayText] = useState("");
  // The ticket shows only what every sale needs; discount, tip, voucher and offered tickets open on demand.
  const [extras, setExtras] = useState<Extra[]>([]);
  const [tip, setTip] = useState("");
  const [tipFor, setTipFor] = useState("");
  const [tipMethod, setTipMethod] = useState<Money>(rules.methods.includes("cash") ? "cash" : rules.methods[0]);
  const [cur, setCur] = useState<"MAD" | Currency>("MAD");
  const accepted = CURRENCIES.filter((c) => rules.currencies[c] > 0);
  const [voucherCode, setVoucherCode] = useState("");
  const [voucher, setVoucher] = useState<{ code: string; balanceCents: number } | null>(null);
  const [usePoints, setUsePoints] = useState(false);
  const [giftAmount, setGiftAmount] = useState("");
  const [error, setError] = useState("");
  const [needPin, setNeedPin] = useState(false);
  const [approver, setApprover] = useState({ staffId: admins[0]?.id ?? "", pin: "" });
  const [pending, start] = useTransition();
  // One key for this ticket, kept for as long as the screen builds it: however many times it is sent, it is charged once.
  const [clientKey] = useState(() => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).slice(0, 40));

  // The client's file (points, packages) follows what is typed; an exact phone match selects her.
  const q = clientPhone.replace(/\D/g, "").length >= 6 ? clientPhone : clientName;
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    let live = true;
    const id = setTimeout(async () => {
      const r = await findClients(q).catch(() => []); if (!live) return;
      setFound(r);
      const digits = clientPhone.replace(/[^\d+]/g, "");
      const same = digits ? r.find((c) => c.phone === digits) : undefined;
      if (same) setClient(same);
    }, 250);
    return () => { live = false; clearTimeout(id); };
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const known = client && client.phone === clientPhone.replace(/[^\d+]/g, "") ? client : null;

  const gross = (ls: Line[]) => ls.reduce((n, l) => n + l.qty * l.unitCents, 0);
  const subtotal = gross(lines);
  const discountable = gross(lines.filter(isDiscountable));
  const packagePart = gross(lines.filter((l) => l.clientPackageId));
  // Offered and team-rate tickets: each kind proposes what the client pays and what the master receives; both can be changed.
  const work = lines.filter((l) => isDiscountable(l) && l.kind === "service");
  const usualPart = work.reduce((n, l) => n + Math.round((l.qty * l.unitCents * (masters.find((m) => m.id === l.masterId)?.commissionPct ?? 0)) / 100), 0);
  const goods = discountable - gross(work);
  const proposed = { normal: [0, 0], gift: [0, usualPart], staff: [usualPart + goods, usualPart], master: [discountable - usualPart, 0], free: [0, 0] }[kind];
  const typed = (v: string, d: number) => Math.min(discountable, Math.max(0, v.trim() ? parseMad(v) ?? d : d));
  const staffPaid = typed(staffPay, proposed[0]), masterPay = Math.min(typed(masterPayText, proposed[1]), gross(work));
  const disc = kind !== "normal" ? discountable - staffPaid : Math.min(parseMad(discount || "0") ?? 0, discountable);
  const noReason = kind !== "normal" && kindNote.trim().length < 2;
  const total = subtotal - disc;
  const dueNow = discountable - disc;
  const pv = rules.loyalty.pointValueCents;
  const pointsUsed = usePoints && known && rules.loyalty.enabled ? Math.min(known.points, Math.floor(dueNow / pv)) : 0;
  const pointsPart = pointsUsed * pv;
  const voucherPart = voucher ? Math.min(voucher.balanceCents, dueNow - pointsPart) : 0;
  const toCollect = total - packagePart - pointsPart - voucherPart;
  const pay: Record<Money, number> = split
    ? { cash: parseMad(split.cash || "0") ?? 0, card: parseMad(split.card || "0") ?? 0, transfer: parseMad(split.transfer || "0") ?? 0 }
    : { cash: 0, card: 0, transfer: 0, [method]: toCollect };
  const paidSum = pay.cash + pay.card + pay.transfer;
  const givenCents = parseMad(given || "0") ?? 0;
  // A tip comes on top of the ticket. Unless someone else is chosen it is for the master who did the work.
  const tipCents = Math.max(0, parseMad(tip || "0") ?? 0);
  const tipTo = tipFor || lines.find((l) => l.kind === "service" && l.masterId)?.masterId || "";
  const cashDue = pay.cash + (tipMethod === "cash" ? tipCents : 0);
  // Foreign notes: worth their value at the salon's rate; change, or what is still missing, is in dirhams.
  const tender = cur !== "MAD" && givenCents > 0 && cashDue > 0 ? foreignTender(givenCents, rules.currencies[cur], cashDue) : null;
  const change = tender ? tender.change : givenCents - cashDue;
  const noMaster = lines.some((l) => l.kind === "service" && !l.masterId);
  const needsPhone = lines.some((l) => l.kind === "package") && clientPhone.replace(/\D/g, "").length < 9;
  // No sale without an open drawer: otherwise the money taken would belong to no cash count.
  const ready = drawerOpen && lines.length > 0 && !noMaster && !needsPhone && paidSum === toCollect && (tipCents === 0 || !!tipTo) && !noReason;
  // How many of each item are on the ticket, shown on the catalogue so a tap is never a guess.
  const picked = (kind: LineKind, refId: string) => lines.filter((l) => l.kind === kind && l.refId === refId && !l.clientPackageId).reduce((n, l) => n + l.qty, 0);
  const takeOne = (kind: LineKind, refId: string) => setLines((ls) => {
    const i = ls.map((l) => l.kind === kind && l.refId === refId && !l.clientPackageId).lastIndexOf(true);
    if (i < 0) return ls;
    return ls[i].qty > 1 ? ls.map((l, n) => (n === i ? { ...l, qty: l.qty - 1 } : l)) : ls.filter((_, n) => n !== i);
  });
  const count = lines.reduce((n, l) => n + l.qty, 0);
  // The floating summary is for when the ticket is out of sight; once the ticket is on screen it steps aside.
  const [ticketInView, setTicketInView] = useState(false);
  useEffect(() => {
    const el = document.getElementById("ticket");
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setTicketInView(e.isIntersecting && e.intersectionRect.height > 120), { threshold: [0, 0.1, 0.25, 0.5] });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Closing an extra also clears it, so nothing hidden changes the ticket.
  const toggleExtra = (k: Extra) => setExtras((x) => {
    const on = !x.includes(k);
    if (k === "discount" && !on) setDiscount("");
    if (k === "tip" && !on) setTip("");
    if (k === "voucher" && !on) { setVoucherCode(""); setVoucher(null); }
    if (k === "special") { setKind(on ? "gift" : "normal"); setStaffPay(""); setMasterPayText(""); if (on) setDiscount(""); }
    return on ? [...x.filter((y) => !(k === "special" && y === "discount")), k] : x.filter((y) => y !== k);
  });
  const patch = (key: number, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const addService = (s: Svc) => setLines((ls) => {
    const same = ls.find((l) => l.kind === "service" && !l.clientPackageId && l.refId === s.id && l.masterId === master && l.unitCents === s.priceCents);
    return same ? ls.map((l) => (l === same ? { ...l, qty: l.qty + 1 } : l)) : [...ls, svcLine(s, master)];
  });
  const addProduct = (p: Prod) => setLines((ls) => {
    const same = ls.find((l) => l.kind === "product" && l.refId === p.id);
    if (same) return same.qty < p.qty ? ls.map((l) => (l === same ? { ...l, qty: l.qty + 1 } : l)) : ls;
    return [...ls, { key: seq++, kind: "product", refId: p.id, name: p.name, qty: 1, unitCents: p.priceCents, listCents: p.priceCents, variable: false, masterId: null, clientPackageId: null, max: p.qty }];
  });
  const fixed = (kind: LineKind, refId: string, name: string, unitCents: number): Line => ({ key: seq++, kind, refId, name, qty: 1, unitCents, listCents: unitCents, variable: false, masterId: null, clientPackageId: null, max: 1 });
  const takeFromPackage = (cp: ClientCard["packages"][number]) => setLines((ls) => {
    if (ls.some((l) => l.clientPackageId === cp.id)) return ls;
    const s = services.find((x) => x.id === cp.serviceId);
    return s ? [...ls, { ...svcLine(s, master), unitCents: cp.unitValueCents, listCents: cp.unitValueCents, variable: false, clientPackageId: cp.id, max: cp.sessionsLeft, name: `${s.name} (${cp.name})` }] : ls;
  });
  const addGift = () => { const v = parseMad(giftAmount); if (v && v >= 5000) { setLines((ls) => [...ls, fixed("voucher", "", t("Gift voucher"), v)]); setGiftAmount(""); } };
  const verifyVoucher = () => start(async () => {
    const r = await checkVoucher(voucherCode).catch(() => ({ error: "Connection problem. Check the internet and try again." } as { error?: string; code?: string; balanceCents?: number }));
    if (r.error || !r.code) { setError(r.error ?? "Unknown gift voucher."); setVoucher(null); } else { setVoucher({ code: r.code, balanceCents: r.balanceCents! }); setError(""); }
  });

  const submit = (withApprover: boolean) => start(async () => {
    const r = await callAction(() => createTicket({
      clientKey,
      lines: lines.map(({ kind, refId, qty, unitCents, masterId, clientPackageId }) => ({ kind, refId, qty, unitCents, masterId, clientPackageId })),
      discountCents: disc, clientName, clientPhone, appointmentId: appt?.id ?? null, pay,
      voucher: voucher && voucherPart > 0 ? { code: voucher.code, amountCents: voucherPart } : null, pointsUsed,
      tender: tender && cur !== "MAD" ? { currency: cur, foreignCents: givenCents } : null, approver: withApprover ? approver : null,
      kind, kindNote: kind === "normal" ? "" : kindNote, masterPayCents: kind === "normal" ? null : masterPay,
      tip: tipCents > 0 ? { staffId: tipTo, amountCents: tipCents, method: tipMethod } : null,
    }), true);
    leaveIfSignedOut(r);
    if (r.error === "ADMIN_PIN") { setNeedPin(true); setError(""); return; }
    if (r.error) { setError(r.error); setApprover((a) => ({ ...a, pin: "" })); return; }
    router.push(`/recu?id=${r.id}&print=1`);
  });

  const cats = [...new Set((tab === "service" ? services : products).map((x) => x.category))];
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
      <section className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="eyebrow">{t("Master")}</span>
          {masters.map((m) => (
            <button key={m.id} aria-pressed={master === m.id} onClick={() => setMaster(m.id)} className={`btn btn-sm ${master === m.id ? "!border-brand !bg-brand-soft !text-brand" : ""}`}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.name}
            </button>
          ))}
          <div className="ml-auto flex rounded-lg border border-line bg-surface p-0.5">
            {(["service", "product", "prepaid"] as const).map((k) => <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={`min-h-9 cursor-pointer rounded-md px-3 text-sm font-semibold ${tab === k ? "bg-brand text-white" : "text-muted"}`}>{t(k === "service" ? "Services" : k === "product" ? "Products" : "Packages & vouchers")}</button>)}
          </div>
        </div>
        {tab === "service" && !master && <p className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">{t("Choose the master first.")}</p>}
        {tab !== "prepaid" && cats.length === 0 && <p className="card p-5 text-muted">{t("Nothing here yet.")}</p>}
        {tab !== "prepaid" && (
          <div className="space-y-4">
            {cats.map((c) => (
              <div key={c}>
                <div className="eyebrow mb-1.5">{c}</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                  {tab === "service"
                    ? services.filter((s) => s.category === c).map((s) => (
                      <Tile key={s.id} qty={picked("service", s.id)} onAdd={() => addService(s)} onLess={() => takeOne("service", s.id)} name={s.name}>
                        <span className="num text-sm text-brand">{s.variablePrice ? `${t("from")} ` : ""}{mad(s.priceCents)}</span>
                      </Tile>))
                    : products.filter((p) => p.category === c).map((p) => (
                      <Tile key={p.id} qty={picked("product", p.id)} max={p.qty} disabled={p.qty <= 0} onAdd={() => addProduct(p)} onLess={() => takeOne("product", p.id)} name={p.name}>
                        <span className="flex justify-between text-sm"><span className="num text-brand">{mad(p.priceCents)}</span><span className="num text-muted">{t("Stock")}: {p.qty}</span></span>
                      </Tile>))}
                </div>
              </div>
            ))}
          </div>
        )}
        {tab === "prepaid" && (
          <div className="space-y-4">
            <div>
              <div className="eyebrow mb-1.5">{t("Packages")}</div>
              {packages.length === 0 && <p className="card p-4 text-sm text-muted">{t("No package yet. An admin adds them in Services.")}</p>}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {packages.map((p) => (
                  <Tile key={p.id} qty={picked("package", p.id)} onAdd={() => setLines((ls) => [...ls, fixed("package", p.id, p.name, p.priceCents)])} onLess={() => takeOne("package", p.id)} name={p.name}>
                    <span className="text-[12.5px] text-muted">{p.sessions} × {p.service}</span>
                    <span className="num text-sm text-brand">{mad(p.priceCents)}</span>
                  </Tile>
                ))}
              </div>
            </div>
            <div>
              <div className="eyebrow mb-1.5">{t("Gift voucher")}</div>
              <div className="card flex flex-wrap items-center gap-2 p-3">
                {[200, 300, 500, 1000].map((v) => <button key={v} className="btn btn-sm" onClick={() => setGiftAmount(String(v))}>{v}</button>)}
                <input aria-label={t("Amount")} placeholder={t("Amount")} inputMode="decimal" className="field num !w-28" value={giftAmount} onChange={(e) => setGiftAmount(e.target.value)} />
                <button className="btn btn-primary" disabled={(parseMad(giftAmount) ?? 0) < 5000} onClick={addGift}>{t("Add")}</button>
                <p className="basis-full text-[13px] text-muted">{t("The voucher's code is printed on the receipt. It is valid for one year.")}</p>
              </div>
            </div>
          </div>
        )}
      </section>

      <aside id="ticket" className="card h-fit scroll-mt-20 p-4 lg:sticky lg:top-16">
        <div className="grid grid-cols-2 gap-2">
          <input className="field" aria-label={t("Client")} placeholder={t("Client")} autoComplete="off" value={clientName} onChange={(e) => setClientName(e.target.value)} />
          <input className="field" aria-label={t("Phone")} placeholder={t("Phone")} type="tel" inputMode="tel" autoComplete="off" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} />
        </div>
        {!known && found.length > 0 && (
          <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
            {found.slice(0, 3).map((c) => (
              <li key={c.id}><button type="button" className="w-full cursor-pointer px-3 py-2 text-left text-sm hover:bg-brand-soft" onClick={() => { setClient(c); setClientName(c.name); setClientPhone(c.phone ?? ""); setFound([]); }}>
                <span className="font-semibold">{c.name}</span> <span className="num text-muted">{c.phone}</span></button></li>
            ))}
          </ul>
        )}
        {known && (known.packages.length > 0 || (rules.loyalty.enabled && known.points > 0) || known.notes) && (
          <div className="mt-2 space-y-1.5 rounded-lg bg-brand-soft p-2.5 text-sm">
            {known.notes && <p className="text-[13px]">{known.notes}</p>}
            {known.packages.map((cp) => (
              <div key={cp.id} className="flex items-center justify-between gap-2">
                <span>{cp.name} · <strong className="num">{cp.sessionsLeft}</strong> {t("left")}</span>
                <button className="btn btn-sm" disabled={lines.some((l) => l.clientPackageId === cp.id)} onClick={() => takeFromPackage(cp)}>{t("Use")}</button>
              </div>
            ))}
            {rules.loyalty.enabled && known.points > 0 && (
              <label className="flex items-center justify-between gap-2">
                <span><strong className="num">{known.points}</strong> {t("points")} = <span className="num">{mad(known.points * pv)}</span> MAD</span>
                {known.points >= rules.loyalty.minRedeem
                  ? <span className="flex items-center gap-1.5 font-semibold"><input type="checkbox" className="h-5 w-5" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} />{t("Use")}</span>
                  : <span className="text-[12.5px] text-muted">{t("usable from {n}", { n: rules.loyalty.minRedeem })}</span>}
              </label>
            )}
          </div>
        )}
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
                  {l.max !== 1 && <button className="btn btn-sm !min-h-8 !px-2.5" aria-label="+" disabled={l.max !== undefined && l.qty >= l.max} onClick={() => patch(l.key, { qty: l.qty + 1 })}>+</button>}
                  {(l.kind === "service" || l.kind === "product") && !l.clientPackageId && (l.variable || admin) && (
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
          {kind === "normal" && extras.includes("discount") && (<>
          <div className="flex items-center justify-between gap-2 text-sm">
            <label htmlFor="t-disc" className="text-muted">{t("Discount")}</label>
            <span className="flex items-center gap-1.5">
              {[5, 10, 20].map((p) => <button key={p} className="btn btn-sm !min-h-8 !px-2" onClick={() => setDiscount(mad(Math.round((discountable * p) / 10000) * 100))}>{p}%</button>)}
              <input id="t-disc" inputMode="decimal" className="num h-8 w-20 rounded-lg border border-line px-2 text-right" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </span>
          </div>
          {!admin && disc * 100 > discountable * rules.discountLimitPct && <p className="text-[13px] text-warn">{t("Above {pct}%: an admin PIN will be asked.", { pct: rules.discountLimitPct })}</p>}
          </>)}
          {kind !== "normal" && <div className="flex justify-between text-sm"><span className="text-muted">{t(KIND_LABEL[kind])}</span><span className="num">−{mad(disc)}</span></div>}
          <div className="flex items-baseline justify-between border-t border-line pt-2"><span className="text-base font-bold">{t("Total")}</span><span className="num text-2xl font-bold">{mad(total)} <span className="text-sm font-semibold text-muted">MAD</span></span></div>
          {packagePart > 0 && <div className="flex justify-between text-sm"><span className="text-muted">{t("Paid by package")}</span><span className="num">−{mad(packagePart)}</span></div>}
          {pointsPart > 0 && <div className="flex justify-between text-sm"><span className="text-muted">{t("Paid with {n} points", { n: pointsUsed })}</span><span className="num">−{mad(pointsPart)}</span></div>}
          {voucherPart > 0 && <div className="flex justify-between text-sm"><span className="text-muted">{t("Gift voucher")} {voucher!.code}</span><span className="num">−{mad(voucherPart)}</span></div>}
          {toCollect !== total && <div className="flex items-baseline justify-between font-bold"><span>{t("To collect")}</span><span className="num text-xl">{mad(toCollect)} MAD</span></div>}
        </div>

        {rules.methods.length > 1 ? (<>
          <div className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${rules.methods.length}, minmax(0, 1fr))` }}>
            {rules.methods.map((m) => <button key={m} aria-pressed={!split && method === m} onClick={() => { setSplit(null); setMethod(m); }} className={`btn ${!split && method === m ? "btn-primary" : ""}`}>{t(LABEL[m])}</button>)}
          </div>
          {split ? (
            <div className="mt-2 grid gap-2" style={{ gridTemplateColumns: `repeat(${rules.methods.length}, minmax(0, 1fr))` }}>
              {rules.methods.map((m) => <input key={m} aria-label={t(LABEL[m])} placeholder={t(LABEL[m])} inputMode="decimal" className="field num" value={split[m]} onChange={(e) => setSplit({ ...split, [m]: e.target.value })} />)}
              <p className={`col-span-full text-[13px] ${paidSum === toCollect ? "text-ok" : "text-crit"}`}>{paidSum === toCollect ? "✓" : t("Remaining: {n} MAD", { n: mad(toCollect - paidSum) })}</p>
            </div>
          ) : <button className="mt-2 cursor-pointer text-[13px] font-semibold text-brand underline" onClick={() => setSplit({ cash: "", card: "", transfer: "" })}>{t("Split between several payment methods")}</button>}
        </>) : <p className="mt-3 text-sm font-semibold text-muted">{t(rules.methods[0] === "cash" ? "Payment in cash" : LABEL[rules.methods[0]])}</p>}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {([["discount", "Discount"], ["tip", "Tip"], ["voucher", "Gift voucher"], ["special", "Offered / team rate"]] as const).filter(([k]) => k !== "discount" || kind === "normal").map(([k, label]) => (
            <button key={k} type="button" aria-pressed={extras.includes(k)} onClick={() => toggleExtra(k)}
              className={`min-h-9 cursor-pointer rounded-full border px-3 text-[13px] font-semibold ${extras.includes(k) ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface text-muted"}`}>{extras.includes(k) ? "✕ " : "+ "}{t(label)}</button>
          ))}
        </div>
        {extras.includes("special") && kind !== "normal" && (
          <div className="mt-2 space-y-2 rounded-lg bg-brand-soft p-2.5 text-sm">
            <select aria-label={t("Ticket type")} className="field !min-h-9" value={kind} onChange={(e) => { setKind(e.target.value as Kind); setStaffPay(""); setMasterPayText(""); }}>
              {(Object.keys(KIND_LABEL) as (keyof typeof KIND_LABEL)[]).map((k) => <option key={k} value={k}>{t(KIND_LABEL[k])}</option>)}
            </select>
            <p className="text-[13px]">{t(KIND_HELP[kind])}</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[13px]">{t("The client pays")}<input id="t-staffpay" inputMode="decimal" className="num mt-0.5 h-9 w-full rounded-lg border border-line bg-surface px-2 text-right" placeholder={mad(proposed[0])} value={staffPay} onChange={(e) => setStaffPay(e.target.value)} /></label>
              <label className="text-[13px]">{t("The master receives")}<input id="t-masterpay" inputMode="decimal" className="num mt-0.5 h-9 w-full rounded-lg border border-line bg-surface px-2 text-right" placeholder={mad(proposed[1])} value={masterPayText} onChange={(e) => setMasterPayText(e.target.value)} /></label>
            </div>
            <input aria-label={t("Reason")} placeholder={t("Reason or for whom (e.g. goodwill gesture, Meryem)")} className={`field !min-h-9 ${noReason ? "!border-crit" : ""}`} value={kindNote} onChange={(e) => setKindNote(e.target.value)} />
            {!admin && <p className="text-[13px] text-warn">{t("A manager's PIN will be asked.")}</p>}
          </div>
        )}
        {extras.includes("voucher") && (
        <div className="mt-3 flex gap-2">
          <input aria-label={t("Gift voucher code")} placeholder={t("Gift voucher code")} autoComplete="off" className="field !min-h-9 flex-1 uppercase" value={voucherCode} onChange={(e) => { setVoucherCode(e.target.value); setVoucher(null); }} />
          <button className="btn btn-sm" disabled={pending || voucherCode.trim().length < 5} onClick={verifyVoucher}>{voucher ? `✓ ${mad(voucher.balanceCents)}` : t("Check")}</button>
        </div>
        )}
        {extras.includes("tip") && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm">
          <label htmlFor="t-tip" className="text-muted">{t("Tip")}</label>
          <span className="flex flex-wrap items-center justify-end gap-1.5">
            <input id="t-tip" inputMode="decimal" className="num h-9 w-20 rounded-lg border border-line px-2 text-right" placeholder="0" value={tip} onChange={(e) => setTip(e.target.value)} />
            {tipCents > 0 && (<>
              <select aria-label={t("Tip for")} value={tipTo} onChange={(e) => setTipFor(e.target.value)} className={`h-9 rounded-lg border px-1.5 text-[13px] ${tipTo ? "border-line" : "border-crit text-crit"}`}>
                <option value="">{t("Tip for")}…</option>
                {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              {rules.methods.length > 1 && (
                <select aria-label={t("Tip paid by")} value={tipMethod} onChange={(e) => setTipMethod(e.target.value as Money)} className="h-9 rounded-lg border border-line px-1.5 text-[13px]">
                  {rules.methods.map((m) => <option key={m} value={m}>{t(LABEL[m])}</option>)}
                </select>
              )}
            </>)}
          </span>
          {tipCents > 0 && !tipTo && <p className="basis-full text-right text-[13px] font-semibold text-crit">{t("Choose who the tip is for.")}</p>}
          {tipCents > 0 && <p className="num basis-full text-right text-[13px] font-semibold">{t("Ticket + tip")}: {mad(toCollect + tipCents)} MAD</p>}
        </div>
        )}
        {cashDue > 0 && (
          <div className="mt-2 space-y-1.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="t-given" className="text-muted">{t("Cash received")}</label>
              <span className="flex items-center gap-1.5">
                {accepted.length > 0 && (["MAD", ...accepted] as const).map((c) => (
                  <button key={c} type="button" aria-pressed={cur === c} onClick={() => { setCur(c); setGiven(""); }}
                    className={`min-h-9 min-w-10 cursor-pointer rounded-lg border px-2 text-[13px] font-bold ${cur === c ? "border-brand bg-brand text-white" : "border-line bg-surface"}`}>{c === "MAD" ? "MAD" : CURRENCY_SIGN[c]}</button>
                ))}
                <input id="t-given" inputMode="decimal" className="num h-9 w-24 rounded-lg border border-line px-2 text-right" value={given} onChange={(e) => setGiven(e.target.value)} />
              </span>
            </div>
            {cur !== "MAD" && <p className="num text-right text-[13px] text-muted">1 {CURRENCY_SIGN[cur]} = {mad(rules.currencies[cur])} MAD{tender ? ` · ${mad(givenCents)} ${CURRENCY_SIGN[cur]} = ${mad(tender.value)} MAD` : ""}</p>}
            {tender && tender.stillDue > 0 && <p className="num text-right font-bold text-warn">{t("Still to pay in dirhams: {n} MAD", { n: mad(tender.stillDue) })}</p>}
            {given && change >= 0 && !(tender && tender.stillDue > 0) && <p className="num text-right text-base font-bold text-ok">{t("Change")}: {mad(change)} MAD</p>}
          </div>
        )}
        {error && <p role="alert" className="mt-3 rounded-lg bg-crit-soft px-3 py-2 text-sm font-semibold text-crit">{t(error)}</p>}
        {noMaster && <p className="mt-3 text-[13px] font-semibold text-crit">{t("Choose the master for each service.")}</p>}
        {needsPhone && <p className="mt-3 text-[13px] font-semibold text-crit">{t("A package needs the client's phone number.")}</p>}
        {!drawerOpen && <p className="mt-3 text-[13px] font-semibold text-crit">{t("The cash drawer is not open.")} <Link href="/journee" className="underline">{t("Open it")}</Link></p>}
        <button className="btn btn-primary mt-3 h-14 w-full text-base" disabled={!ready || pending} onClick={() => submit(false)}>{pending ? "…" : `${t("Pay and print")} · ${mad(toCollect + tipCents)} MAD`}</button>
      </aside>

      {/* On a phone the ticket sits below the catalogue: this bar keeps its count and total in sight. */}
      {count > 0 && !ticketInView && (
        <button className="fixed inset-x-3 bottom-[4.25rem] z-20 flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl bg-brand px-4 text-sm font-bold text-white shadow-lg lg:hidden"
          onClick={() => document.getElementById("ticket")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
          <span>{t("{n} on the ticket", { n: count })}</span><span className="num">{mad(total)} MAD ↓</span>
        </button>
      )}

      {needPin && (
        <Dialog title={t("Admin approval")} onClose={() => setNeedPin(false)}>
          <p className="text-sm text-muted">{t(kind === "normal" ? "This discount is above the caisse limit. An admin enters their PIN." : "An offered or team-rate ticket needs a manager. An admin enters their PIN.")}</p>
          <select aria-label={t("Admin")} className="field mt-3" value={approver.staffId} onChange={(e) => setApprover({ ...approver, staffId: e.target.value })}>{admins.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <input aria-label="PIN" placeholder="PIN" type="password" inputMode="numeric" autoComplete="off" autoFocus className="field num mt-2" value={approver.pin} onChange={(e) => setApprover({ ...approver, pin: e.target.value.replace(/\D/g, "") })} />
          {error && <p role="alert" className="mt-3 rounded-lg bg-crit-soft px-3 py-2 text-sm font-semibold text-crit">{t(error)}</p>}
          <button className="btn btn-primary mt-4 w-full" disabled={pending || approver.pin.length < 4} onClick={() => submit(true)}>{t("Approve and pay")}</button>
        </Dialog>
      )}
    </div>
  );
}

/**
 * One item of the catalogue. Tapping it adds one; once it is on the ticket the tile is outlined, shows how many,
 * and offers − and + so the quantity can be set without scrolling down to the ticket.
 */
function Tile({ name, qty, max, disabled, onAdd, onLess, children }: { name: string; qty: number; max?: number; disabled?: boolean; onAdd: () => void; onLess: () => void; children: React.ReactNode }) {
  const on = qty > 0, full = max !== undefined && qty >= max;
  return (
    <div className={`card relative flex min-h-[72px] flex-col overflow-hidden transition ${on ? "border-2 !border-brand bg-brand-soft" : ""} ${disabled ? "opacity-50" : ""}`}>
      <button type="button" onClick={onAdd} disabled={disabled || full} aria-pressed={on}
        className="flex flex-1 cursor-pointer flex-col justify-between gap-1 p-2.5 text-left hover:bg-brand-soft/60 active:bg-brand-soft disabled:cursor-default">
        <span className={`text-[13.5px] leading-tight font-semibold ${on ? "pr-7" : ""}`}>{name}</span>
        {children}
      </button>
      {on && <span className="num pointer-events-none absolute top-1.5 right-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-brand px-1.5 text-xs font-bold text-white">{qty}</span>}
      {on && (
        <div className="flex border-t border-brand/30">
          <button type="button" onClick={onLess} aria-label={`− ${name}`} className="min-h-10 flex-1 cursor-pointer text-lg font-bold text-brand hover:bg-surface">−</button>
          <button type="button" onClick={onAdd} disabled={full} aria-label={`+ ${name}`} className="min-h-10 flex-1 cursor-pointer border-l border-brand/30 text-lg font-bold text-brand hover:bg-surface disabled:opacity-40">+</button>
        </div>
      )}
    </div>
  );
}
