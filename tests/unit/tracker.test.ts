// "Copy for Workload Tracker": the Ward List as one row per patient for the
// tracker's Import sheet, with identifying details masked in both products
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  createState,
  deidentifyReport,
  LIST_KINDS,
  loadList,
  readReportFiles,
  rebuildReports,
  TRACKER_HEADERS,
  TRACKER_MASK,
  trackerRows,
  trackerText,
  type ReportDoc,
  type State,
} from "../../src/core";
import { DATA_FILES } from "../../src/hosts/browser/statusText";
import { loadLists } from "../support/lists.js";
import { MOCK_DIR } from "../support/paths.js";
import { MOCK } from "../support/scenarios.js";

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
    { pdfjs: null, user: "" },
  );
  return docs[0];
}

let s: State;
let raw: string;
beforeAll(async () => {
  const lists = await loadLists();
  s = createState();
  for (const kind of LIST_KINDS)
    loadList(s, kind, lists.items[kind], DATA_FILES[kind]);
  const d = await read(MOCK.WL);
  raw = d.text;
  rebuildReports(s, [d], [], false);
});

describe("copy for Workload Tracker", () => {
  it("headers, then one row per patient on the selected directorate's wards", () => {
    const rows = trackerRows(s, "Surgery");
    expect(rows[0]).toEqual(TRACKER_HEADERS);
    expect(rows.slice(1).every((r) => r.length === 14)).toBe(true);
    expect(new Set(rows.slice(1).map((r) => r[0]))).toContain("DGC30");
    expect(rows.slice(1).some((r) => r[0] === "DGB20")).toBe(false);
    expect(rows.find((r) => r[0] === "DGC30" && r[1] === "1")).toEqual([
      "DGC30",
      "1",
      ...Array(6).fill(TRACKER_MASK),
      "WALMAR",
      "27/10/2026 10:42",
      "",
      "PRC",
      "30/10/2026 11:20",
      "No queries",
    ]);
    const all = trackerRows(s, "__all").length - 1;
    expect(all).toBe(
      [...s.wards.values()].reduce((n, w) => n + w.patients.length, 0),
    );
  });

  it("no names, hospital numbers or birthdates; the Power App gives the same text", async () => {
    const text = trackerText(s, "__all");
    expect(raw).toMatch(/ATKINSON,Marjorie/);
    expect(text).not.toMatch(/ATKINSON|Marjorie|X0\d{7}|14\/03\/1948/);
    // Notes (community pharmacy etc.) are left blank
    expect(
      trackerRows(s, "__all")
        .slice(1)
        .every((r) => r[10] === ""),
    ).toBe(true);
    const masked = createState();
    for (const kind of LIST_KINDS) loadList(masked, kind, [], "");
    loadList(masked, "dir", s.directory as never, "");
    rebuildReports(
      masked,
      [deidentifyReport(await read(MOCK.WL), s.directory)],
      [],
      false,
    );
    expect(trackerText(masked, "__all")).toBe(text);
  });
});
