import { expect, test } from "vitest";
import { foreignTender, netByLine, pointsFor } from "./money";

const line = (id: string, kind: string, qty: number, unitCents: number, clientPackageId: string | null = null) => ({ id, ticketId: 1, kind, qty, unitCents, clientPackageId });

test("discount is shared between services and products only, and the parts add up", () => {
  const lines = [line("a", "service", 1, 40000), line("b", "product", 1, 8000), line("c", "voucher", 1, 50000), line("d", "service", 1, 10000, "pkg")];
  const net = netByLine([{ id: 1, discountCents: 5000 }], lines);
  expect(net.get("a")! + net.get("b")!).toBe(43000);
  expect(net.get("a")).toBe(35833);
  expect(net.get("c")).toBe(50000); // a voucher sold is never discounted
  expect(net.get("d")).toBe(10000); // nor a session taken from a package
});
test("no discountable line: nothing is taken off", () => {
  expect(netByLine([{ id: 1, discountCents: 0 }], [line("c", "package", 1, 180000)]).get("c")).toBe(180000);
});
test("points", () => {
  expect(pointsFor(40000, 1)).toBe(40);
  expect(pointsFor(40900, 1)).toBe(40);
  expect(pointsFor(40000, 2)).toBe(80);
  expect(pointsFor(-500, 1)).toBe(0);
});

test("foreign cash: value, change in dirhams, and what is left to pay", () => {
  // 100 € at 10,70 on a 700 MAD ticket: worth 1 070, covers the ticket, 370 back.
  expect(foreignTender(10000, 1070, 70000)).toEqual({ value: 107000, covers: 70000, change: 37000, stillDue: 0 });
  // 50 € on the same ticket: worth 535, 165 still to pay in dirhams, no change.
  expect(foreignTender(5000, 1070, 70000)).toEqual({ value: 53500, covers: 53500, change: 0, stillDue: 16500 });
  expect(foreignTender(2050, 975, 19988)).toEqual({ value: 19988, covers: 19988, change: 0, stillDue: 0 });
});
