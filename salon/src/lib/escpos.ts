// Receipt as raw ESC/POS bytes for an 80 mm thermal printer (48 characters per line).
// Used on Android tablets, where the browser cannot print to a receipt printer by itself:
// the bytes are handed to a print helper app through a rawbt: link.
const WIDTH = 48;
const ESC = 0x1b, GS = 0x1d;

/** Thermal printers ship with Latin code pages only: accents are flattened and anything else is dropped. */
export const ascii = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e]/g, "");

export function row(left: string, right: string, width = WIDTH): string {
  const r = ascii(right), l = ascii(left);
  const room = width - r.length - 1;
  return (l.length > room ? l.slice(0, room) : l.padEnd(room)) + " " + r;
}

/**
 * Opens a cash drawer plugged into the printer's drawer socket (the RJ11 cable under the drawer).
 * Printers wire the socket on pin 2 or pin 5 depending on the model: both pulses are sent, the unused one does nothing.
 */
export const DRAWER_KICK = [ESC, 0x70, 0, 25, 250, ESC, 0x70, 1, 25, 250];
export const drawerBytes = () => Uint8Array.from([ESC, 0x40, ...DRAWER_KICK]);

/** A short ticket to check the connection, the paper width and the cutter. */
export function testBytes(salon: string): Uint8Array {
  const out: number[] = [ESC, 0x40, ESC, 0x61, 1];
  const text = (s: string) => { for (const ch of ascii(s)) out.push(ch.charCodeAt(0)); out.push(0x0a); };
  text(salon); text("Test d'impression"); text("-".repeat(WIDTH)); text("123456789012345678901234567890123456789012345678");
  text("Si cette ligne tient sur une seule ligne,"); text("le papier 80 mm est bien regle.");
  out.push(0x0a, 0x0a, 0x0a, GS, 0x56, 66, 0);
  return Uint8Array.from(out);
}

export type ReceiptData = {
  salon: string; tagline: string; address?: string; phone?: string;
  number: string; when: string; cashier: string; masters?: string; client?: string;
  lines: { name: string; qty: number; unit: string; total: string }[];
  subtotal?: string; discount?: string; discountLabel?: string; total: string;
  payments: { label: string; amount: string }[];
  voided?: boolean; openDrawer?: boolean; extra?: string[]; footer?: string;
};

export function receiptBytes(r: ReceiptData): Uint8Array {
  const out: number[] = [];
  const cmd = (...b: number[]) => out.push(...b);
  const text = (s: string) => { for (const ch of ascii(s)) out.push(ch.charCodeAt(0)); out.push(0x0a); };
  const rule = () => text("-".repeat(WIDTH));
  const center = (on: boolean) => cmd(ESC, 0x61, on ? 1 : 0);
  const bold = (on: boolean) => cmd(ESC, 0x45, on ? 1 : 0);
  const big = (on: boolean) => cmd(GS, 0x21, on ? 0x11 : 0x00);

  cmd(ESC, 0x40); // reset
  if (r.openDrawer) out.push(...DRAWER_KICK);
  center(true); bold(true); big(true); text(r.salon); big(false); bold(false);
  text(r.tagline);
  if (r.address) text(r.address);
  if (r.phone) text(r.phone);
  center(false); rule();
  text(row(`Ticket #${r.number}`, r.when));
  text(`Caisse : ${r.cashier}`);
  if (r.masters) text(`Prestataire : ${r.masters}`);
  if (r.client) text(`Cliente : ${r.client}`);
  rule();
  for (const l of r.lines) { text(row(l.name, l.total)); if (l.qty > 1) text(`   ${l.qty} x ${l.unit}`); }
  rule();
  if (r.discount) { text(row("Sous-total", r.subtotal ?? "")); text(row(r.discountLabel ?? "Remise", `-${r.discount}`)); }
  bold(true); big(true); text(row("TOTAL MAD", r.total, WIDTH / 2)); big(false); bold(false);
  for (const p of r.payments) text(row(p.label, p.amount));
  if (r.voided) { center(true); bold(true); text("*** ANNULE ***"); bold(false); center(false); }
  rule();
  if (r.extra?.length) { bold(true); for (const x of r.extra) text(x); bold(false); rule(); }
  center(true); text(r.footer || "Merci de votre visite"); center(false);
  cmd(0x0a, 0x0a, 0x0a, GS, 0x56, 66, 0); // feed and cut
  return Uint8Array.from(out);
}

export type PaySheetData = {
  salon: string; name: string; period: string;
  lines: { day: string; name: string; qty: number; amount: string }[];
  count: number; revenue: string; pct: number; commission: string; tips?: string; total?: string; paid?: string; remaining?: string;
};

/** A master's pay sheet on the receipt roll: every paid line, the commission, what was already handed over, two signatures. */
export function paySheetBytes(p: PaySheetData): Uint8Array {
  const out: number[] = [];
  const cmd = (...b: number[]) => out.push(...b);
  const text = (s: string) => { for (const ch of ascii(s)) out.push(ch.charCodeAt(0)); out.push(0x0a); };
  const rule = () => text("-".repeat(WIDTH));
  const bold = (on: boolean) => cmd(ESC, 0x45, on ? 1 : 0);
  const big = (on: boolean) => cmd(GS, 0x21, on ? 0x11 : 0x00);
  cmd(ESC, 0x40, ESC, 0x61, 1); bold(true); text(p.salon); big(true); text("FICHE DE PAIE"); big(false); text(p.name); bold(false); text(p.period);
  cmd(ESC, 0x61, 0); rule();
  for (const l of p.lines) text(row(`${l.day} ${l.qty > 1 ? `${l.qty}x ` : ""}${l.name}`, l.amount));
  if (!p.lines.length) text("Aucune prestation payee sur la periode.");
  rule();
  text(row("Prestations", String(p.count))); text(row("Chiffre d'affaires MAD", p.revenue));
  bold(true); text(row(`Commission (${p.pct}%) MAD`, p.commission)); bold(false);
  if (p.tips !== undefined) { text(row("Pourboires MAD", p.tips)); bold(true); text(row("Total a verser MAD", p.total ?? "")); bold(false); }
  if (p.paid !== undefined) { text(row("Deja verse MAD", p.paid)); bold(true); text(row("Reste a verser MAD", p.remaining ?? "0")); bold(false); }
  cmd(0x0a, 0x0a, 0x0a); text(row("Signature salon", `Recu par ${p.name}`)); 
  cmd(0x0a, 0x0a, 0x0a, GS, 0x56, 66, 0);
  return Uint8Array.from(out);
}
