// The Power App leaves patient names out of the reports it saves in
// SharePoint: ward lists show the bed instead, review lists drop the name
// column, and everything else reads exactly as before
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  createState,
  parseReport,
  reviewPagesWithoutNames,
  readReportFiles,
  rebuildReports,
  wardListWithoutNames,
  withoutPatientNames,
  type ReportDoc,
  type State,
} from "../../src/core";
import { readSharedReports, reportRows } from "../../src/hosts/pcf/sharepoint";
import { MOCK_DIR } from "../support/paths.js";
import { MOCK } from "../support/scenarios.js";
import { FROZEN_MS } from "../support/time.js";

async function upload(): Promise<ReportDoc[]> {
  const files = [MOCK.WL, MOCK.RL, MOCK.HX].map((name) => {
    const b = readFileSync(join(MOCK_DIR, name));
    return {
      name,
      size: b.length,
      arrayBuffer: async () => b.buffer as ArrayBuffer,
      text: async () => b.toString("utf8"),
    };
  });
  return (
    await readReportFiles(files, {
      pdfjs: null,
      user: "",
      now: () => FROZEN_MS,
    })
  ).docs;
}
const names = (docs: ReportDoc[]) =>
  docs
    .filter((d) => d.kind === "ward")
    .flatMap((d) => parseReport(d.text, d.name, []))
    .flatMap((w) => w.patients.map((p) => p.name));
const built = (docs: ReportDoc[]): State => {
  const s = createState();
  rebuildReports(s, docs, [], false);
  return s;
};
const plain = (s: State) =>
  JSON.parse(
    JSON.stringify({
      wards: [...s.wards],
      hxWards: [...s.hxWards],
      reviews: [...s.reviews],
      warnings: s.warnings,
      problems: s.problems,
    }),
  );

describe("patient names", () => {
  it("are not saved in SharePoint", async () => {
    const docs = await upload();
    const all = names(docs);
    expect(all.length).toBeGreaterThan(20);
    const saved = JSON.stringify(reportRows(docs.map(withoutPatientNames)));
    for (const n of all) {
      const surname = n.split(",")[0];
      expect(saved).not.toContain(n);
      expect(saved.toUpperCase()).not.toContain(n.toUpperCase());
      expect(saved).not.toMatch(new RegExp(`\\b${surname},`, "i"));
    }
  });

  it("are replaced by the bed, and the reports read the same otherwise", async () => {
    const docs = await upload();
    const anon = docs.map(withoutPatientNames);
    const want = plain(built(docs));
    for (const [, w] of [...want.wards, ...want.hxWards])
      for (const p of w.patients) p.name = `Bed ${p.bed}`;
    expect(plain(built(anon))).toEqual(want);
    expect(names(anon).every((n) => /^Bed \S+$/.test(n))).toBe(true);
  });

  it("are taken out again when reading reports saved with them", async () => {
    const docs = await upload();
    const rows = reportRows(docs).map((r) => ({
      ...r,
      UploadedAt: "2026-11-23T08:00:00Z",
    }));
    const read = readSharedReports(JSON.stringify(rows)).docs as ReportDoc[];
    expect(read.map((d) => d.text)).toEqual(
      docs.map((d) => withoutPatientNames(d).text),
    );
    // Taking them out twice changes nothing
    expect(read.map((d) => withoutPatientNames(d).text)).toEqual(
      read.map((d) => d.text),
    );
  });
});

describe("rows the parsers can't read", () => {
  it("drops names on ward rows without an admission date", () => {
    const text = [
      " 7         BELL,Mavis                     X06005027      14/02/1974",
      " 8         SMITH,John Paul",
    ].join("\n");
    const out = wardListWithoutNames(text);
    expect(out).not.toMatch(/BELL|SMITH/);
    expect(out).toContain("X06005027");
    expect(out).toMatch(/^ 7 +Bed 7/);
  });
  it("keeps only the unit number when it's joined to the name", () => {
    const page = [
      {
        y: 0,
        parts: [
          { x: 0, s: "Patients", w: 1 },
          { x: 189, s: "Location", w: 1 },
          { x: 252, s: "Medication", w: 1 },
        ],
      },
      {
        y: 10,
        parts: [
          { x: 0, s: "X06009010 BELL,MOHAMMED", w: 1 },
          { x: 189, s: "DGD46-10", w: 1 },
          { x: 252, s: "Lactulose", w: 1 },
          { x: 769, s: "02/11/26-0444", w: 1 },
        ],
      },
    ];
    const [out] = reviewPagesWithoutNames([page]);
    expect(JSON.stringify(out)).not.toContain("BELL");
    expect(out[1].parts.map((q) => q.s)).toEqual([
      "X06009010",
      "DGD46-10",
      "Lactulose",
      "02/11/26-0444",
    ]);
  });
});
