import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, payments, staff, ticketLines, tickets, tips, vouchers } from "@/db/schema";
import { requireDesk } from "@/lib/auth";
import { receiptBytes } from "@/lib/escpos";
import { mad, timeLabel } from "@/lib/format";
import { tr } from "@/lib/i18n";
import { isAdmin } from "@/lib/policy";
import { ActionForm } from "@/components/form";
import { voidTicket } from "../../actions-caisse";
import { getSettings } from "@/lib/settings";
import { PrintButton } from "./print";

const KIND: Record<string, string> = { gift: "Offered by the salon", staff: "Team rate", master: "Offered by the master", free: "Free: nobody is paid" };
const METHOD: Record<string, string> = { cash: "Espèces", card: "Carte", transfer: "Virement", voucher: "Bon cadeau", package: "Forfait", points: "Points fidélité" };

export default async function Receipt({ searchParams }: { searchParams: Promise<{ id?: string; print?: string }> }) {
  const me = await requireDesk();
  const t = tr(me.locale);
  const id = Number((await searchParams).id);
  if (!Number.isInteger(id)) notFound();
  const [tk] = await db.select().from(tickets).where(eq(tickets.id, id));
  if (!tk) notFound();
  const SALON = (await getSettings()).salon;
  const sold = await db.select().from(vouchers).where(eq(vouchers.soldTicketId, id));
  const [client] = tk.clientId ? await db.select({ points: clients.points }).from(clients).where(eq(clients.id, tk.clientId)) : [];
  const extra = [
    ...sold.map((v) => `Bon cadeau ${mad(v.initialCents)} MAD - code ${v.code}`),
    ...(tk.pointsEarned ? [`+${tk.pointsEarned} points fidelite (solde ${client?.points ?? 0})`] : []),
  ];
  const wantsPrint = (await searchParams).print === "1" && tk.status === "paid";
  const lines = await db.select().from(ticketLines).where(eq(ticketLines.ticketId, id)).orderBy(asc(ticketLines.kind));
  const pays = await db.select().from(payments).where(eq(payments.ticketId, id));
  const names = new Map((await db.select({ id: staff.id, name: staff.name }).from(staff)).map((s) => [s.id, s.name]));
  const masters = [...new Set(lines.map((l) => l.masterId).filter(Boolean))].map((m) => names.get(m!)).join(", ");
  const [y, m, d] = tk.day.split("-");
  // A payment in foreign notes reads: what was handed over, at which rate, and the change given in dirhams.
  const payRows = pays.flatMap((p) => p.currency
    ? [{ label: `${METHOD[p.method]} ${mad(p.foreignCents ?? 0)} ${p.currency} x ${mad(p.rateCents ?? 0)}`, amount: mad(p.amountCents + (p.changeCents ?? 0)) }, ...(p.changeCents ? [{ label: "Rendu (MAD)", amount: `-${mad(p.changeCents)}` }] : [])]
    : [{ label: METHOD[p.method], amount: mad(p.amountCents) }]);
  // A tip is shown under the payments, apart from the total: it is not part of the salon's sale.
  const tipRows = await db.select().from(tips).where(eq(tips.ticketId, id));
  for (const x of tipRows) payRows.push({ label: `Pourboire ${names.get(x.staffId) ?? ""} (${METHOD[x.method]})`, amount: mad(x.amountCents) });
  const discountLabel = tk.kind === "normal" ? "Remise" : tk.kind === "staff" ? "Tarif équipe" : tk.kind === "gift" ? "Offert par le salon" : "Offert";
  const raw = Buffer.from(receiptBytes({
    salon: SALON.name, tagline: SALON.tagline, address: SALON.address, phone: SALON.phone,
    number: String(tk.id).padStart(6, "0"), when: `${d}/${m}/${y} ${timeLabel(tk.createdAt)}`, cashier: names.get(tk.cashierId) ?? "", masters, client: tk.clientName ?? undefined,
    lines: lines.map((l) => ({ name: l.name, qty: l.qty, unit: mad(l.unitCents), total: mad(l.qty * l.unitCents) })),
    subtotal: mad(tk.subtotalCents), discount: tk.discountCents ? mad(tk.discountCents) : undefined, discountLabel, total: mad(tk.totalCents),
    payments: payRows, voided: tk.status === "void", extra, footer: SALON.receiptFooter,
    // The drawer opens only for a fresh cash sale, not for a reprint.
    openDrawer: wantsPrint && (pays.some((p) => p.method === "cash") || tipRows.some((x) => x.method === "cash")),
  })).toString("base64");

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4">
      <div className="no-print flex w-full flex-wrap gap-2">
        <PrintButton label={t("Print")} auto={wantsPrint} raw={raw}
          labels={{ system: t("Printing: this device's print window"), tablet: t("Printing: receipt printer from a tablet"), usb: t("Printing: USB cable, without an app"), needTap: t("Press Print once to connect the USB printer."), failed: t("The printer did not answer. Check the USB cable, then try again."), hint: t("On an Android tablet, install the RawBT app, connect the receipt printer in it, then choose the tablet mode here. This device remembers the choice.") }} />
        <Link href="/caisse" className="btn btn-primary flex-1">{t("New ticket")}</Link>
        <Link href="/journee" className="btn">{t("Day report")}</Link>
      </div>
      {tk.kind !== "normal" && <p className="no-print w-full rounded-lg bg-brand-soft px-3 py-2 text-sm font-semibold">{t(KIND[tk.kind])} — {tk.kindNote}{lines.some((l) => l.commissionCents !== null) ? ` — ${t("The master receives")} ${mad(lines.reduce((n, l) => n + (l.commissionCents ?? 0), 0))} MAD` : ""}{tk.discountApprovedBy ? ` (${names.get(tk.discountApprovedBy)})` : ""}</p>}
      {tk.status === "void" && <p className="no-print w-full rounded-lg bg-crit-soft px-3 py-2 text-sm font-semibold text-crit">{t("Cancelled ticket")} — {tk.voidReason} ({names.get(tk.voidedBy ?? "")})</p>}

      {/* The receipt is always in French: it is the client's document, whatever the language of the person at the desk. */}
      <div className="receipt num w-[72mm] border border-line bg-white p-3 font-mono text-[12px] leading-snug text-black shadow-sm">
        <div className="text-center">
          <div className="text-[1.25em] font-bold tracking-wide">{SALON.name}</div>
          <div>{SALON.tagline}</div>
          {SALON.address && <div>{SALON.address}</div>}
          {SALON.phone && <div>{SALON.phone}</div>}
        </div>
        <Rule />
        <Row l={`Ticket #${String(tk.id).padStart(6, "0")}`} r={`${d}/${m}/${y} ${timeLabel(tk.createdAt)}`} />
        <div>Caisse : {names.get(tk.cashierId)}</div>
        {masters && <div>Prestataire : {masters}</div>}
        {tk.clientName && <div>Cliente : {tk.clientName}</div>}
        <Rule />
        {lines.map((l) => (
          <div key={l.id}>
            <Row l={l.name} r={mad(l.qty * l.unitCents)} />
            {l.qty > 1 && <div className="pl-3">{l.qty} x {mad(l.unitCents)}</div>}
          </div>
        ))}
        <Rule />
        {tk.discountCents > 0 && <><Row l="Sous-total" r={mad(tk.subtotalCents)} /><Row l={discountLabel} r={`-${mad(tk.discountCents)}`} /></>}
        <div className="flex justify-between text-[1.25em] font-bold"><span>TOTAL MAD</span><span>{mad(tk.totalCents)}</span></div>
        {payRows.map((p, i) => <Row key={i} l={p.label} r={p.amount} />)}
        {tk.status === "void" && <div className="mt-1 text-center font-bold">*** ANNULÉ ***</div>}
        <Rule />
        {extra.length > 0 && <>{extra.map((x) => <div key={x} className="font-bold">{x}</div>)}<Rule /></>}
        <div className="text-center">{SALON.receiptFooter}<br />Спасибо · شكرا</div>
      </div>

      {isAdmin(me.role) && tk.status === "paid" && (
        <details className="no-print w-full">
          <summary className="cursor-pointer text-sm font-semibold text-crit">{t("Cancel this ticket")}</summary>
          <ActionForm action={voidTicket} className="mt-2 flex flex-wrap gap-2">
            <input type="hidden" name="id" value={tk.id} />
            <input name="reason" required minLength={3} aria-label={t("Reason")} placeholder={t("Reason")} className="field flex-1" />
            <button className="btn btn-danger">{t("Cancel this ticket")}</button>
          </ActionForm>
          <p className="mt-1 text-[13px] text-muted">{t("The sale is removed from the day's total and the products go back into stock. The ticket stays in the history.")}</p>
        </details>
      )}
    </div>
  );
}
const Rule = () => <div className="my-1.5 border-t border-dashed border-black" />;
const Row = ({ l, r }: { l: string; r: string }) => <div className="flex justify-between gap-2"><span>{l}</span><span className="shrink-0">{r}</span></div>;
