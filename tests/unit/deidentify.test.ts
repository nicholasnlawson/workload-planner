// The Power App saves reports without patients' names, hospital numbers or
// other identifying details: none of them are left in the saved text, and
// the masked report reads back the same apart from them
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  buildDetails,
  createState,
  deidentifyReport,
  LIST_KINDS,
  loadList,
  parseReport,
  parseReview,
  readReportFiles,
  rebuildReports,
  ST_FILTERS,
  textPages,
  unpackPages,
  type PdfJsLike,
  type ReportDoc,
  type State,
} from "../../src/core";
import { DATA_FILES } from "../../src/hosts/browser/statusText";
import { legacySurgical, loadLists } from "../support/lists.js";
import { GOLDEN_DIR, MOCK_DIR } from "../support/paths.js";
import type { Golden } from "../support/runner.js";
import { MOCK } from "../support/scenarios.js";

interface StoredRow {
  y: number;
  parts: { x: number; s: string; w: number }[];
}
// The PDF.js text items of the mock PDFs, as recorded in the pdf-all golden
const pdfPages = (
  JSON.parse(
    readFileSync(join(GOLDEN_DIR, "legacy-html", "pdf-all.json"), "utf8"),
  ) as Golden
).pdfPages as Record<string, string[]>;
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

async function read(name: string): Promise<ReportDoc> {
  const b = readFileSync(join(MOCK_DIR, name));
  const { docs } = await readReportFiles(
    [
      {
        name,
        size: b.length,
        arrayBuffer: async () => b.buffer as ArrayBuffer,
        text: async () => b.toString("utf8"),
      },
    ],
    { pdfjs: pdfPages[name] ? fakePdfjs(pdfPages[name]) : null, user: "" },
  );
  return docs[0];
}

let s: State;
beforeAll(async () => {
  const lists = await loadLists();
  s = createState();
  for (const kind of LIST_KINDS)
    loadList(
      s,
      kind,
      kind === "dir" ? legacySurgical(lists.items.dir) : lists.items[kind],
      DATA_FILES[kind],
    );
});

const reviewPages = (d: ReportDoc) =>
  d.kind === "review" ? unpackPages(d.text) : textPages(d.text);
const codes = () => s.directory.map((d) => d.ward);

// Names, hospital numbers and birthdates on the mock reports
const identifiers = (text: string) => [
  ...new Set(
    text.match(
      /\bTEST ?USER\b|\b[A-Z][A-Za-z']+,[A-Z][A-Za-z]+\b|\bX\d{8}\b|\b\d{2}\/\d{2}\/(19|20)\d{2}\b/g,
    ) ?? [],
  ),
];

describe("de-identified reports", () => {
  for (const name of [MOCK.WL, MOCK.HX, MOCK.WL_PDF, MOCK.HX_PDF])
    it(`${name}: no identifiers, same wards and patients`, async () => {
      const d = await read(name);
      const masked = deidentifyReport(d, s.directory);
      expect(identifiers(d.text).length).toBeGreaterThan(10);
      expect(identifiers(masked.text)).toEqual([]);
      // Community pharmacy and other lines under each patient (status
      // comments are kept)
      const notStatus = masked.text
        .split("\n")
        .filter((l) => !/^\s{0,3}[A-Z]{1,5}\s+\d{2}\//.test(l));
      expect(notStatus.join("\n")).not.toMatch(/Boots|Lloyds|Nomad/);
      const want = parseReport(d.text, name, s.directory);
      for (const w of want)
        for (const p of w.patients) Object.assign(p, { name: "", mrn: "" });
      expect(parseReport(masked.text, name, s.directory)).toEqual(want);
    });

  for (const name of [MOCK.RL, MOCK.RL_PDF])
    it(`${name}: no identifiers, same items`, async () => {
      const d = await read(name);
      const masked = deidentifyReport(d, s.directory);
      expect(identifiers(d.text).length).toBeGreaterThan(10);
      expect(identifiers(masked.text)).toEqual([]);
      const want = parseReview(reviewPages(d), name, codes());
      for (const i of want.items) i.mrn = "";
      expect(parseReview(reviewPages(masked), name, codes())).toEqual(want);
    });

  it("patient details: no Patient column, items matched by bed", async () => {
    const opts = {
      openWards: new Set(["DGC30", "DGC31"]),
      statusShown: new Set(ST_FILTERS.map((f) => f[0])),
    };
    const docs = await Promise.all([MOCK.WL, MOCK.RL, MOCK.HX].map(read));
    rebuildReports(s, docs, [], false);
    const named = buildDetails(s, "Surgery", opts);
    rebuildReports(
      s,
      docs.map((d) => deidentifyReport(d, s.directory)),
      [],
      false,
    );
    const masked = buildDetails(s, "Surgery", opts);
    expect(named).toContain("<th>Patient</th>");
    expect(masked).not.toContain("<th>Patient</th>");
    expect(identifiers(masked)).toEqual([]);
    expect(masked).toContain("matched by bed");
    // The same unreviewed item counts and flags for every patient
    const cells = (html: string) =>
      [
        ...html.matchAll(
          /<td class="c">([^<]*(?:<span[^>]*>[^<]*<\/span>)?)<\/td><\/tr>|class="(crit|cond)[^"]*"/g,
        ),
      ].map((m) => m[0]);
    expect(cells(named).length).toBeGreaterThan(20);
    expect(cells(masked)).toEqual(cells(named));
  });
});
