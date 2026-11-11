// =====================================================================
// CONSTANTS AND SETTINGS
// =====================================================================
// The fixed settings used across the tool:
// - Which patient status codes count as "recognised" (anything else is
//   counted as needing a medicines history, "Hx").
// - The pastel background colours used to highlight each pharmacist's
//   allocated wards in the AM/PM columns.
// - The staffing table fields for Surgery vs all other directorates.
import type { ListKind } from "./types";

// Recognised pharmacy review status codes printed on Ward List reports
export const VALID = ["UQ", "Q", "PRI", "TMR", "PRC"];
// Number of milliseconds in 7 days (used to spot reviews or prescriptions over 1 week old)
export const WEEK_MS = 7 * 24 * 3600 * 1000;
export const DAY_MS = 24 * 3600 * 1000;
// Pastel colours assigned automatically to pharmacist names in the AM / PM columns
export const PALETTE = [
  "#d5e8d4",
  "#fff2cc",
  "#f8d9c4",
  "#e1dcf5",
  "#dae8fc",
  "#f5d0e0",
  "#d0f0ef",
  "#e6e6e6",
  "#fde3b6",
  "#cfe2c3",
];

export type LayoutName = "surgery" | "general";
export interface StaffLayout {
  perRow: number;
  fields: [string | null, string][];
}
// Staffing box layouts shown above the workload table when "Include staffing
// & pharmacist allocation" is ticked. Directorates listed in SURGERY_DIRECTORATES
// use the two-column "surgery" layout; all others (including "All loaded wards")
// use the single-column "general" layout. Fields with the same key (e.g. "coord")
// keep their typed text when switching between layouts.
export const SURGERY_DIRECTORATES = ["surgery"];
// Surgical wards (where medical boarders are found) are ticked on the Ward
// directory page. A ward directory saved before that tick box existed has
// no "surgical" values: then wards in SURGERY_DIRECTORATES and the ward
// codes below count as surgical.
export const DEFAULT_SURGICAL_WARDS = ["STWARD1", "STSURGIP"];
export const STAFF_LAYOUTS: Record<LayoutName, StaffLayout> = {
  surgery: {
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
  },
  general: {
    perRow: 1,
    fields: [
      ["coord", "Coordinator:"],
      ["helpPharm", "Help Pharmacist:"],
      ["mrTechnician", "Meds Rec Technician:"],
      ["latePharm", "Late Pharmacists:"],
    ],
  },
};

// The four editable lists. Each list's data has the same shape wherever it
// is kept (a .js file next to the HTML page, or the WorkloadConfig
// SharePoint list in the Power App):
//   WARD_DIRECTORY = { "wards": [ {ward, display, specialty, directorate, partOf?, surgical?}, ... ] };
//   CRITICAL_MEDS  = { "medications": [ {name, aliases: [...], exceptions?: [...]}, ... ] };
//   HIGH_RISK_CONDITIONS = { "conditions": [ {name, aliases: [...], exceptions?: [...]}, ... ] };
//   SURGEON_MNEMONICS = { "surgeons": [ {name, specialty, mnemonic}, ... ] };
export const LISTS: Record<
  ListKind,
  { key: string; global: string; title: string; page: string }
> = {
  dir: {
    key: "wards",
    global: "WARD_DIRECTORY",
    title: "Ward directory",
    page: "Ward directory",
  },
  crit: {
    key: "medications",
    global: "CRITICAL_MEDS",
    title: "Critical medicines list",
    page: "Critical medicines",
  },
  cond: {
    key: "conditions",
    global: "HIGH_RISK_CONDITIONS",
    title: "High-risk conditions list",
    page: "High-risk conditions",
  },
  surg: {
    key: "surgeons",
    global: "SURGEON_MNEMONICS",
    title: "Surgeon mnemonics list",
    page: "Surgeon mnemonics",
  },
};
export const LIST_KINDS: ListKind[] = ["dir", "crit", "cond", "surg"];

// Order types for EMR reports ("Copy order types" button)
export const ORDER_TYPES = ["SCH", "PRN", "ONE", "STA"];

// Status filter for Patient details: recognised codes, Hx required
// (no status) and Other (unrecognised status)
export const ST_FILTERS: [string, string][] = [
  ...VALID.map((c): [string, string] => [c, c]),
  ["Hx", "Hx required"],
  ["Other", "Other"],
];

export const PAGES = [
  "planner",
  "directory",
  "medicines",
  "conditions",
  "surgeons",
];
