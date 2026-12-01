import { expect, test } from "vitest";
import { confirmText, waLink, waNumber } from "./whatsapp";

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
  expect(confirmText("Velours de Moscou", "Sara", "2026-12-01", 630)).toBe("Bonjour Sara, votre rendez-vous chez Velours de Moscou est confirmé mardi 1 décembre à 10h30. À bientôt !");
});
