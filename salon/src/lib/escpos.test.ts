import { expect, test } from "vitest";
import { ascii, receiptBytes, row } from "./escpos";

test("text is flattened to what the printer can print", () => {
  expect(ascii("Espèces reçues — Спасибо")).toBe("Especes recues  ");
});
test("rows are exactly one line wide", () => {
  expect(row("French Tips", "100")).toHaveLength(48);
  expect(row("A very long service name that would not fit on one line of paper", "1 000")).toHaveLength(48);
  expect(row("French Tips", "100").endsWith(" 100")).toBe(true);
});
test("receipt starts with a reset, ends with a cut, opens the drawer only when asked", () => {
  const base = { salon: "VELOURS", tagline: "Nails", number: "000001", when: "01/12/2026 10:00", cashier: "Youssra", lines: [{ name: "Manicure", qty: 2, unit: "200", total: "400" }], total: "400", payments: [{ label: "Especes", amount: "400" }] };
  const b = receiptBytes(base);
  expect([...b.slice(0, 2)]).toEqual([0x1b, 0x40]);
  expect([...b.slice(-4)]).toEqual([0x1d, 0x56, 66, 0]);
  const kick = (x: Uint8Array) => x.some((v, i) => v === 0x1b && x[i + 1] === 0x70);
  expect(kick(b)).toBe(false);
  expect(kick(receiptBytes({ ...base, openDrawer: true }))).toBe(true);
  expect(new TextDecoder().decode(b)).toContain("2 x 200");
});
