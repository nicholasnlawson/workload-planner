import { STAFF_LAYOUTS } from "./constants";
import type { State } from "./types";

// Central store of everything currently loaded or typed into the page:
// - wards / reviews: patient lists and unreviewed prescription lists read from reports
// - directory / critical: the ward directory and critical medicines list
// - files / warnings: list of loaded report files and any check messages to display
// - edits / staff: numbers and names typed by hand into the table's white boxes
export function createState(): State {
  return {
    wards: new Map(),
    reviews: new Map(),
    directory: [],
    dirFile: null,
    critical: [],
    critFile: null,
    conditions: [],
    condFile: null,
    surgeons: [],
    surgMnemonics: new Set(),
    surgFile: null,
    hxWards: new Map(),
    files: [],
    warnings: [],
    edits: {},
    noRecords: 0,
    hxNoRecords: 0,
    staff: Object.fromEntries(
      Object.values(STAFF_LAYOUTS)
        .flatMap((l) => l.fields)
        .filter((f) => f[0])
        .map((f) => [f[0], "n/a"]),
    ),
  };
}

// Forgets the loaded reports (the lists and typed-in boxes are kept)
export function resetReports(s: State, warnings: string[] = []): void {
  Object.assign(s, {
    wards: new Map(),
    reviews: new Map(),
    hxWards: new Map(),
    files: [],
    warnings,
    noRecords: 0,
    hxNoRecords: 0,
  });
}
