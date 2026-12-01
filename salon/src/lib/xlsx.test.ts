import { inflateRawSync } from "node:zlib";
import { expect, test } from "vitest";
import { workbook } from "./xlsx";

/** Reads the zip back through its central directory, the way Excel does. */
function unzip(buf: Buffer): Map<string, string> {
  const out = new Map<string, string>();
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = buf.readUInt32LE(end + 16);
  for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
    const size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28), local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString();
    const dataStart = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    out.set(name, inflateRawSync(buf.subarray(dataStart, dataStart + size)).toString());
    p += 46 + nameLen;
  }
  return out;
}

test("workbook has the parts Excel needs and keeps text and numbers apart", () => {
  const files = unzip(workbook([{ name: "Tickets", header: ["N°", "Cliente", "Total"], rows: [[1, "Sara & <Lina>", 640.5], [2, null, 0]] }]));
  expect([...files.keys()]).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml"]);
  const sheet = files.get("xl/worksheets/sheet1.xml")!;
  expect(sheet).toContain('<c r="C2"><v>640.5</v></c>');
  expect(sheet).toContain("Sara &amp; &lt;Lina&gt;");
  expect(sheet).toContain('<c r="A1" t="inlineStr" s="1">');
  expect(sheet).not.toContain('r="B3"'); // empty cells are left out
  expect(files.get("xl/workbook.xml")).toContain('<sheet name="Tickets" sheetId="1" r:id="rId1"/>');
});
