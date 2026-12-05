import { currentStaff } from "@/lib/auth";
import { isDay, salonDay, timeLabel } from "@/lib/format";
import { isAdmin } from "@/lib/policy";
import { periodReport } from "@/lib/reports";
import { workbook } from "@/lib/xlsx";

export const dynamic = "force-dynamic";
const KIND: Record<string, string> = { service: "Prestation", product: "Produit", voucher: "Bon cadeau", package: "Forfait" };
const m = (cents: number) => cents / 100;

/** The period as an Excel file for the accountant: tickets, their lines, and a summary per master. */
export async function GET(req: Request) {
  const me = await currentStaff();
  if (!me || !isAdmin(me.role)) return new Response("Refused", { status: 403 });
  const u = new URL(req.url), today = salonDay();
  const from = isDay(u.searchParams.get("from")) ? u.searchParams.get("from")! : today;
  const to = isDay(u.searchParams.get("to")) ? u.searchParams.get("to")! : today;
  const r = await periodReport(from, to);
  const name = (id: string | null) => r.team.find((s) => s.id === id)?.name ?? "";
  const by = (ticketId: number, method: string) => m(r.pays.filter((p) => p.ticketId === ticketId && p.method === method).reduce((n, p) => n + p.amountCents, 0));
  const fx = (ticketId: number) => { const p = r.pays.find((x) => x.ticketId === ticketId && x.currency); return p ? [p.currency!, m(p.foreignCents ?? 0), m(p.rateCents ?? 0), m(p.changeCents ?? 0)] : ["", null, null, null]; };
  const file = workbook([
    { name: "Tickets", widths: [8, 12, 8, 24, 14, 12, 10, 12, 10, 10, 10, 12, 10, 10, 10, 28, 12, 14, 8, 12],
      header: ["N°", "Date", "Heure", "Cliente", "Caisse", "Sous-total", "Remise", "Total", "Espèces", "Carte", "Virement", "Bon cadeau", "Forfait", "Points", "Statut", "Motif d'annulation", "Devise reçue", "Montant en devise", "Taux", "Rendu (MAD)"],
      rows: r.tickets.map((t) => [t.id, t.day, timeLabel(t.createdAt), t.clientName ?? "", name(t.cashierId), m(t.subtotalCents), m(t.discountCents), m(t.totalCents),
        by(t.id, "cash"), by(t.id, "card"), by(t.id, "transfer"), by(t.id, "voucher"), by(t.id, "package"), by(t.id, "points"), t.status === "paid" ? "Payé" : "Annulé", t.voidReason ?? "", ...fx(t.id)]) },
    { name: "Lignes", widths: [8, 12, 12, 36, 6, 12, 12, 14],
      header: ["Ticket", "Date", "Type", "Désignation", "Qté", "Prix unitaire", "Net après remise", "Prestataire"],
      rows: r.lines.map((l) => [l.ticketId, l.day, KIND[l.kind] ?? l.kind, l.name, l.qty, m(l.unitCents), m(l.net), name(l.masterId)]) },
    { name: "Prestataires", widths: [18, 12, 14, 14, 14, 14, 14],
      header: ["Prestataire", "Prestations", "Chiffre d'affaires", "Commission %", "Commission", "Pourboires", "Total à verser"],
      rows: r.masters.map((x) => [x.name, x.count, m(x.revenue), x.commissionPct, m(x.commission), m(x.tips), m(x.commission + x.tips)]) },
    { name: "Résumé", widths: [34, 16],
      header: ["Période", `${from} → ${to}`],
      rows: [["Chiffre d'affaires (prestations + produits)", m(r.revenue)], ["Encaissé (espèces, carte, virement)", m(r.collected)], ["Pourboires (hors chiffre d'affaires)", m(r.tips)], ["Tickets payés", r.count], ["Ticket moyen", m(r.average)],
        ["Remises accordées", m(r.discounts)], ["Forfaits et bons vendus", m(r.prepaidSold)], ["Tickets annulés", r.voided], ["Nouvelles clientes", r.newClients], ["Absences", r.appointments.noShow]] },
  ]);
  return new Response(new Uint8Array(file), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="velours-${from}_${to}.xlsx"`, "Cache-Control": "no-store",
  } });
}
