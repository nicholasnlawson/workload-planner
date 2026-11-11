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
const squash = (html: string | undefined) =>
  (html ?? "").replace(/\s+/g, " ").trim();
const withoutNew = (html: string | undefined, target: string) =>
  squash(
    squash(html)
      .replace(SURGICAL, "")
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
    return withoutNew(got.markup, target) === squash(want.markup);
  if (d.path === ".editors.dirEdit")
    return (
      withoutNew(got.editors?.dirEdit, target) === squash(want.editors?.dirEdit)
    );
  if (MULTI_BATCH.includes(scenario) && d.path === ".statusDom")
    return sortReports(got.statusDom) === sortReports(want.statusDom);
  return false;
}
