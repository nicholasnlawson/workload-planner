// Directorate settings: each directorate's default columns and time
// cut-offs, falling back to the Default row ("*") and then the built-in
// values (which give the legacy table unchanged).
import { describe, expect, it } from "vitest";
import { loadLists } from "../support/lists";
import { DATA_DIR } from "../support/paths";
import {
  buildDetails,
  buildHTML,
  buildText,
  BUILTIN_CUTOFFS,
  columnShown,
  createState,
  cutoffsFor,
  draftOf,
  gridLayout,
  layoutGrid,
  loadList,
  setDirSettings,
  DEFAULT_STAFF_LAYOUT,
  staffKeyFor,
  staffLayoutFor,
  staffProblem,
  statCols,
  validateDraft,
  wardStats,
  type Patient,
  type State,
} from "../../src/core";

const REPORT = new Date(2026, 9, 26, 12, 0);
const hoursAgo = (h: number) => new Date(REPORT.getTime() - h * 3600e3);
const patient = (
  bed: string,
  admittedHrsAgo: number,
  status: Patient["status"] = null,
): Patient => ({
  bed,
  mrn: "M" + bed,
  name: "TEST, " + bed,
  status,
  admitDate: "",
  admitTime: null,
  consultant: "",
  admitted: hoursAgo(admittedHrsAgo),
});

// Two wards: A1 (Medicine) and S1 (Surgery)
function state(settings: unknown[] = []): State {
  const s = createState();
  loadList(
    s,
    "dir",
    [
      { ward: "A1", display: "A1", specialty: "", directorate: "Medicine" },
      { ward: "S1", display: "S1", specialty: "", directorate: "Surgery" },
    ],
    "ward_directory.js",
  );
  loadList(s, "dset", settings, "directorate_settings.js");
  const pri = (h: number) => ({ code: "PRI", date: hoursAgo(h), comment: "" });
  for (const code of ["A1", "S1"])
    s.wards.set(code, {
      code,
      file: "wl.txt",
      withHx: false,
      reportedTotal: null,
      reportDate: REPORT,
      patients: [
        patient("1", 2),
        patient("2", 8),
        patient("3", 14),
        patient("4", 20),
        patient("5", 30),
        patient("6", 60),
        patient("7", 100, pri(30)),
        patient("8", 100, pri(60)),
        patient("9", 400, {
          code: "PRC",
          date: hoursAgo(24 * 10),
          comment: "",
        }),
      ],
    });
  return s;
}
const view = (directorate: string, columns = {}) => ({
  directorate,
  includeStaff: false,
  columns,
});

describe("directorate settings", () => {
  it("built-in cut-offs give the legacy columns", () => {
    expect(statCols(BUILTIN_CUTOFFS).map((c) => [c.key, c.text])).toEqual(
      statCols().map((c) => [c.key, c.text]),
    );
    expect(statCols().map((c) => c.text)).toEqual([
      "Hx",
      "Hx 18-24 hrs",
      "Hx 24-48 hrs",
      "Hx >48 hrs",
      "UQ",
      "Q",
      "PRI",
      "PRI >24 hrs",
      "TMR",
      "PRC",
      "Not r/v >1 week",
      "Unreviewed",
      "Unreviewed >48 hrs",
      "Unreviewed >7 days",
    ]);
    const s = state();
    const st = wardStats(s, s.wards.get("A1")!);
    expect([st.hx, st.hx18, st.hx24, st.hx48, st.pri24, st.notRv]).toEqual([
      6, 1, 1, 1, 2, 1,
    ]);
  });

  it("a directorate's own cut-offs, then the Default row's, then built-in", () => {
    const s = state([
      { directorate: "*", priHrs: 48 },
      { directorate: "Surgery", hxBands: [6, 12, 18, 24, 48], notRvDays: 14 },
    ]);
    expect(cutoffsFor(s, "Surgery")).toEqual({
      hxBands: [6, 12, 18, 24, 48],
      priHrs: 48,
      notRvDays: 14,
      unrevHrs: 48,
      unrevDays: 7,
    });
    expect(cutoffsFor(s, "Medicine")).toEqual({
      ...BUILTIN_CUTOFFS,
      priHrs: 48,
    });
    // Directorate names are matched ignoring case; All loaded wards uses
    // the Default row
    expect(cutoffsFor(s, "surgery").notRvDays).toBe(14);
    expect(cutoffsFor(s, "__all")).toEqual(cutoffsFor(s, "Medicine"));

    const st = wardStats(s, s.wards.get("S1")!, cutoffsFor(s, "Surgery"));
    expect([st.hx6, st.hx12, st.hx18, st.hx24, st.hx48]).toEqual([
      1, 1, 1, 1, 1,
    ]);
    expect(st.pri24).toBe(1);
    expect(st.notRv).toBe(0);

    const html = buildHTML(s, view("Surgery"), false);
    expect(html).toContain("<th>6&ndash;12<br>hrs</th>");
    expect(html).toContain("<th>Not r/v<br>&gt;2 weeks</th>");
    expect(html).toContain("<th>PRI<br>&gt;48 hrs</th>");
    expect(buildText(s, view("Surgery")).split("\n")[0]).toContain(
      "Hx 6-12 hrs\tHx 12-18 hrs\tHx 18-24 hrs\tHx 24-48 hrs\tHx >48 hrs",
    );
    expect(buildHTML(s, view("Medicine"), false)).not.toContain("6&ndash;12");
  });

  it("Patient details use the directorate's unreviewed items cut-off", () => {
    const s = state([{ directorate: "Medicine", unrevHrs: 72 }]);
    const opts = { openWards: new Set<string>(), statusShown: new Set(["Hx"]) };
    expect(buildDetails(s, "Medicine", opts)).toContain(
      "Unrev. items (&gt;72 hrs)",
    );
    expect(buildDetails(s, "Surgery", opts)).toContain(
      "Unrev. items (&gt;48 hrs)",
    );
  });

  it("columns: this computer, then directorate settings, then older choices, then built-in", () => {
    const s = state([
      { directorate: "*", columns: { pts: false } },
      { directorate: "Medicine", columns: { specialty: false, pts: true } },
    ]);
    const prefs = {
      general: { specialty: true, UQ: false, hx18: false },
      "dir:Medicine": { hx18: true },
    };
    const med = columnShown(s, prefs, "Medicine");
    expect(med("specialty")).toBe(false); // directorate settings beat older choices
    expect(med("pts")).toBe(true); // own row beats the Default row
    expect(med("hx18")).toBe(true); // this computer's choice for Medicine
    expect(med("UQ")).toBe(false); // older choice where settings say nothing
    expect(med("Q")).toBe(true); // built-in
    const all = columnShown(s, prefs, "__all");
    expect(all("pts")).toBe(false);
    expect(all("hx18")).toBe(false);
    expect(buildHTML(s, view("Medicine"), false)).not.toContain(
      '<th rowspan="2">Specialty</th>',
    );
  });

  it("values that can't be used are ignored and reported", () => {
    const s = createState();
    setDirSettings(
      s,
      [
        { directorate: "*", hxBands: [24, 18], priHrs: 0 },
        { directorate: "Medicine", unrevDays: 3, columns: { pts: "no" } },
        { directorate: "medicine", priHrs: 5 },
      ],
      "x",
    );
    expect(s.dirSettings).toEqual([
      { directorate: "*" },
      { directorate: "Medicine", unrevDays: 3, columns: {} },
    ]);
    expect(s.dsetProblems).toHaveLength(2);
    expect(cutoffsFor(s, "Medicine")).toEqual({
      ...BUILTIN_CUTOFFS,
      unrevDays: 3,
    });
  });

  it("the built-in staffing table survives being edited unchanged", () => {
    expect(gridLayout(layoutGrid(DEFAULT_STAFF_LAYOUT))).toEqual(
      DEFAULT_STAFF_LAYOUT,
    );
  });

  it("the shipped settings give Surgery the legacy four-column table", async () => {
    const s = state((await loadLists(DATA_DIR)).items.dset);
    expect(s.dsetProblems).toEqual([]);
    // The layout the legacy tool (and earlier copies) built in for Surgery
    expect(staffLayoutFor(s, "Surgery")).toEqual({
      perRow: 2,
      fields: [
        ["coord", "Co-ordinator"],
        ["mrPharm", "Meds Rec Pharmacist"],
        ["latePharm", "Late pharmacists"],
        ["mrTech", "Meds Rec IMM Tech"],
        ["lateCover", "Late ward cover"],
        ["mrTrainee", "Meds Rec Trainee"],
        [null, ""],
        [
          "pmLong",
          'PM long stay reviews<br><i style="font-weight:normal">[from SSEH lunch cover]</i>',
        ],
      ],
    });
    // Everything else: the single built-in table
    expect(staffLayoutFor(s, "Medicine")).toEqual(DEFAULT_STAFF_LAYOUT);
    expect(staffLayoutFor(s, "__all")).toEqual(DEFAULT_STAFF_LAYOUT);
  });

  it("staffing table: own, then Default row's, then built-in", () => {
    const grid = {
      perRow: 3,
      cells: [
        { key: "coord", label: "Lead & co-ordinator" },
        { blank: true },
        { key: "box:ward-cover", label: "Ward cover", note: "until 5pm" },
      ],
    };
    const s = state([{ directorate: "Medicine", staff: grid }]);
    s.staff.coord = "Sam";
    const staffView = (d: string) => ({ ...view(d), includeStaff: true });
    const html = buildHTML(s, staffView("Medicine"), true);
    expect(html).toContain(">Lead &amp; co-ordinator</th>");
    expect(html).toContain(
      'Ward cover<br><i style="font-weight:normal">until 5pm</i></th>',
    );
    expect(html).toContain("background:#808080;");
    expect(html).toContain(">Sam</td>");
    // A new box starts as n/a, like the built-in ones
    expect(buildText(s, staffView("Medicine")).split("\n").slice(0, 2)).toEqual(
      ["Lead & co-ordinator\tSam", "Ward cover until 5pm\tn/a"],
    );
    // Surgery has no table of its own and the Default row none: built-in
    expect(staffLayoutFor(s, "Surgery")).toEqual(DEFAULT_STAFF_LAYOUT);
    // A Default row table is used wherever a directorate has none
    const s2 = state([{ directorate: "*", staff: grid }]);
    expect(staffLayoutFor(s2, "Surgery")).toEqual(gridLayout(grid));
    expect(staffLayoutFor(s2, "__all")).toEqual(gridLayout(grid));
  });

  it("staffing tables that can't be used are ignored and reported", () => {
    expect(
      staffProblem({ perRow: 5, cells: [{ key: "a", label: "A" }] }),
    ).not.toBe("");
    expect(staffProblem({ perRow: 2, cells: [{ blank: true }] })).not.toBe("");
    expect(
      staffProblem({
        perRow: 2,
        cells: [
          { key: "a", label: "A" },
          { key: "a", label: "B" },
        ],
      }),
    ).not.toBe("");
    expect(
      staffProblem({ perRow: 2, cells: [{ key: "a", label: " " }] }),
    ).not.toBe("");
    const s = createState();
    setDirSettings(
      s,
      [{ directorate: "Medicine", staff: { perRow: 0, cells: [] } }],
      "x",
    );
    expect(s.dirSettings).toEqual([{ directorate: "Medicine" }]);
    expect(s.dsetProblems?.[0]).toMatch(/staffing table/);
    expect(staffKeyFor("  Late Ward Cover! ")).toBe("box:late-ward-cover");
  });

  it("the editor keeps the Default row first and checks the boxes", () => {
    const s = state([
      { directorate: "Surgery", hxBands: [12, 24] },
      { directorate: "*", priHrs: 36 },
    ]);
    const draft = draftOf(s, "dset");
    expect(draft.map((r) => [r.directorate, r._fixed ?? false])).toEqual([
      ["*", true],
      ["Surgery", false],
    ]);
    expect(draft[1].hxBands).toBe("12, 24");

    const rows = [
      ...draft,
      { directorate: "Medicine", hxBands: "6 12, 48", unrevDays: " 3 " },
      {
        directorate: "Emergency Care",
        columns: { pts: false },
        staff: {
          perRow: 1,
          cells: [{ key: "coord", label: "Lead", note: "" }],
        },
      },
    ];
    const ok = validateDraft("dset", rows, []);
    expect(ok.errors).toEqual([]);
    expect(ok.items).toEqual([
      { directorate: "*", priHrs: 36 },
      {
        directorate: "Emergency Care",
        columns: { pts: false },
        staff: { perRow: 1, cells: [{ key: "coord", label: "Lead" }] },
      },
      { directorate: "Medicine", hxBands: [6, 12, 48], unrevDays: 3 },
      { directorate: "Surgery", hxBands: [12, 24] },
    ]);

    const bad = validateDraft(
      "dset",
      [
        draft[0],
        { directorate: "A", hxBands: "24, 18" },
        { directorate: "B", hxBands: "1.5" },
        { directorate: "C", notRvDays: "0" },
        { directorate: "D" },
        { directorate: "d" },
        { directorate: "*" },
        { directorate: "", priHrs: "4" },
      ],
      [],
    );
    expect(bad.errors).toHaveLength(6);
    expect([...bad.bad]).toEqual([1, 2, 3, 5, 6, 7]);
  });
});
