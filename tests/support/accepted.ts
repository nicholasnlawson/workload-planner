// Differences between a refactored product and its legacy golden that are
// expected. Everything else must match exactly. Each entry is an intentional
// change, listed in README.md under "Differences from the legacy versions".
import type { Diff } from "./compare.js";
import type { Golden } from "./runner.js";

// Only the instrumented legacy page records these
const RAW_ONLY = /^\.(statusRaw|pdfPages)\b|^\.views\[\d+\]\.raw\b|^\.target$/;

// 1. The browser page now has the in-page confirm box the Power App uses
//    (instead of the browser's confirm())
const ASK_DIALOG =
  / ?<!-- ?POP-UP DIALOG: CONFIRM[\s\S]*?--> ?|<dialog id="askDialog" class="ask-dialog">[\s\S]*?<\/dialog> ?/g;

// 2. Reports dropped in separate batches are re-read ward lists first (as the
//    Power App always did), so the "Reports loaded" list can be reordered
const MULTI_BATCH = ["txt-batches-rl-then-wl", "txt-batches-wl-rl-hx"];
const sortReports = (html: string) =>
  html.replace(
    /(<div>Reports loaded[^<]*<\/div><ul>)(.*?)(<\/ul>)/,
    (_, a: string, items: string, b: string) =>
      a + (items.match(/<li>.*?<\/li>/g) ?? []).sort().join("") + b,
  );

// 3. The Ward directory has a "Surgical ward" tick box column (and a
//    sentence about it above the table)
const SURGICAL =
  /<th class="c-surgical">[^<]*<\/th>|<td class="chk"><input type="checkbox" data-f="surgical"[^>]*><\/td>| ?Tick <b>Surgical ward<\/b> for wards where medical boarders should be found \(patients whose consultant isn't on the Surgeon mnemonics list\)\./g;
// 4. Directorate settings: a "Directorate settings" page (tab, editor and
//    its column chooser), a line in the status box, and a note under the
//    table's key when a directorate's time cut-offs aren't the built-in ones
const DIR_SETTINGS =
  /<button type="button" data-page="settings">[^<]*<\/button>|<section id="dsetPage"[\s\S]*?<\/section>|<dialog id="dsetColDialog">[\s\S]*?<\/dialog>|<dialog id="dsetStaffDialog">[\s\S]*?<\/dialog>|<dialog id="dsetEditDialog">[\s\S]*?<\/dialog>|<dialog id="dsetSaveDialog">[\s\S]*?<\/dialog>| ?<span id="cutoffNote">[\s\S]*?<\/span>/g;
// 5. The table's key and the notes on each editor page are collapsed
//    drop-downs, set out one point per line (the key is reworded)
const KEY_NEW = /<details class="key">[\s\S]*?<\/details>/g;
const KEY_OLD =
  /<p class="legend"> (?:<b>Hx\.<\/b>|Medicines flagged as|Conditions flagged as|Sets each ward's|Surgeons and the)[\s\S]*?<\/p>/g;
const oldKeys = (html: string) => html.replace(KEY_OLD, "<KEY>");

// 6. Power App: reports are saved without names or hospital numbers, so the
//    patient details have no Patient column (a medical boarder is marked by
//    the bed, in a wider Bed column), and items are matched by bed
const deidentified = (html: string) =>
  html
    .split(/(?=<details class="detail-ward")/)
    .map((ward) =>
      ward
        .replace(
          '<col style="width:44px"><col style="width:190px">',
          `<col style="width:${ward.includes('class="boarder"') ? 190 : 44}px">`,
        )
        .replace("<th>Patient</th>", "")
        .replace(
          /(<tr class="(?:old)?"><td>[^<]*)<\/td><td>[^<]*?(?= <span class="boarder"|<\/td>)/g,
          "$1",
        )
        .replace(/(<tr class="crit-row"><td colspan=")7"/g, '$16"')
        .replace("matched by hospital number", "matched by bed")
        .replace(/(bed [^<&(]*) \([^)]*\)( &ndash;)/g, "$1$2"),
    )
    .join("");

export const withoutDirSettings = (html: string): string =>
  html.replace(
    /<div class="(?:ok|warn)">(?:Directorate settings:|No directorate settings loaded\.)[\s\S]*?<\/div>/,
    "",
  );

// 7. The controls bar has a "Copy for Workload Tracker" button
const TRACKER_BTN = / ?<button id="trackerBtn"[\s\S]*?<\/button>/g;

// 9. The Ward directory's Directorate is a drop-down of the known
//    directorates (and "No directorate") instead of a box with suggestions
const DIR_SELECT =
  /<select data-f="directorate" aria-label="Directorate">([\s\S]*?)<\/select>/g;
const dirSelectAsBox = (html: string) =>
  html.replace(
    DIR_SELECT,
    (_, opts: string) =>
      `<input data-f="directorate" value="${/<option value="([^"]*)" selected="">/.exec(opts)?.[1] ?? ""}" aria-label="Directorate" list="dirDirectorates">`,
  );
const DIR_SUGGESTIONS =
  / ?<datalist id="dirDirectorates">[\s\S]*?<\/datalist>/g;

// 8. Apostrophes in escaped text are written as &#39; (so a single quote can't
//    end a single-quoted attribute). The page shows the same text. The legacy
//    goldens hold a plain apostrophe, so the core's markup is compared with
//    the code turned back into one
export const plainApostrophes = (html: string): string =>
  html.replace(/&#39;/g, "'");

const squash = (html: string | undefined) =>
  (html ?? "").replace(/\s+/g, " ").trim();
const withoutNew = (html: string | undefined, target: string) =>
  squash(
    withoutDirSettings(squash(html))
      .replace(SURGICAL, "")
      .replace(DIR_SETTINGS, "")
      .replace(KEY_NEW, "<KEY>")
      .replace(TRACKER_BTN, "")
      .replace(target === "new-browser" ? ASK_DIALOG : /(?!)/g, "")
      .replace(DIR_SELECT, dirSelectAsBox),
  );

export function acceptedDifference(
  target: string,
  scenario: string,
  d: Diff,
  want: Golden,
  got: Golden,
): boolean {
  if (RAW_ONLY.test(d.path)) return true;
  if (d.path === ".markup")
    return (
      withoutNew(got.markup, target) ===
      squash(oldKeys(squash(want.markup)).replace(DIR_SUGGESTIONS, ""))
    );
  if (d.path === ".editors.dirEdit")
    return (
      withoutNew(got.editors?.dirEdit, target) === squash(want.editors?.dirEdit)
    );
  if (d.path === ".statusDom") {
    const status = withoutDirSettings(got.statusDom);
    return MULTI_BATCH.includes(scenario)
      ? sortReports(status) === sortReports(want.statusDom)
      : status === want.statusDom;
  }
  const view = /^\.views\[(\d+)\]\.detailDom$/.exec(d.path);
  if (view && target === "new-pcf") {
    const i = Number(view[1]);
    return (
      got.views?.[i]?.detailDom ===
      deidentified(want.views?.[i]?.detailDom ?? "")
    );
  }
  if (d.path.startsWith(".nav"))
    return (
      JSON.stringify(got.nav?.filter((n) => n.click !== "settings")) ===
      JSON.stringify(want.nav)
    );
  return false;
}
