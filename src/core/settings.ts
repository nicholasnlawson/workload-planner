// =====================================================================
// DIRECTORATE SETTINGS (DEFAULT COLUMNS AND TIME CUT-OFFS)
// =====================================================================
// Each directorate can have its own default columns for the workload
// table and its own time cut-offs (the Hx time bands, PRI >24 hrs,
// Not r/v >1 week, and the two Unreviewed items age columns). The entry
// for directorate "*" is the default: it is used for every directorate
// without its own entry, for anything left blank in a directorate's
// entry, and for All loaded wards / Not in directory (whose wards can
// come from several directorates). Anything the default leaves blank
// uses the built-in value, which is what the planner has always used.
import type {
  Cutoffs,
  DirSettings,
  StaffCell,
  StaffGrid,
  State,
} from "./types";
import { clean } from "./util";

export const DEFAULT_DIRECTORATE = "*";
export const BUILTIN_CUTOFFS: Cutoffs = {
  hxBands: [18, 24, 48],
  priHrs: 24,
  notRvDays: 7,
  unrevHrs: 48,
  unrevDays: 7,
};
export const MAX_HX_BANDS = 8;
// The single-number cut-offs, with the unit each is given in
export const CUTOFF_FIELDS: [Exclude<keyof Cutoffs, "hxBands">, string][] = [
  ["priHrs", "hrs"],
  ["notRvDays", "days"],
  ["unrevHrs", "hrs"],
  ["unrevDays", "days"],
];

const isWhole = (n: unknown): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 9999;

// Problem with a list of Hx band starts, or "" if it can be used
export function bandsProblem(b: unknown): string {
  if (!Array.isArray(b) || !b.length) return "give at least one number";
  if (b.length > MAX_HX_BANDS) return `give at most ${MAX_HX_BANDS} numbers`;
  if (!b.every(isWhole)) return "use whole numbers of hours";
  if (b.some((h, i) => i && h <= b[i - 1]))
    return "put the numbers in increasing order, each once";
  return "";
}
// Problem with a single cut-off, or "" if it can be used
export const cutoffProblem = (n: unknown): string =>
  isWhole(n) && n > 0 ? "" : "use a whole number above 0";

// Staffing table limits
export const MAX_STAFF_PER_ROW = 4;
export const MAX_STAFF_CELLS = 40;
const KEY_RE = /^[A-Za-z0-9:_-]+$/;
// Problem with a staffing table, or "" if it can be used
export function staffProblem(g: unknown): string {
  const grid = (g && typeof g === "object" ? g : {}) as Partial<StaffGrid>;
  const n = grid.perRow;
  if (!isWhole(n) || n < 1 || n > MAX_STAFF_PER_ROW)
    return `boxes per row must be 1 to ${MAX_STAFF_PER_ROW}`;
  const cells = grid.cells;
  if (!Array.isArray(cells) || !cells.length) return "it has no boxes";
  if (cells.length > MAX_STAFF_CELLS)
    return `it has more than ${MAX_STAFF_CELLS} cells`;
  const keys = new Set<string>();
  for (const c of cells as StaffCell[]) {
    if (c && c.blank === true) continue;
    if (!c || !clean(c.label)) return "a box has no label";
    if (typeof c.key !== "string" || !KEY_RE.test(c.key))
      return `box "${clean(c.label)}" has no usable key`;
    if (keys.has(c.key)) return `two boxes are both "${c.key}"`;
    keys.add(c.key);
  }
  if ((cells as StaffCell[]).every((c) => c.blank)) return "it has no boxes";
  return "";
}
// Just the parts of each cell that are used
export const cleanStaff = (g: StaffGrid): StaffGrid => ({
  perRow: g.perRow,
  cells: g.cells.map((c) =>
    c.blank
      ? { blank: true }
      : {
          key: c.key,
          label: clean(c.label),
          ...(clean(c.note) ? { note: clean(c.note) } : {}),
        },
  ),
});
// Key for a new box: from its label, so boxes with the same label in
// different directorates share their typed text
export const staffKeyFor = (label: string): string =>
  "box:" +
  (clean(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "box");

// The selected directorate's own staffing table, else the Default
// row's (undefined: the built-in table)
export function staffGridFor(s: State, sel: string): StaffGrid | undefined {
  const { def, own } = entries(s, sel);
  return own?.staff ?? def?.staff;
}

// "18, 24, 48" (commas or spaces) as numbers; null if any part isn't a
// whole number
export function parseBands(text: unknown): number[] | null {
  const parts = clean(text)
    .split(/[\s,;]+/)
    .filter(Boolean);
  return parts.every((p) => /^\d+$/.test(p)) ? parts.map(Number) : null;
}

// Reads the directorate settings list into the planner. Values that
// can't be used are left out (so the default is used instead) and
// listed in dsetProblems.
export function setDirSettings(
  s: State,
  list: unknown[] | null | undefined,
  label: string | null,
): void {
  const problems: string[] = [];
  const seen = new Set<string>();
  s.dirSettings = (list || []).flatMap((x) => {
    const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const directorate = clean(r.directorate);
    const key = directorate.toLowerCase();
    if (!directorate || seen.has(key)) return [];
    seen.add(key);
    const name = directorate === DEFAULT_DIRECTORATE ? "Default" : directorate;
    const out: DirSettings = { directorate };
    if (r.hxBands !== undefined) {
      const p = bandsProblem(r.hxBands);
      if (p)
        problems.push(
          `${name}: Hx time bands ${JSON.stringify(r.hxBands)} not understood (${p}), so ignored.`,
        );
      else out.hxBands = [...(r.hxBands as number[])];
    }
    for (const [f] of CUTOFF_FIELDS) {
      if (r[f] === undefined) continue;
      if (cutoffProblem(r[f]))
        problems.push(
          `${name}: ${f} ${JSON.stringify(r[f])} not understood, so ignored.`,
        );
      else out[f] = r[f] as number;
    }
    if (r.staff !== undefined) {
      const p = staffProblem(r.staff);
      if (p)
        problems.push(
          `${name}: staffing table not understood (${p}), so ignored.`,
        );
      else out.staff = cleanStaff(r.staff as StaffGrid);
    }
    if (r.columns && typeof r.columns === "object" && !Array.isArray(r.columns))
      out.columns = Object.fromEntries(
        Object.entries(r.columns).filter(([, v]) => typeof v === "boolean"),
      );
    return [out];
  });
  s.dsetProblems = problems;
  s.dsetFile = label;
}

const entryFor = (s: State, directorate: string) =>
  s.dirSettings.find(
    (d) => d.directorate.toLowerCase() === directorate.toLowerCase(),
  );
// The default entry, and the selected directorate's own entry (none for
// All loaded wards / Not in directory)
function entries(s: State, sel: string) {
  const own =
    sel === "__all" || sel === "__none" || sel === DEFAULT_DIRECTORATE
      ? undefined
      : entryFor(s, sel);
  return { def: entryFor(s, DEFAULT_DIRECTORATE), own };
}

// Time cut-offs for the directorate drop-down value
export function cutoffsFor(s: State, sel: string): Cutoffs {
  const { def, own } = entries(s, sel);
  const pick = <K extends keyof Cutoffs>(k: K): Cutoffs[K] =>
    (own?.[k] ?? def?.[k] ?? BUILTIN_CUTOFFS[k]) as Cutoffs[K];
  return {
    hxBands: pick("hxBands"),
    priHrs: pick("priHrs"),
    notRvDays: pick("notRvDays"),
    unrevHrs: pick("unrevHrs"),
    unrevDays: pick("unrevDays"),
  };
}

// Sentence (HTML) under the table's key when the selected directorate's
// cut-offs aren't the built-in ones described there ("" otherwise)
export function cutoffNote(s: State, sel: string): string {
  const c = cutoffsFor(s, sel);
  if (JSON.stringify(c) === JSON.stringify(BUILTIN_CUTOFFS)) return "";
  return (
    `<b>Time cut-offs here</b> (set on the Directorate settings page): Hx time bands starting at ${c.hxBands.join(", ")} hrs, ` +
    `PRI &gt;${c.priHrs} hrs, Not r/v &gt;${c.notRvDays} days, ` +
    `Unreviewed items &gt;${c.unrevHrs} hrs and &gt;${c.unrevDays} days.`
  );
}

// Columns shown or hidden for everyone in the directorate (its own
// choices, then the default's); columns not listed use the built-in
// defaults
export function columnDefaultsFor(
  s: State,
  sel: string,
): Record<string, boolean> {
  const { def, own } = entries(s, sel);
  return { ...def?.columns, ...own?.columns };
}
