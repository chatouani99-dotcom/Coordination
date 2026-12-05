import { expect, test } from "vitest";
import { confirmText, reminderText, waLink, waNumber } from "./whatsapp";

test("numbers", () => {
  expect(waNumber("06 12 34 56 78")).toBe("212612345678");
  expect(waNumber("+212 612-345678")).toBe("212612345678");
  expect(waNumber("00212612345678")).toBe("212612345678");
  expect(waNumber("612345678")).toBe("212612345678");
  expect(waNumber("+33 6 12 34 56 78")).toBe("33612345678");
  expect(waNumber("123")).toBeNull();
  expect(waNumber(null)).toBeNull();
});
test("link and text", () => {
  expect(waLink(null, "x")).toBeNull();
  expect(waLink("0612345678", "a b")).toBe("https://wa.me/212612345678?text=a%20b");
  expect(reminderText("Velours de Moscou", "2026-12-05", 1020, "https://maps.app.goo.gl/x")).toBe("Hello,\n\nThis is Velours de Moscou. I’m reaching out regarding your appointment scheduled for 5 December at 5:00 pm.\n\nCould you please confirm your appointment?\n\nThank you, and we look forward to welcoming you! 🌸\n\nThis is our location: https://maps.app.goo.gl/x\nSee you tomorrow 😘");
  expect(confirmText("Velours de Moscou", "Sara", "2026-12-01", 630)).toContain("confirmed for 1 December at 10:30 am");
});
