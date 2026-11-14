// Status box wording for the browser page, where the lists are .js files
// in the same folder as Workload Planner.html
import { esc, type ListKind, type StatusText } from "../../core";

export const DATA_FILES: Record<ListKind, string> = {
  dir: "ward_directory.js",
  crit: "critical_meds.js",
  cond: "high_risk_conditions.js",
  surg: "surgeon_mnemonics.js",
  dset: "directorate_settings.js",
};

// missing: data files the page couldn't load (window.DATA_MISSING)
export const browserStatusText = (missing: string[]): StatusText => ({
  listSource: (label) => `"${esc(label)}"`,
  // Returns a plain-English explanation when a data file failed to load
  dataProblem: (kind) => {
    const file = DATA_FILES[kind];
    return missing.includes(file)
      ? `<b>${file}</b> is missing from next to this page.`
      : `<b>${file}</b> has a mistake in it (check for a missing comma or double quote), or is empty. Fix it in a text editor, or replace it with an earlier copy.`;
  },
  reportsHeading: "Reports loaded:",
  fileMeta: () => "",
  problemPrefix: (kind) => `${DATA_FILES[kind]}: `,
});
