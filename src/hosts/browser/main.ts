// =============================================================================
// PHARMACY WORKLOAD PLANNER: BROWSER VERSION
// =============================================================================
// Starts the planner in "Workload Planner.html", opened directly from a
// shared folder in Microsoft Edge or Google Chrome. Before this runs, the
// page loads from the same folder:
// 1. ward_directory.js, critical_meds.js, high_risk_conditions.js,
//    surgeon_mnemonics.js and directorate_settings.js — the lists (edited
//    on the planner's pages, which save them back into the folder).
// 2. lib/pdf.min.js & lib/pdf.worker.min.js — Mozilla's PDF.js library
//    (version 3.11.174, Apache 2.0 licence), so PDFs can be read completely
//    offline without sending any patient data over the internet.
// A data file that is missing is recorded in window.DATA_MISSING so a
// helpful error message can be shown. Reports stay on this computer.
import { LIST_KINDS, LISTS, type ListKind, type PdfJsLike } from "../../core";
import type { PlannerHost } from "../../ui/host";
import { mountPlanner } from "../../ui/app";
import { canChooseFolder, chooseFolder, saveFile } from "./saveFolder";
import { browserStatusText, DATA_FILES } from "./statusText";
import { WARD_CODES_FILE, wardCodesDocx } from "./wardCodesDocx";

type PageWindow = Window & {
  DATA_MISSING?: string[];
  pdfjsLib?: PdfJsLike;
} & Record<string, unknown>;
const win = window as unknown as PageWindow;

// Formats a list back into the exact JavaScript file format needed for
// "ward_directory.js", "critical_meds.js" etc. (one JSON entry per line)
function dataFileText(kind: ListKind, items: unknown[]): string {
  const f = LISTS[kind];
  return (
    `// ${f.title} for the Pharmacy Workload Planner.\n` +
    `// Edit it on the "${f.page}" page of Workload Planner.html. If editing by hand,\n` +
    `// keep the JSON format: double quotes, and a comma after every entry but the last.\n` +
    `window.${f.global} = {\n  "${f.key}": [\n` +
    items.map((i) => "    " + JSON.stringify(i)).join(",\n") +
    `\n  ]\n};\n`
  );
}

const saveName: Record<ListKind, string> = {
  dir: "Save ward_directory.js&hellip;",
  crit: "Save critical_meds.js&hellip;",
  cond: "Save high_risk_conditions.js&hellip;",
  surg: "Save surgeon_mnemonics.js&hellip;",
  dset: "Save directorate_settings.js&hellip;",
};
const savedAs = Object.fromEntries(
  LIST_KINDS.map((k) => [
    k,
    `once saved as <b>${DATA_FILES[k]}</b> in the Workload Planner folder, replacing the old file.`,
  ]),
) as Record<ListKind, string>;

const host: PlannerHost = {
  template: {
    saveLabel: saveName,
    savedAs,
    folderButton: (kind) =>
      `<button type="button" class="btn" data-ed-folder="${kind}" hidden>
        Change save folder&hellip;
      </button>
      `,
    stepTwoNote: "",
    reportButtons:
      '      <button id="clearBtn" class="btn">Clear reports</button>',
    afterButtons: "",
  },
  status: browserStatusText(win.DATA_MISSING || []),
  pdfjs: win.pdfjsLib || null,
  dropTarget: "document",
  printMode: "page",
  initialPage: location.hash.slice(1),
  onPage: (page) =>
    history.replaceState(
      null,
      "",
      page === "planner" ? location.pathname + location.search : "#" + page,
    ),
  user: () => "",
  reportTtlMs: null,
  withMeta: false,
  keepPdfRows: true,
  clearConfirm: null,
  async saveList(kind, items) {
    const file = DATA_FILES[kind];
    let note: { ok: boolean; text: string };
    try {
      note = await saveFile(file, dataFileText(kind, items));
    } catch (err) {
      const e = err as Error;
      return {
        ok: false,
        text:
          e.name === "AbortError"
            ? "Not saved (cancelled)."
            : e.name === "SecurityError"
              ? "Not saved: click Save again to choose the Workload Planner folder."
              : `Not saved: ${e.message}`,
      };
    }
    let warn = !note.ok,
      extra = "";
    if (kind === "dir") {
      try {
        const n = await saveFile(
          WARD_CODES_FILE,
          wardCodesDocx(items.map((r) => String(r.ward))),
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        );
        extra = n.ok
          ? ` "${WARD_CODES_FILE}" updated too.`
          : ` Also downloaded "${WARD_CODES_FILE}"; move it into the Workload Planner folder too.`;
      } catch (err) {
        warn = true;
        extra = ` But "${WARD_CODES_FILE}" wasn't updated (${(err as Error).message}); click Save again.`;
      }
    }
    return {
      ok: true,
      label: file,
      text: note.text + extra,
      cls: warn ? "warn" : "ok",
    };
  },
  chooseFolder: canChooseFolder()
    ? async () => {
        try {
          const dir = await chooseFolder();
          return {
            ok: true,
            text: `Files will be saved in the "${dir.name}" folder.`,
          };
        } catch (err) {
          const e = err as Error;
          return e.name === "AbortError"
            ? null
            : { ok: false, text: `Folder not changed: ${e.message}` };
        }
      }
    : undefined,
};

const root = document.getElementById("app") as HTMLElement;
const planner = mountPlanner(root, host);

// Saved copies from older versions, which stored the lists in the browser
try {
  localStorage.removeItem("workloadPlanner.wardDirectory");
  localStorage.removeItem("workloadPlanner.criticalMeds");
} catch (_) {
  // Storage unavailable: nothing to clear
}
// Reads the lists loaded by the script tags
for (const kind of LIST_KINDS) {
  const holder = win[LISTS[kind].global] as Record<string, unknown> | undefined;
  const list = holder && holder[LISTS[kind].key];
  if (Array.isArray(list)) planner.setList(kind, list, DATA_FILES[kind]);
}
planner.refresh();
