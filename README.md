# Pharmacy Workload Planner

Builds the daily directorate workload table from Pharmacy **Ward List** and
**Review List** reports, flags critical medicines and high-risk conditions for
patients needing a medicines history, and finds medical boarders on surgical
wards.

One source, two products:

| Product                                      | Built with                                                                           | Output                                                                |
| -------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Browser version, opened from a shared folder | `npm run build:browser`                                                              | `dist/browser/` (`Workload Planner.html` + `lib/` + list files)       |
| Power Apps / Teams code component            | `npm run build` (or `npm run build:pcf` for just the control bundle) | `pcf/WorkloadPlannerSolution/bin/Release/WorkloadPlannerSolution.zip` |

User guides: `docs/How to use the Workload Planner.md`,
`docs/Workload Planner - User Guide.txt`. Power App setup: `docs/SETUP.md`.

## How the code is organised

```
src/
  core/            the logic, with no page code (testable on its own)
    wardList.ts      reading Ward List reports (incl. ward list with history)
    reviewList.ts    reading Review List reports (unreviewed prescriptions)
    pages.ts         PDF/text page handling (PDF.js rows <-> fixed-width text)
    lists.ts         the lists; critical medicine and high-risk condition matching
    settings.ts      directorate settings: default columns and time cut-offs
    reports.ts       loading reports, newest-report rules, re-reading stored reports
    wards.ts         workload statistics, combined wards, directorates, boarders
    table.ts         the workload table (screen, email, text, CSV)
    details.ts       the patient details section
    status.ts        the status box and its checks
    editors.ts       list editor fields and the checks made before saving
  ui/              the page shared by both products (template, buttons, editors)
    host.ts          what each product must provide (PlannerHost)
  hosts/browser/   browser version: loads the .js lists, saves into the folder
  hosts/pcf/       Power App: SharePoint round trip, built-in lists
  styles/planner.css
data/              the lists and directorate settings (the browser version's files; the Power App's built-in copies)
lib/               PDF.js 3.11.174 (pinned by checksum)
pcf/               the PCF project and the solution that packages it
scripts/           build, network check, legacy capture and parity scripts
tests/             unit tests, synthetic fixtures, legacy goldens, test harness
```

A change to `src/core` or `src/ui` changes **both** products. Product-specific
behaviour lives only in `src/hosts/*`, passed to the page through `PlannerHost`.

## Commands

```bash
npm ci                                  # once (root tooling)
npm ci --prefix pcf/WorkloadPlannerPCF  # once (Power Apps tooling)

npm run check        # typecheck, lint, format check, unit tests
npm run build        # browser version + PCF control (development build)
npm run parity       # runs both built products in headless Chrome and compares
                     # them with the legacy goldens (needs Chrome)
```

`npm run parity:private` does the same with real reports from
`WP_PRIVATE_REPORTS` (default: the legacy repo's `Ward Reports/Examples`),
printing pass/fail only. Use it before releasing a change to report reading.

### Releasing

- Browser: `npm run build:browser`, then copy **only** `dist/browser/Workload Planner.html`
  (and `lib/` if it changed) into the shared folder. Don't copy the list files
  over the live ones: they hold everyone's saved edits. The exception is a
  list file the shared folder doesn't have yet: copy `directorate_settings.js`
  in once (without it the built-in columns and cut-offs are used and the
  status box's Logs say the file is missing).
- Power App: bump `version` in `pcf/WorkloadPlannerPCF/WorkloadPlanner/ControlManifest.Input.xml`
  and `<Version>` in `pcf/WorkloadPlannerSolution/src/Other/Solution.xml`, then
  follow `docs/SETUP.md` step 1.
- The Power App's built-in lists are generated from `data/*.js` on every build
  (`scripts/prepare-pcf.mjs`), so update `data/` when the shared folder's lists change.
- Before changing the code, copy the lists edited in the live Power App into `data/`:
  in SharePoint open **WorkloadConfig** → **Export** → **Export to CSV**, put the file in
  `Downloaded Power App lists (WorkloadConfig CSV)/`, run `npm run pull-lists`
  (`npm run pull-lists -- --dry-run` to preview) and check `git diff data/`. Lists never saved in the app
  are left alone, and nothing is written unless the whole CSV reads correctly.
  The CSVs are git-ignored.

## Tests

- `tests/unit/core-parity.test.ts` replays each scenario through `src/core` and
  checks every table, email, text, CSV, patient details and status string is
  exactly what the legacy `Workload Planner.html` produced.
- `npm run parity` checks the built page and control end to end (markup,
  clipboard, editors, navigation) against the legacy goldens.
- `tests/unit/check-no-network.test.ts` checks the network guard still catches problems.
- Goldens (`tests/golden/`) were captured from the legacy tool with
  `npm run capture:legacy` (see `tests/golden/META.json` for the legacy commit).
  Fixtures in `tests/fixtures/mock/` are synthetic.

## Differences from the legacy versions

The refactor keeps behaviour identical except:

1. Browser version: confirmation boxes (delete a row, discard changes) use the
   in-page box the Power App already used, instead of the browser's `confirm()`.
2. Browser version: reports are re-read together each time files are added
   (ward lists first, then review lists), as the Power App already did. The
   table is the same; when files are dropped in separate batches, the "Reports
   loaded" list in the status box may be in a different order, and "couldn't
   read this file" warnings from an earlier drop are replaced by those of the
   latest one.
3. Browser version: if copying to the clipboard fails, the fallback copy method
   is the Power App's (which also keeps Windows line breaks for the EMR).
4. Power App: the built-in lists now come from `data/` (the current lists,
   including recent surgeon mnemonics changes) instead of a hand-made copy.
5. Both versions: the controls bar (Directorate, staffing tick box, Columns,
   Copy) stays hidden until reports are loaded; the legacy versions showed it
   with an empty Directorate box. Boarders values are centred in their cells.
6. Both versions: medical boarders are found on wards ticked **Surgical ward**
   on the Ward directory page (a new `surgical` field in the ward directory)
   instead of on every ward in the Surgery directorate. A directory saved
   without the field treats Surgery wards, STWARD1 and STSURGIP as surgical.
   The Boarders column is shown by default wherever a surgical ward is shown
   (e.g. STDH, All loaded wards), not just for Surgery. The parity tests pin
   the old column default (`LEGACY_COLUMNS` in `tests/support/runner.ts`) and
   accept the new directory column (`tests/support/accepted.ts`).
7. Both versions: a **Directorate settings** page (`directorate_settings.js` /
   WorkloadConfig `dset`) sets each directorate's default columns, time
   cut-offs (Hx time bands, UQ, Q, PRI, TMR, Not r/v, Unreviewed items ages;
   any kind may have none) and staffing table layout (`staff`: boxes per row
   and an ordered list of labelled boxes and grey blank cells; a box's `key`
   is where its typed text is kept), with a Default row (`"*"`) that also
   covers All loaded wards and Not in directory.
   Without a staffing table the single built-in (two-column) table is used.
   Surgery's four-column table is no longer built in: it ships as the
   Surgery row of `data/directorate_settings.js`, so without that file (or
   with a saved `dset` that has no Surgery table) Surgery shows the
   two-column table.
   The shipped settings are the built-in values, so the table is unchanged
   until they are edited. "Columns..." choices are now kept per directorate
   (`"dir:<directorate>"` in local storage); older per-layout choices still
   apply where the directorate settings don't set a column, and "Reset to
   defaults" clears them. The status box gains a Directorate settings line,
   and the table's key a note when the cut-offs differ from the built-in
   ones. `tests/support/accepted.ts` accepts the new page, tab, status line
   and note.
8. Power App: only the most recent upload of each kind of report (ward list,
   ward list with history, review list) is used, so reports uploaded earlier
   in the 12 hours drop out once newer ones are uploaded. A report whose
   SharePoint rows were saved twice is read once (it used to be read twice,
   doubling every count). Printing puts a copy of the ward lists in the
   app's own page instead of a separate frame, which printed blank.
9. Both versions: reports that can't be read or used are explained in a red,
   collapsed "Errors" list above the Logs (instead of in the Check list): files that aren't
   reports (with the headings that were missing, or "no readable text" for
   scanned PDFs), files over 20 MB and other file types (previously skipped
   silently), review lists whose column headings weren't found (previously
   dropped silently), review lists and ward lists with history not used
   because they weren't run within 1 hr of the ward list, review lists whose
   locations match no ward, and unexpected errors while loading. The drop
   box says "Reading N files…" while files are read. In the Power App, the
   Logs list earlier uploads replaced by newer ones.
10. Both versions: the key under the workload table ("Key to the columns") and
    the notes on each editor page (Ward directory, Critical medicines,
    High-risk conditions, Surgeon mnemonics, Directorate settings) are
    collapsed drop-downs, set out one point per line; the key is reworded.
11. Power App: reports are pseudonymised before they are used or saved in
    SharePoint (`deidentifyReport`, src/core/reports.ts): patients' names,
    hospital numbers, birthdates, ages, sex, the lines under each patient
    (community pharmacy etc.) and the EMR user are overwritten with `~`,
    keeping every column in place so the reports read back the same. The
    Patient details have no Patient column (a medical boarder is marked by
    the bed) and unreviewed items are matched by bed. The browser version
    is unchanged. Pinned by `tests/unit/deidentify.test.ts`; the parity
    tests accept it (`tests/support/accepted.ts`).
12. Both versions: a **Copy for Workload Tracker** button in the controls bar
    copies the selected directorate's ward lists as one row per patient
    (tab-separated, headers first) for cell A1 of the Import sheet of the
    Surgery "Workload Tracker" spreadsheet (`src/core/tracker.ts`). Columns:
    ward (report code), bed, surname, forename, x_number, dob, age, sex,
    consultant, admit_datetime, notes, status_code, status_datetime,
    status_comment; dates as `yyyy-mm-dd hh:mm`, the format the tracker's
    Office Script reads. Names, hospital number, birthdate, age and sex are
    always `~~~~~` and notes are blank, in both versions, so the text is the
    same whether or not the report was pseudonymised. Pinned by
    `tests/unit/tracker.test.ts`; the parity tests accept the button
    (`tests/support/accepted.ts`).
13. Both versions: review list items whose drug names line up word for word
    (e.g. the same drug for three or more patients) are read correctly. The
    dose and directions columns are now found only from text that follows a
    wide gap, so a word inside a drug name is no longer taken for a column:
    three "Enoxaparin 40 MG/0.4 ML Syringe" items with a 40 MG dose used to
    be read with the dose "40" and flagged as CRITICAL MEDS despite the
    "dose is at or below 40 MG" exception. Reports without such items read
    as before. Pinned by `tests/unit/review-list.test.ts`.
14. Both versions: `esc()` also escapes single quotes (as `&#39;`), so report
    text can't break out of a single-quoted attribute if one is added later.
    The page shows the same text. The core's markup is compared to the legacy
    goldens with `&#39;` turned back into `'` (`tests/support/accepted.ts`);
    pinned by `tests/unit/escape.test.ts`.
15. Both versions: the **Directorate settings** page lists every directorate:
    the built-in ones (Care of the Elderly, Emergency Care, Medicine,
    Paediatrics, STDH, Surgery: `BUILTIN_DIRECTORATES` in
    src/core/constants.ts), those the Ward directory uses and any added with
    **Add directorate**. Rows show what each uses (values from the Default
    row or built in are grey). Clicking a row opens a pop-up with each kind
    of column's time cut-offs, the default columns and the staffing table,
    and a preview of the workload table headings. **Save** first shows every
    change (old and new) and the headings it gives. A directorate that is
    listed anyway is saved only if it sets something; an added one is
    always saved, so it can be chosen in the Ward directory.
16. Both versions: each kind of column (Hx, PRI, Not r/v, Unreviewed items)
    has a list of up to 8 cut-offs, a unit (hrs or days) and a style:
    bands, or "over" each cut-off (overlapping counts). Saved as
    `hx`/`pri`/`notRv`/`unrev`: `{at, unit, style}`. The built-in values
    give the legacy table (Unreviewed items is "over" 48 and 168 hrs; hours
    of 7 days or more that are whole days are shown in days). Files saved
    before this (`hxBands`, `priHrs`, `notRvDays`, `unrevHrs`, `unrevDays`)
    are still read; their `unrevDays` becomes hours, so a value under 7
    days is now shown in hours. The first column of each kind keeps its
    key (`pri24`, `notRv`, `unrev48`, `unrev7`), so "Columns..." choices
    carry over. Pinned by `tests/unit/settings.test.ts`.
17. Both versions: the Ward directory's **Directorate** is a drop-down of the
    known directorates, plus **No directorate** (`"(none)"`) for wards such
    as test wards, which are then only in All loaded wards. The parity
    tests accept the drop-down (`tests/support/accepted.ts`).
