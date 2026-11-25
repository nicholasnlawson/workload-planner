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
  /<button type="button" data-page="settings">[^<]*<\/button>|<section id="dsetPage"[\s\S]*?<\/section>|<dialog id="dsetColDialog">[\s\S]*?<\/dialog>|<dialog id="dsetStaffDialog">[\s\S]*?<\/dialog>| ?<span id="cutoffNote">[\s\S]*?<\/span>/g;
// 5. The table's key and the notes on each editor page are collapsed
//    drop-downs, set out one point per line (the key is reworded)
const KEY_NEW = /<details class="key">[\s\S]*?<\/details>/g;
const KEY_OLD =
  /<p class="legend"> (?:<b>Hx\.<\/b>|Medicines flagged as|Conditions flagged as|Sets each ward's|Surgeons and the)[\s\S]*?<\/p>/g;
const oldKeys = (html: string) => html.replace(KEY_OLD, "<KEY>");

export const withoutDirSettings = (html: string): string =>
  html.replace(
    /<div class="(?:ok|warn)">(?:Directorate settings:|No directorate settings loaded\.)[\s\S]*?<\/div>/,
    "",
  );

const squash = (html: string | undefined) =>
  (html ?? "").replace(/\s+/g, " ").trim();
const withoutNew = (html: string | undefined, target: string) =>
  squash(
    withoutDirSettings(squash(html))
      .replace(SURGICAL, "")
      .replace(DIR_SETTINGS, "")
      .replace(KEY_NEW, "<KEY>")
      .replace(target === "new-browser" ? ASK_DIALOG : /(?!)/g, ""),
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
    return withoutNew(got.markup, target) === oldKeys(squash(want.markup));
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
  if (d.path.startsWith(".nav"))
    return (
      JSON.stringify(got.nav?.filter((n) => n.click !== "settings")) ===
      JSON.stringify(want.nav)
    );
  return false;
}
