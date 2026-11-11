// =====================================================================
// GENERATING "ward_codes.docx" (WORD DOCUMENT)
// =====================================================================
// Whenever the Ward Directory is saved, the tool also updates
// "ward_codes.docx" in the same folder. That Word document lists one
// ward code per line, followed by a blank line and the four prescription
// type codes (SCH, PRN, ONE, STA).
//
// Because a Microsoft Word .docx file is actually a small ZIP archive
// containing XML text files, wardCodesDocx() and zipStore() build that
// ZIP structure directly in the browser without needing Microsoft Word
// or any external library.
import { ORDER_TYPES } from "../../core";

export const WARD_CODES_FILE = "ward_codes.docx";

export function wardCodesDocx(codes: string[], now = new Date()): Uint8Array {
  const xmlEsc = (s: string) =>
    String(s).replace(
      /[&<>"]/g,
      (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[
          c as "&" | "<" | ">" | '"'
        ],
    );
  const para = (t: string) =>
    t ? `<w:p><w:r><w:t>${xmlEsc(t)}</w:t></w:r></w:p>` : "<w:p/>";
  const files: [string, string][] = [
    [
      "[Content_Types].xml",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ],
    [
      "_rels/.rels",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ],
    [
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${[
        ...codes,
        "",
        ...ORDER_TYPES,
      ]
        .map(para)
        .join("")}</w:body></w:document>`,
    ],
  ];
  return zipStore(files, now);
}

// Minimal zip (stored, no compression), enough for a .docx
export function zipStore(files: [string, string][], d: Date): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  const crc32 = (b: Uint8Array) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const enc = new TextEncoder();
  const time =
    (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date =
    ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const header = (
    sig: number,
    name: Uint8Array,
    data: Uint8Array,
    crc: number,
    extra = 0,
  ) => {
    const len = sig === 0x02014b50 ? 46 : 30;
    const h = new DataView(new ArrayBuffer(len));
    let o = 0;
    const u32 = (v: number) => (h.setUint32(o, v, true), (o += 4));
    const u16 = (v: number) => (h.setUint16(o, v, true), (o += 2));
    u32(sig);
    if (len === 46) u16(20);
    [20, 0x0800, 0, time, date].forEach(u16);
    [crc, data.length, data.length].forEach(u32);
    u16(name.length);
    u16(0);
    if (len === 46) {
      [0, 0, 0].forEach(u16);
      u32(0);
      u32(extra);
    }
    return new Uint8Array(h.buffer);
  };
  const parts: Uint8Array[] = [],
    central: Uint8Array[] = [];
  let offset = 0;
  for (const [n, text] of files) {
    const name = enc.encode(n),
      data = enc.encode(text),
      crc = crc32(data);
    const local = header(0x04034b50, name, data, crc);
    central.push(header(0x02014b50, name, data, crc, offset), name);
    parts.push(local, name, data);
    offset += local.length + name.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0;
  for (const b of all) out.set(b, (p += b.length) - b.length);
  return out;
}
