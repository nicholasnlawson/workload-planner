// Replays each legacy-html golden scenario through src/core (no browser)
// and checks the table, email, text, CSV, patient details and status
// strings are exactly what the legacy Workload Planner.html produced.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  buildCSV,
  buildDetails,
  buildHTML,
  buildStatus,
  buildText,
  createState,
  csvName,
  directorateOptions,
  editOf,
  LIST_KINDS,
  loadList,
  rebuildReports,
  readReportFiles,
  visibleWards,
  ST_FILTERS,
  type PdfJsLike,
  type ReportDoc,
  type State,
  type ViewOptions,
} from "../../src/core";
import {
  browserStatusText,
  DATA_FILES,
} from "../../src/hosts/browser/statusText";
import { plainApostrophes, withoutDirSettings } from "../support/accepted.js";
import { legacySurgical, loadLists, type Lists } from "../support/lists.js";
import { GOLDEN_DIR, MOCK_DIR } from "../support/paths.js";
import { LEGACY_COLUMNS, type Golden } from "../support/runner.js";
import { FROZEN_MS } from "../support/time.js";

const DIR = join(GOLDEN_DIR, "legacy-html");
const goldens: Golden[] = readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(join(DIR, f), "utf8")) as Golden);

interface StoredRow {
  y: number;
  parts: { x: number; s: string; w: number }[];
}
// Gives pdfPages() the text items PDF.js returned in the legacy page
const fakePdfjs = (pages: string[]): PdfJsLike => ({
  getDocument: () => ({
    promise: Promise.resolve({
      numPages: pages.length,
      getPage: async (n: number) => ({
        getTextContent: async () => ({
          items: (JSON.parse(pages[n - 1]) as StoredRow[]).flatMap((r) =>
            r.parts.map((q) => ({
              str: q.s,
              transform: [1, 0, 0, 1, q.x, r.y],
              width: q.w,
            })),
          ),
        }),
      }),
    }),
  }),
});

let lists: Lists;
beforeAll(async () => {
  lists = await loadLists();
});

interface Replay {
  s: State;
  openWards: Set<string>;
  statusShown: Set<string>;
}

async function replay(g: Golden): Promise<Replay> {
  const s = createState();
  for (const kind of LIST_KINDS)
    loadList(
      s,
      kind,
      kind === "dir" ? legacySurgical(lists.items.dir) : lists.items[kind],
      DATA_FILES[kind],
    );
  let docs: ReportDoc[] = [];
  const openWards = new Set<string>();
  const statusShown = new Set(ST_FILTERS.map((f) => f[0]));
  let dir = "";
  let n = 0;
  for (const step of g.steps) {
    if (step.op === "load") {
      for (const name of step.files) {
        const bytes = readFileSync(join(MOCK_DIR, name));
        const pdf = g.pdfPages?.[name];
        const { docs: added } = await readReportFiles(
          [
            {
              name,
              size: bytes.length,
              arrayBuffer: async () => bytes.buffer as ArrayBuffer,
              text: async () => bytes.toString("utf8"),
            },
          ],
          {
            pdfjs: pdf ? fakePdfjs(pdf) : null,
            user: "",
            now: () => FROZEN_MS + n++,
          },
        );
        docs = [...docs, ...added];
      }
      rebuildReports(s, docs, [], false);
      dir = directorateOptions(s)[0][0];
    } else if (step.op === "click" && step.selector === "#clearBtn") {
      docs = [];
      s.edits = {};
      rebuildReports(s, docs, [], false);
    } else if (step.op === "click" && step.selector === "#expandAll") {
      for (const w of visibleWards(s, dir))
        if (!w.closed) openWards.add(w.code);
    } else if (step.op === "select" && step.selector === "#dirSel") {
      dir = step.value;
    } else if (
      step.op === "check" &&
      step.selector.startsWith("input[data-st=")
    ) {
      const k = /data-st="([^"]+)"/.exec(step.selector)?.[1] as string;
      if (step.checked) statusShown.add(k);
      else statusShown.delete(k);
    } else if (step.op === "type") {
      const staff = /data-staff="([^"]+)"/.exec(step.selector);
      const ward = /data-ward="([^"]+)"\]\[data-key="([^"]+)"/.exec(
        step.selector,
      );
      if (staff) s.staff[staff[1]] = step.value;
      else if (ward)
        (editOf(s, ward[1]) as unknown as Record<string, string>)[ward[2]] =
          step.value;
      else throw new Error(`unhandled type step ${step.selector}`);
    }
  }
  return { s, openWards, statusShown };
}

describe("core reproduces legacy Workload Planner.html", () => {
  for (const g of goldens) {
    const columns = scenarioColumns(g.scenario);
    describe(g.scenario, () => {
      it("status box", async () => {
        if (g.statusRaw == null) return;
        const { s } = await replay(g);
        // Intentional difference: the status box lists the directorate settings
        const got = plainApostrophes(
          withoutDirSettings(buildStatus(s, browserStatusText([]), false)),
        );
        // Intentional difference: reports dropped in separate batches are now
        // always re-read ward lists first (as the Power App always did), so
        // the "Reports loaded" list can be in a different order
        if (MULTI_BATCH.includes(g.scenario))
          expect(sortReports(got)).toBe(sortReports(g.statusRaw));
        else expect(got).toBe(g.statusRaw);
      });
      for (const v of g.views ?? []) {
        it(`view ${v.dirSel} staff=${v.staff}`, async () => {
          const { s, openWards, statusShown } = await replay(g);
          const view: ViewOptions = {
            directorate: v.dirSel,
            includeStaff: v.staff,
            columns,
          };
          const raw = v.raw as Record<string, string> & {
            sameAsDom?: string[];
          };
          const same = raw.sameAsDom ?? [];
          expect(plainApostrophes(buildHTML(s, view, false))).toBe(
            same.includes("tableHtml") ? v.tableDom : raw.tableHtml,
          );
          expect(plainApostrophes(buildHTML(s, view, true))).toBe(
            raw.emailHtml,
          );
          expect(buildText(s, view)).toBe(raw.text);
          expect(buildCSV(s, view)).toBe(raw.csv);
          expect(csvName(s, view, FROZEN_MS)).toBe(raw.csvName);
          expect(
            plainApostrophes(
              buildDetails(s, v.dirSel, { openWards, statusShown }),
            ),
          ).toBe(same.includes("details") ? v.detailDom : raw.details);
        });
      }
    });
  }
});

const MULTI_BATCH = ["txt-batches-rl-then-wl", "txt-batches-wl-rl-hx"];
const sortReports = (html: string) =>
  html.replace(
    /(<div>Reports loaded:<\/div><ul>)(.*?)(<\/ul>)/,
    (_, a: string, items: string, b: string) =>
      a + (items.match(/<li>.*?<\/li>/g) ?? []).sort().join("") + b,
  );

// Column preferences each scenario set before loading (the others pin the
// legacy Boarders default, see LEGACY_COLUMNS)
function scenarioColumns(id: string): ViewOptions["columns"] {
  return id === "txt-all-columns"
    ? {
        surgery: { specialty: false, pts: false, hx18: false, medBords: false },
        general: { specialty: false, pts: false, hx18: false, medBords: true },
      }
    : LEGACY_COLUMNS;
}
