// The Power App's shared reports: duplicated SharePoint rows are read once,
// and only the most recent upload of each kind of report is used
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  latestOfEachKind,
  readReportFiles,
  type ReportDoc,
} from "../../src/core";
import { readSharedReports, reportRows } from "../../src/hosts/pcf/sharepoint";
import { MOCK_DIR } from "../support/paths.js";
import { MOCK } from "../support/scenarios.js";

async function upload(at: number): Promise<ReportDoc[]> {
  const files = [MOCK.WL, MOCK.RL, MOCK.HX].map((name) => {
    const b = readFileSync(join(MOCK_DIR, name));
    return {
      name,
      size: b.length,
      arrayBuffer: async () => b.buffer as ArrayBuffer,
      text: async () => b.toString("utf8"),
    };
  });
  let n = 0;
  return (
    await readReportFiles(files, { pdfjs: null, user: "", now: () => at + n++ })
  ).docs;
}

describe("shared reports", () => {
  it("reads a report saved twice in SharePoint once", async () => {
    const rows = reportRows(await upload(1e12)).map((r) => ({
      ...r,
      UploadedAt: "2026-11-23T08:00:00Z",
    }));
    const once = readSharedReports(JSON.stringify(rows)).docs;
    const twice = readSharedReports(JSON.stringify([...rows, ...rows])).docs;
    expect(twice).toEqual(once);
  });

  it("uses the latest ward list, ward list with history and review list", async () => {
    const morning = await upload(1e12);
    const later = await upload(1e12 + 3600e3);
    const used = latestOfEachKind([...morning, ...later]);
    expect(used.map((d) => d.key)).toEqual(later.map((d) => d.key));
    // A kind not uploaded again keeps its earlier upload
    const hx = morning.find((d) => d.name === MOCK.HX) as ReportDoc;
    const noHx = later.filter((d) => d.name !== MOCK.HX);
    expect(
      latestOfEachKind([...morning, ...noHx])
        .map((d) => d.name)
        .sort(),
    ).toEqual([...noHx, hx].map((d) => d.name).sort());
  });
});
