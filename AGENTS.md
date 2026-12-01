# Workload Planner – notes for agents

- One TypeScript source builds two products: the browser page (`npm run build:browser` →
  `dist/browser/Workload Planner.html`) and the Power Apps PCF control (`npm run build:pcf`).
  `npm run build` also packages the solution (`npm run build:solution`: `dotnet build -c Release` in
  pcf/WorkloadPlannerSolution). See README.md for the layout.
- `src/core` must stay free of page code (no document/window/localStorage). `src/ui` is shared by both
  products; anything product-specific goes in `src/hosts/browser` or `src/hosts/pcf` via `PlannerHost`.
- Verify: `npm run check` (typecheck, lint, format, unit tests), then `npm run build && npm run parity`
  (headless Chrome, compares both products with the legacy goldens). For report-reading changes also
  run `npm run parity:private` (real reports, prints pass/fail only).
- Behaviour is pinned to the legacy tool by `tests/golden/`. An intentional behaviour change must update
  `tests/support/accepted.ts` or the goldens and be listed in README.md "Differences". Template-literal
  whitespace in `src/core/details.ts` is part of the output; keep it.
- `scripts/check-no-network.mjs` runs before every PCF build and follows the control's imports from
  `index.ts`. Don't weaken it to get a build through – the control must only send data out via
  `saveRequest`. Browser-only code must never be imported from `src/core`, `src/ui` or `src/hosts/pcf`.
  Reports are hard-deleted by the WPExpireReports / WPDeleteReports flows (docs/SETUP.md step 4) –
  never reintroduce `RemoveIf` on WorkloadReports.
- Releases: bump the control version in `ControlManifest.Input.xml` and the solution version in
  `src/Other/Solution.xml`. The PCF built-in lists are generated from `data/*.js`.
- Lists are `ListKind`s (`dir`, `crit`, `cond`, `surg`, `dset` = directorate settings); adding one
  touches `LISTS`/`LIST_KINDS`, `ED`, both hosts' labels, `page.html`, `prepare-pcf.mjs` and
  `tests/support/lists.ts`. Time cut-offs come from `cutoffsFor` (src/core/settings.ts); the
  built-in values must keep the legacy output. Each kind (`hx`, `uq`, `q`, `pri`, `tmr`, `notRv`, `unrev`; UQ/Q/TMR
  have no cut-offs built in, and `at: []` means no time columns) is a
  `CutoffSet` `{at, unit, style}`; old files' flat fields are converted in `setDirSettings`. The
  first column of each kind keeps its legacy key (`cutoffKey` in src/core/wards.ts).
  Directorates listed on the settings page and in the Ward directory drop-down come from
  `knownDirectorates` (built-in `BUILTIN_DIRECTORATES` + Ward directory + settings);
  `NO_DIRECTORATE` wards are only in All loaded wards.
  There is one built-in staffing table (`DEFAULT_STAFF_LAYOUT`); Surgery's legacy four-column
  table is its row in `data/directorate_settings.js` (pinned by settings.test.ts).
- `check-no-network.mjs` reads `from "..."` / `import "..."` anywhere in a file as an import (the
  space is optional), so avoid the word "from" directly before a quote in strings and comments.
  It also rejects any mention of `fetch` and `context` other than `context.parameters`, even in
  comments: reword such text. It pins `pcf/WorkloadPlannerPCF/webpack.config.js` and
  `featureconfig.json` by hash (update `PINNED_BUILD` after a reviewed change) and allows only
  the manifest's current elements and five properties. Its cases are in
  tests/unit/check-no-network.test.ts.
- If `tests/fixtures/mock/` has local changes, core-parity fails against the goldens; verify in a
  scratch copy with the committed fixtures (`git archive HEAD tests/fixtures/mock`).
- New dependencies: exact versions published at least 7 days ago.
- Never commit report files (`Ward Reports/`, `tests/private/`) – they contain patient data. Only the
  synthetic fixtures in `tests/fixtures/mock/` may be committed. The GitHub repository is public.
- After changing `tests/fixtures/mock/`, regenerate the goldens with `npx tsx scripts/capture-legacy.ts`
  (needs the legacy folder, `WP_LEGACY_ROOT`); `tests/golden/META.json` records the fixture hashes.
  The parity runs feed the legacy rule for surgical wards (`withLegacySurgical` in `tests/support/lists.ts`).
- The parity tests and golden captures read the lists from `tests/fixtures/lists/` (frozen copies of
  `data/*.js`), so `data/*.js` can be edited (e.g. new surgeons) without touching the goldens. Only
  settings.test.ts reads the shipped `data/` (it pins Surgery's row). Change the frozen copies only when
  re-capturing the goldens.
- `npm run pull-lists` copies the live app's lists (WorkloadConfig exported as CSV into
  `Downloaded Power App lists (WorkloadConfig CSV)/`, git-ignored) into `data/*.js`, using
  `dataFileText` (src/core/lists.ts) – the same format the browser page saves. Reader:
  `scripts/power-app-csv.ts` (tested in tests/unit/power-app-csv.test.ts).
- The Power App pseudonymises reports before using or saving them (`deidentifyReport`; host flag
  `deidentifyReports`): identifying text is overwritten with same-length `~` so columns stay put and
  the parsers read the same values (pinned by tests/unit/deidentify.test.ts). Parser changes must keep
  that true. Patient details drop the Patient column when no patient has a name.
- `parity:private` needs the legacy captures in `tests/private/out` (git-ignored); in a scratch
  worktree, copy them in or the run fails with ENOENT.
- "Copy for Workload Tracker" (`src/core/tracker.ts`) copies patient rows for the Import sheet of the
  Surgery "Workload Tracker" spreadsheet (its Office Script reads them). It must always mask surname,
  forename, x_number, dob, age and sex (`~~~~~`) and leave notes blank, in both products, so the text is the
  same with or without `deidentifyReport` (pinned by tests/unit/tracker.test.ts). The workbook itself
  (`Workload Tracker.xlsx`, git-ignored) holds staff and patient details – never commit it.
- Rule-by-rule parser and figure tests build small synthetic reports with `tests/support/reports.ts`
  (same columns as the mock fixtures): ward-list, review-list, ward-stats, reports, matching and
  pages-util tests in `tests/unit/`.
- `parity:private` currently reports a `.statusDom` difference in all four private scenarios, both
  before and after the review-list column fix; compare captures in `tests/private/parity` before/after a
  change to tell whether it changed anything.
