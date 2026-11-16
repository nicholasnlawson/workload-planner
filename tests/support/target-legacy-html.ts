import {
  copyFile,
  cp,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Page } from "puppeteer-core";
import { DATA_FILE_NAMES, LEGACY_HTML, LIB_DIR, LISTS_DIR } from "./paths.js";
import type { PreparedTarget, RawView, TargetFactory } from "./target.js";

const PAGE_NAME = "Workload Planner.html";
// The last statement of the page's only script; the harness hooks go in before it
const ANCHOR = "\n      })();\n    </script>";

const INSTRUMENT = `
        const __raw = {};
        for (const id of ["status", "tableWrap", "detailWrap"]) {
          const own = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML");
          Object.defineProperty($(id), "innerHTML", {
            configurable: true,
            get() {
              return own.get.call(this);
            },
            set(v) {
              __raw[id] = String(v);
              own.set.call(this, v);
            },
          });
        }
        window.__legacy = {
          state,
          buildHTML,
          buildText,
          buildCSV,
          csvName,
          buildDetails,
          pdfPages,
          raw: __raw,
        };`;

export function instrumentLegacyHtml(html: string): string {
  const first = html.indexOf(ANCHOR);
  if (first < 0 || html.indexOf(ANCHOR, first + 1) >= 0) {
    throw new Error(
      "Legacy HTML: instrumentation anchor not found exactly once",
    );
  }
  return html.slice(0, first) + INSTRUMENT + html.slice(first);
}

interface LegacyApi {
  state: { wards: Map<string, unknown> };
  buildHTML(email: boolean): string;
  buildText(): string;
  buildCSV(): string;
  csvName(): string;
  buildDetails(): string;
  pdfPages(bytes: Uint8Array): Promise<unknown>;
  raw: Record<string, string | undefined>;
}

async function prepareLegacyHtml(): Promise<PreparedTarget> {
  const dir = await mkdtemp(join(tmpdir(), "wp-legacy-html-"));
  const html = await readFile(LEGACY_HTML, "utf8");
  await writeFile(join(dir, PAGE_NAME), instrumentLegacyHtml(html));
  for (const f of DATA_FILE_NAMES)
    await copyFile(join(LISTS_DIR, f), join(dir, f));
  await cp(LIB_DIR, join(dir, "lib"), { recursive: true });
  const url = pathToFileURL(join(dir, PAGE_NAME)).href;

  return {
    name: "legacy-html",
    rootSelector: "body",
    hasRaw: true,
    async open(page: Page) {
      await page.goto(url, { waitUntil: "load" });
      await page.waitForFunction(() =>
        Boolean((window as unknown as { __legacy?: unknown }).__legacy),
      );
    },
    busy: () => 0,
    failures: () => [],
    async rawStatus(page: Page) {
      return page.evaluate(
        () =>
          (window as unknown as { __legacy: LegacyApi }).__legacy.raw.status ??
          null,
      );
    },
    async rawView(page: Page): Promise<RawView> {
      return page.evaluate(() => {
        const L = (window as unknown as { __legacy: LegacyApi }).__legacy;
        return {
          tableHtml: L.buildHTML(false),
          emailHtml: L.buildHTML(true),
          text: L.buildText(),
          csv: L.buildCSV(),
          csvName: L.csvName(),
          details: L.buildDetails(),
          assignedMatch: {
            tableWrap:
              L.raw.tableWrap ===
              document.getElementById("tableWrap")?.innerHTML,
            detailWrap:
              L.raw.detailWrap ===
              document.getElementById("detailWrap")?.innerHTML,
          },
        };
      });
    },
    async pdfPages(page: Page, bytes: Uint8Array) {
      const base64 = Buffer.from(bytes).toString("base64");
      return page.evaluate(async (b64: string) => {
        const u8 = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        return (window as unknown as { __legacy: LegacyApi }).__legacy.pdfPages(
          u8,
        );
      }, base64);
    },
    async dispose() {
      await rm(dir, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

export const legacyHtmlTarget: TargetFactory = {
  name: "legacy-html",
  prepare: async () => prepareLegacyHtml(),
};
