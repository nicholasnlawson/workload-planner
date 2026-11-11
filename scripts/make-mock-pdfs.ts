// Renders the mock text reports as PDFs with headless Chrome, so the PDF path
// (PDF.js text items, positions and parts) is exercised with synthetic data.
// Each non-space token is its own absolutely positioned span at column * 1ch in a
// monospace font, so getTextContent() yields one item per token, as with real reports.
//   npx tsx scripts/make-mock-pdfs.ts
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { launchChrome } from "../tests/support/chrome.js";
import { MOCK_DIR } from "../tests/support/paths.js";

const CHAR_PX = 6; // 1ch in the 10px Courier font
const LINE_PX = 11;
const PAGE_W = 1400;
const PAGE_H = 800;

// Each text page starts at a line that begins the report's page header
const PAGE_START: Record<string, RegExp> = {
  "surgicalwardlist.txt": /^South Tyneside and Sunderland/,
  "surgicalwardlistwithhx.txt": /^South Tyneside and Sunderland/,
  "surgicalreviewlist.txt": /^DATE:/,
};

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function pagesOf(text: string, start: RegExp): string[][] {
  const pages: string[][] = [];
  for (const line of text.split(/\r?\n/)) {
    if (start.test(line) || pages.length === 0) pages.push([]);
    pages[pages.length - 1].push(line);
  }
  return pages;
}

export function pageHtml(lines: string[]): string {
  const spans: string[] = [];
  lines.forEach((line, row) => {
    for (const m of line.matchAll(/\S+/g)) {
      const col = m.index ?? 0;
      spans.push(
        `<span style="left:${col * CHAR_PX}px;top:${row * LINE_PX + 8}px">${escapeHtml(m[0])}</span>`,
      );
    }
  });
  return `<div class="page">${spans.join("")}</div>`;
}

export function documentHtml(pages: string[][]): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: ${PAGE_W}px ${PAGE_H}px; margin: 0; }
html, body { margin: 0; padding: 0; }
.page { position: relative; width: ${PAGE_W}px; height: ${PAGE_H}px; overflow: hidden; break-after: page; }
.page span { position: absolute; white-space: pre; font: 10px "Courier New", Courier, monospace; color: #000; line-height: 11px; }
</style></head><body>${pages.map((p) => pageHtml(p)).join("")}</body></html>`;
}

async function main(): Promise<void> {
  const chrome = await launchChrome();
  try {
    const page = await chrome.browser.newPage();
    for (const [txt, start] of Object.entries(PAGE_START)) {
      const text = await readFile(join(MOCK_DIR, txt), "utf8");
      const pages = pagesOf(text, start);
      await page.setContent(documentHtml(pages), { waitUntil: "load" });
      const out = join(MOCK_DIR, txt.replace(/\.txt$/, ".pdf"));
      const bytes = await page.pdf({
        width: `${PAGE_W}px`,
        height: `${PAGE_H}px`,
        printBackground: false,
        margin: { top: 0, right: 0, bottom: 0, left: 0 },
        preferCSSPageSize: true,
      });
      await writeFile(out, bytes);
      console.log(
        `${txt} -> ${out.split(/[\\/]/).pop()}: ${pages.length} pages, ${bytes.length} bytes`,
      );
    }
    await page.close();
  } finally {
    await chrome.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
