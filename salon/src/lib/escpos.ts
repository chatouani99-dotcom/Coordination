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

export type ReceiptData = {
  salon: string; tagline: string; address?: string; phone?: string;
  number: string; when: string; cashier: string; masters?: string; client?: string;
  lines: { name: string; qty: number; unit: string; total: string }[];
  subtotal?: string; discount?: string; total: string;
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
  if (r.openDrawer) cmd(ESC, 0x70, 0, 25, 250); // kick the cash drawer plugged into the printer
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
  if (r.discount) { text(row("Sous-total", r.subtotal ?? "")); text(row("Remise", `-${r.discount}`)); }
  bold(true); big(true); text(row("TOTAL MAD", r.total, WIDTH / 2)); big(false); bold(false);
  for (const p of r.payments) text(row(p.label, p.amount));
  if (r.voided) { center(true); bold(true); text("*** ANNULE ***"); bold(false); center(false); }
  rule();
  if (r.extra?.length) { bold(true); for (const x of r.extra) text(x); bold(false); rule(); }
  center(true); text(r.footer || "Merci de votre visite"); center(false);
  cmd(0x0a, 0x0a, 0x0a, GS, 0x56, 66, 0); // feed and cut
  return Uint8Array.from(out);
}
