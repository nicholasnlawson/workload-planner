# Pharmacy Workload Planner – How to Use

The Workload Planner builds the daily directorate workload table from the Pharmacy **Ward List**, **Ward List with History** and **Unreviewed (review) list** reports. There are two versions, which look and work almost identically:

- **Browser version** – `Workload Planner.html` in the shared folder, opened in Microsoft Edge (or Chrome). Everything runs on your own PC; nothing is uploaded or sent anywhere.
- **Power App version** – the same planner as a tab in the team's Teams channel (a Power Apps canvas app). Reports you load are **shared with everyone who opens the app** and are **permanently deleted 12 hours after upload**.

The differences between the versions are marked **[Power App]** or **[Browser]** where they matter.

## Before you start

### Browser version – what must be in the folder

Keep these together in the same folder on the shared drive:

| Item                      | Purpose                                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------------- |
| `Workload Planner.html`   | The tool – open this                                                                                  |
| `lib` folder              | PDF reader used by the tool – **do not delete or move**                                              |
| `ward_directory.js`       | List of wards with their specialty and directorate                                                    |
| `critical_meds.js`        | Critical medicines, their aliases and exceptions, to flag                                             |
| `high_risk_conditions.js` | High-risk conditions, their aliases and exceptions, to look for in past medical history               |
| `surgeon_mnemonics.js`    | Surgeons and their ward list mnemonics, used to find medical boarders on Surgery wards                |
| `directorate_settings.js` | Each directorate's default columns and time cut-offs (Hx time bands etc.)                             |
| `ward_codes.docx`         | Word list of ward codes – rewritten every time the ward directory is saved, so don't edit it by hand  |

The lists load automatically when the page opens – there's no need to select them. Edit them on the **Ward directory**, **Critical medicines**, **High-risk conditions**, **Surgeon mnemonics** and **Directorate settings** pages of the tool (see below).

Save each day's reports into this folder, or into a subfolder inside it (e.g. `Ward Reports`).

### Power App version

Open the app from the Teams channel tab (or from Power Apps in the browser). There is no folder and nothing to install. Until a list is first saved from the app, a built-in copy is used; after that the shared list is used for everyone.

## Daily use

1. **Run and save the reports.** Run the Ward List, the Ward List with History and the unreviewed list, saving each as a **PDF** (see *The three reports* below). Text files also work, but PDFs show drug names in full. A report can cover one ward or several wards at once.
2. **Open the planner** – `Workload Planner.html` in Edge, or the app in Teams.
3. **Load the files.** Click **Choose folder…** (subfolders are included) or **Choose files…**, or drag the PDF files onto the page. Large reports take a few seconds to read. **[Power App]** loading a report uploads it for the whole team – check the status box first to see whether a colleague has already loaded today's reports.
4. **Check the status box.** It lists the reports it found. Read any **Check:** warnings, such as patient totals that don't match the report or wards missing from the directory. **[Power App]** it also shows who uploaded each report and when.
5. **Choose your directorate** from the drop-down.
6. **Fill in the manual fields:**
   - **Boarders** for each ward. On surgical wards (those ticked **Surgical ward** on the Ward directory page) this fills in by itself with the bed numbers of medical boarders – patients whose consultant mnemonic isn't on the Surgeon mnemonics list (hover over the box to see each boarder's consultant). On other wards, type the number of boarders.
   - Optionally tick **Include staffing & pharmacist allocation**. This adds the Co-ordinator / Meds Rec boxes and the AM / PM pharmacist and Comment columns. The boxes are different for Surgery and other directorates. Each pharmacist name is coloured automatically.
   - Press **Enter** in a box to jump to the same box on the next ward.
7. **Copy and paste.** Click **Copy**, then paste into Outlook with Ctrl+V. The colours and borders are kept.

> Anything typed into the page is **not saved** (and in the app, **not shared**). Copy the table into your email before closing or refreshing the page.

## The three reports

| Report                                    | What it gives the planner                                                                                                                                         |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ward List** ("Pharmacy Wardlist")       | Every patient on each ward, with review status and admission date and time – the main counts (patients, Hx, UQ, Q, PRI, TMR, PRC, hours since admission)            |
| **Ward List with History**                | The same list with each patient's past medical history underneath, checked against the high-risk conditions and critical medicines lists. It has no admission *times*, so load the normal ward list as well. If it's the only ward list for a ward, Hx hours are counted from midnight on the admission date and a **Check:** warning says so. |
| **Unreviewed list** ("Unreviewed med list2") | Every unreviewed prescription, with location, drug, dose, directions, date and type – the *Unreviewed items* columns and the CRITICAL MEDS flags                  |

The planner works out which report is which by itself, so the file names don't matter. A review list or ward list with history is only used for a ward if it was run **within an hour** of that ward's ward list; otherwise a **Check:** warning says it was ignored – re-run them close together. If several copies of the same report are loaded, the newest is used and a note is shown.

The *Unreviewed orders summary report* (counts only, one line per location) is a different report and isn't used.

## Ward codes and order types for EMR reports

Two buttons above the report box paste lists straight into the EMR report screen:

- **Copy ward codes for reports** copies every ward code from the Ward directory, one per line.
- **Copy order types** copies SCH, PRN, ONE and STA, one per line, for the unreviewed list's order-type box.

Both copy the list the same way Microsoft Word does, so the EMR accepts the whole list in one paste (Ctrl+V). **[Browser]** the same ward codes are also in `ward_codes.docx` for copying by hand.

## What the columns mean

| Column                                          | Meaning                                                                                                                                                  |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pts.**                                        | Patients on the ward list                                                                                                                                |
| **Hx. Total**                                   | Patients with no status code (history needed). Unrecognised codes are also counted here.                                                                 |
| **Hx. 18–24 / 24–48 / >48 hrs**                 | Hx patients by time since admission, measured to when the report was run. Total also includes patients admitted <18 hrs ago.                             |
| **UQ, Q, PRI, TMR, PRC**                        | Patients by status code (Urgent Queries, Outstanding Queries, Review Incomplete, Tech Meds Rec, Review Complete). UQs are shown in red.                   |
| **PRI >24 hrs**                                 | PRI not updated for more than 24 hrs                                                                                                                     |
| **Not r/v >1 week**                             | Patients with a status whose last review was more than 7 days ago                                                                                        |
| **Unreviewed items Total / >48 hrs / >7 days**  | Items on the unreviewed list and how long ago they were prescribed. >48 hrs includes the >7 days items. "–" means no unreviewed list was loaded for that ward. |
| **Boarders**                                    | Medical boarders – filled in automatically on wards ticked **Surgical ward** in the ward directory, typed by hand elsewhere                                |

The hours and days above are the built-in **time cut-offs**. Each directorate can have its own on the **Directorate settings** page (e.g. Hx bands of 6–12, 12–18, 18–24, 24–48 and >48 hrs); the column headings always show the cut-offs in use, and a note under the table's key lists them when they differ from the built-in ones.

Each directorate starts with the **default columns** set for it on the **Directorate settings** page (the same for everyone). Without one, every column is shown, except **Boarders**, which only appears for Surgery and for directorates (or All loaded wards) that include a surgical ward, e.g. STDH. Click **Columns…** to change which columns appear in the table and the email copy for the selected directorate; your choices are remembered on that computer. **Reset to defaults** in the same window goes back to the directorate's settings.

Wards not in the ward directory appear under **Not in directory** in the directorate drop-down; **All loaded wards** shows everything at once.

## Closed wards

A closed ward's Ward List report prints a page that says only **No records found.** Any ward in the ward directory that has no ward list data appears in the table as **Closed** (in red, across the count columns). Its pharmacist and comment boxes can still be filled in, e.g. "Open – 15 patients" or "Email to follow". Closed wards are not included in the totals or the Patient details.

The status box shows how many "No records found" pages the reports contain. If the number of wards shown as Closed doesn't match the number of "No records found" pages, a **Check:** warning lists the closed wards. This usually means a ward's report was not run or not saved.

## Patient details and printing

**Patient details** at the bottom lists every ward in the selected directorate. Click a ward to expand it and see each patient's bed, status, last review date, hours since admission (Hx patients) and number of unreviewed items. This section is **not** included in the email copy.

- **Print** next to a ward prints that ward's list.
- **Print all ward lists** prints every ward in the selected directorate, one per page (A4 landscape).
- **Expand all** / **Collapse all** opens or closes every ward's list at once.
- The **Show** tickboxes filter patients by status (UQ, Q, PRI, TMR, PRC, **Hx required** for no status, and **Other** for unrecognised statuses). When filtered, each ward heading shows e.g. "5 of 24 patients". Printing uses the same filter, so you can print, say, only the Hx required patients.
- Tick **Space for written notes** to add blank space under each patient's **Comments** so notes can be handwritten on the printout.

Unreviewed items are matched to patients by hospital number. Any items that can't be matched are listed in red under that ward's table, for example if the patient has moved or been discharged.

For patients who need a history (Hx), any of their unreviewed items that appear on the critical medicines list are shown in the **Comments** column as **CRITICAL MEDS:** followed by the medicine names in red. If the patient already has a comment, the critical medicines go on an extra row underneath. Hover over the names to see the matching review list items. Medicines that matched but were skipped by an exception (see below) are not listed, but they appear in the hover text with the exception that applied. If a patient only has skipped medicines, a small grey **ⓘ** is shown instead; hover over it to see them.

When a ward list with history is loaded, Hx patients' past medical history is also checked against the high-risk conditions list. Any conditions found are shown in the same place as **HIGH-RISK CONDITIONS:** followed by the condition names in purple, under any critical medicines. Hover over a name to see the history line it was found on. A name ending in **?** (dotted underline) was only found by allowing for a spelling mistake (e.g. "Epilespy"). The hover text shows the word that was read as a misspelling, so check it. Conditions skipped by an exception appear in the hover text (or the grey **ⓘ**), like skipped medicines.

Hx patients' past medical history is also checked against the **critical medicines** list. Any found are added to **CRITICAL MEDS**, and the hover text starts "Past medical history:" so you can tell them apart from review list items. This works even if no review list is loaded. Here, medicine names and aliases must be spelt correctly: there's no allowance for misspellings. Each history line is treated like a drug name, so the medicine's exceptions still apply. For example, "Clenil inhaler" isn't flagged as beclometasone, but rules about dose or prescription type never apply to history.

On Surgery wards, a medical boarder (a patient whose consultant mnemonic isn't on the Surgeon mnemonics list) is shown in blue with the mnemonic in brackets.

Patients with no status on the ward list show **Hx required** in bold red across the Status, Last r/v and Days ago columns.

## Updating the lists

The **Ward directory**, **Critical medicines**, **High-risk conditions**, **Surgeon mnemonics** and **Directorate settings** pages (buttons at the top of the tool) let anyone edit the lists:

- **Ward directory** – each ward's **Ward code** (must match the code printed on the reports exactly, e.g. `EAU:1-3`), **Display name** (shown in the table), **Specialty** and **Directorate**. The workload table follows this order; use the ↑ ↓ arrows to change it. **Add ward** adds a row at the bottom. The Directorate box suggests the directorates already in use. Keep the spelling the same so wards are grouped together.
  - **Surgical ward** – tick this for wards where medical boarders should be found (see **Surgeon mnemonics** below), whatever their directorate – e.g. the Surgery wards and STDH Ward 1 and SCIP. A ward directory saved before this tick box existed treats the Surgery directorate's wards, Ward 1 (`STWARD1`) and SCIP (`STSURGIP`) as surgical until it is next saved.
  - **Part of (combined ward)** – for a ward that is split across several reports, e.g. EAU-SR, EAU:1-3 and EAU:4-6. Type the same name (e.g. `EAU`) in each part's box; capitals and extra spaces don't matter, and the box suggests names already in use. The parts are then shown as one ward with that name in the workload table and Patient details, at the position of the first part, using its directorate. Its specialty is the parts' specialties separated by commas, each listed once. In Patient details, beds show their number only, and the note under the heading lists the parts, marking any with no ward list loaded. The combined ward only shows as **Closed** if none of its parts has a ward list. Leave the box blank for wards that stand alone. The name can't be the same as a ward code.
- **Critical medicines** – each medicine's **name** (shown as CRITICAL MEDS) and its **aliases** (other names, such as brand names), separated by commas. Use the search box to find a medicine or alias. **Add medicine** adds a row at the top. The list is sorted A–Z when saved. Names and aliases are matched as whole words, in any case, anywhere in the review list drug name. For example, `Insulin` matches "Insulin Aspart" but not "Insulinx". Medicines can also have **exceptions** (see below).
- **High-risk conditions** – each condition's **name** (shown as HIGH-RISK CONDITIONS) and its **aliases** (other names, abbreviations, and medicines that point to the condition, e.g. `donepezil` for Dementia), separated by commas. It works like the critical medicines page: search box, **Add condition** (adds a row at the top), sorted A–Z when saved, and **exceptions** (see below). Keep one condition per row so the flag says exactly what was found. Matching differs from critical medicines because history is typed by hand:
  - Capitals, punctuation, apostrophes and plural "s" are ignored, so `Parkinson` matches "Parkinson's", "parkinsons" and "PARKINSON'S DISEASE".
  - Words of **6 or more letters** can have one typing mistake (a missing, extra, wrong or swapped letter), or two for words of 9 or more letters, as long as the first letter is right. These matches show a **?**.
  - Shorter words, abbreviations and anything with a number must match exactly, so `type 1 diabetes` never matches "Type 2 diabetes".
  - Avoid aliases that are everyday words or have another meaning. For example `MS` (multiple sclerosis or mitral stenosis), `PD` (Parkinson's or peritoneal dialysis), `MG` (also milligrams), `LD`, `ASD`, `AIDS` ("hearing aids"), `fit` ("fit and well") and `ALL` aren't in the list for this reason. Give the full name instead.
- **Surgeon mnemonics** – each surgeon's **name**, **specialty** and the **mnemonic** printed in the ward list's Consultant column (e.g. `JATJ`). Must match the ward list exactly (capitals don't matter). Used to find medical boarders on surgical wards: any Hx patient on a ward ticked **Surgical ward** whose consultant mnemonic isn't in this list is counted as a boarder. If a surgeon is wrongly shown as a boarder, add or correct their mnemonic here.
- **Directorate settings** – for each directorate, the columns everyone sees by default, the time cut-offs its columns use, and the layout of its staffing table. **Add directorate** adds a row (the Directorate box suggests the Ward directory's directorates; the name must match). The **Default** row is used for every directorate without its own row, for any box left blank in a row, and for **All loaded wards** and **Not in directory**; a blank box shows in grey the value it will use. Use whole numbers.
  - **Hx time bands** – the hours since admission at which each Hx column starts, separated by commas (up to 8). `18, 24, 48` gives 18–24, 24–48 and >48 hrs; `6, 12, 18, 24, 48` adds 6–12 and 12–18 hrs. Hx Total still counts everyone, including patients admitted less than the first number of hours ago.
  - **PRI patients over (hrs)** and **Patients not r/v over (days)** – count **patients**: the PRI >24 hrs and Not r/v >1 week columns. Not r/v also sets which patients are shown in red in Patient details.
  - **Unreviewed meds over (hrs)** and **(days)** – count **unreviewed medicines** (review list items, by how long ago they were prescribed): the Unreviewed items >48 hrs and >7 days columns. The hours also set the count in brackets in Patient details.
  - Hover over a heading to see exactly what it counts.
  - **Staffing table** – lays out the boxes shown above the workload table when **Include staffing & pharmacist allocation** is ticked. In the window that opens:
    - **Boxes per row** (1–4) sets how many label-and-box pairs go across each row. Cells are placed row by row in the order listed; the **Position** column shows where each lands, and the **Preview** shows the table as it will look in the email.
    - Each box has a **Label** and an optional **second line** in italics (e.g. "PM long stay reviews" with "[from SSEH lunch cover]").
    - **+ Add box**, **+ Add grey blank cell** (fills the place of one pair, like the grey cell in Surgery's table), the ↑ ↓ arrows to move a cell, and **×** to remove one.
    - **Start again from** loads the built-in **Two columns (built-in)** table (one label and box per row) or a copy of another row's table, e.g. **Surgery (four columns)** (two pairs per row, with the grey cell).
    - Boxes with the same label share what is typed in them, so a name typed in **Co-ordinator** stays when you switch directorate. The Label box suggests labels already in use.
    - **Use the defaults** goes back to the Default row's table (for the Default row: the built-in two-column table). Surgery's four-column table is set on its own Surgery row, which comes with the planner.
  - **Default columns** – opens a window of tick boxes. **Done** keeps the ticks for that directorate; **Use the defaults** goes back to the Default row's columns (for the Default row, the built-in ones).
- **×** deletes a row. Rows with problems (a missing name or code, or a duplicate) turn red when you save, and nothing is saved until they're fixed.
- A dot next to the page button means there are unsaved changes. **Discard changes** goes back to the saved list.

### High-risk condition exceptions

These work like critical medicine exceptions but check the **history line** the condition was found on. **History line contains** stops the condition being flagged if that line contains any of the words, e.g. Epilepsy with `family history, FHx`, Sickle cell disease with `trait, carrier`, or Strong opioid use with `allergy, intolerance`. **History line does not contain** stops it being flagged unless the line contains one of the words.

### Critical medicine exceptions

An exception stops a prescription being flagged even though it matches the medicine's name or an alias. For example, Enoxaparin with **Dose is at or below** `40 MG` flags treatment doses but not prophylactic ones. Click **+ Add exception** under a medicine, choose the rule from the drop-down and type the value. A medicine can have several exceptions; if **any** of them applies, that prescription isn't flagged. Tick **Only medicines with exceptions** to list just those (the conditions page has the same option).

Each review list item has a **drug name** (the drug name column, e.g. "Enoxaparin 40 MG/0.4 ML Syringe"), a **dose** (e.g. "40 MG"), **directions** (e.g. "ONCE A DAY AT 6pm") and a **type** (SCH, PRN, ONCE). The **full prescription** is all four together.

| Rule                               | Not flagged when…                                | Example value                |
| ---------------------------------- | ------------------------------------------------ | ---------------------------- |
| Drug name contains                 | the drug name contains any of the words          | `cream, ointment, eye drops` |
| Drug name does not contain         | the drug name contains none of the words         | `glargine, detemir`          |
| Full prescription contains         | the full prescription contains any of the words  | `STAT`                       |
| Full prescription does not contain | the full prescription contains none of the words | `EVERY 6 HR`                 |
| Dose is at or below                | the prescribed dose is at or below the amount    | `40 MG`                      |
| Dose is at or above                | the prescribed dose is at or above the amount    | `10000 UNITS`                |
| Prescription type is               | the type is one of those listed                  | `PRN`                        |

- Words are matched as whole words or phrases, in any case. Separate several with commas; any one of them counts. A number only matches a whole number, so `4` doesn't match "40" or "0.4".
- **Dose rules** use the dose column, not the strength in the drug name. A 300 mg/3 ml vial prescribed at 40 mg counts as 40 mg. Doses in mg, g and micrograms are converted to compare, as are ml and litres. A range (e.g. `20-60 MG`) only counts as "at or below" if all of it is. If there's no dose, or its unit can't be compared (e.g. ml against mg), the prescription **is** flagged, to be safe. Leave the unit off (e.g. `40`) to compare the number whatever the unit.
- Text (.txt) review lists cut the drug name off at 35 characters (e.g. "…M/R Ca" for "M/R Capsule"); PDF review lists show it in full. Check that drug name words still match when text reports are used.

### Saving – browser version

Click **Save ward_directory.js…**, **Save critical_meds.js…**, **Save high_risk_conditions.js…**, **Save surgeon_mnemonics.js…** or **Save directorate_settings.js…**. In Edge (or Chrome), the first time you save, a folder window opens: choose the **Workload Planner folder** (the one `Workload Planner.html` is in) and click **Select**, then **Save changes** / **Allow** when Edge asks to let the site edit files. The planner checks it's the right folder (it must contain this page and have the same name as the folder the page was opened from) and refuses any other. After that, saving writes straight into that folder, replacing the old file; Edge may ask once per session to allow editing again. To use a different folder (e.g. if the planner has been moved), click **Change save folder…**. The folder is remembered per person, per computer and browser. In other browsers, the file is downloaded instead; move it from Downloads into the Workload Planner folder, replacing the old file. Saving the ward directory also rewrites `ward_codes.docx` in the same folder (or downloads it too), so it always matches the saved directory.

The changes apply straight away on your screen, and for everyone else the next time they open the planner. Consider keeping a copy of the old file before making big changes.

The files can also be edited by hand in Notepad. They hold one entry per line, in JSON format (double quotes, and a comma after every entry except the last). If a file has a mistake, the status box says so and that list isn't used until it's fixed.

### Saving – Power App version

Click **Save ward directory**, **Save critical medicines**, **Save high-risk conditions** or **Save surgeon mnemonics** on the page. There is no file or folder to choose: the list is saved inside the app and applies to everyone straight away (others see it on their next refresh). The status box shows who last saved each list and when. The built-in lists are only used until a list is first saved this way.

## Sharing reports with the team – Power App version

- **Loading a report shares it.** Everyone who opens the app sees the same reports, whoever uploaded them, so only one person needs to load them each day. The status box shows who uploaded each report and when.
- **Reports are permanently deleted 12 hours after upload.** Load the day's reports in the morning; there is no need to clear them afterwards, and yesterday's reports won't be there today.
- **Only the latest reports are used.** The table uses the most recent upload of each report type (ward list, ward list with history, unreviewed list). To update the numbers during the day, just upload the new reports – the earlier ones are ignored.
- **Refresh** picks up anything a colleague has uploaded or saved since you opened the app. The app also refreshes itself every 5 minutes.
- **Clear reports (for everyone)** deletes ALL the shared reports immediately and permanently, for the whole team – you'll be asked to confirm. Use it if the wrong reports were uploaded. **[Browser]** Clear reports only clears your own screen and doesn't ask.
- Reports are stored in the team's SharePoint site while in use. **Patient names are not stored**: they are taken out when a report is loaded, and Patient details and printed ward lists show the bed (e.g. "Bed 12") instead. Use the ward and bed to find the patient in the EMR. The reports still contain other patient details (hospital numbers, dates of birth, medicines), so only share the app with the pharmacy team.
- Typed-in boxes (pharmacists, comments, boarders, staffing) and column choices are still your own – never shared or saved.

## Troubleshooting

| Problem                                                  | What to do                                                                                                                                                                  |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A ward is missing from the table                         | Check the ward is on the **Ward directory** page with the right directorate. Wards not in the directory appear under **Not in directory** in the drop-down.                 |
| Specialty is blank                                       | The ward code on the **Ward directory** page doesn't match the report – check spelling and punctuation                                                                     |
| A report isn't listed in the status box                  | Check it was saved as a PDF and loaded. Re-run it if it may be incomplete. **[Power App]** if a colleague loaded the reports, click **Refresh**.                            |
| "No review list loaded" / Unreviewed items show "–"      | The unreviewed list wasn't loaded, or doesn't include that ward. Check the order types (SCH, PRN, ONE, STA) and wards were entered when running it.                          |
| A review list or history report was "ignored"            | It wasn't run within an hour of the ward list for that ward. Re-run the reports close together, or load the newer copy.                                                      |
| No CRITICAL MEDS shown                                   | Check the status box says the critical medicines list is loaded. Only Hx patients with unreviewed items (or matching history) are checked.                                   |
| No HIGH-RISK CONDITIONS shown                            | Check the status box lists a "ward list with history" for that ward and says the high-risk conditions list is loaded. Only Hx patients are checked.                          |
| A surgeon's patients are listed as Boarders              | Their mnemonic is missing from (or different on) the **Surgeon mnemonics** page. Check the mnemonic in the bed's hover text or in Patient details, and add or correct it.    |
| "ward_directory.js is missing" (or another list)         | **[Browser]** The file must sit next to `Workload Planner.html` with exactly that name.                                                                                     |
| "… has a mistake in it"                                  | **[Browser]** The file was edited by hand and has a missing comma or quote. Fix it, or put back an earlier copy.                                                             |
| "The saved … couldn't be read"                           | **[Power App]** The list saved in the app can't be read. Re-save it from its page; if that doesn't work, ask whoever maintains the app.                                      |
| Saved changes don't appear for others                    | **[Browser]** Check the file was saved into the Workload Planner folder with exactly the right name, replacing the old file. **[Power App]** ask them to click **Refresh**.  |
| Reports disappeared during the day                       | **[Power App]** Reports are deleted 12 hours after upload. Re-load the PDFs – or ask whoever uploaded them to – and check the upload times in the status box.                |
| A colleague can't see the reports I loaded               | **[Power App]** Check they have opened the same app and waited a moment (it refreshes itself every 5 minutes), or ask them to click **Refresh**.                             |
| "Cannot read … the lib folder is missing"                | **[Browser]** The `lib` folder must sit next to `Workload Planner.html`.                                                                                                     |
| A report was dropped but isn't used                      | Click the red **Errors** line above the Logs to open it: it says which file wasn't used and why (not a report, no readable text, column headings not found, not run within 1 hr of the ward list, locations that match no ward). If there's no message at all, the file was probably dropped outside the planner – drop it on the dashed box, or use **Choose files…**. If it keeps happening, copy the message and send it to whoever looks after the planner. |
| A ward is reported twice                                 | If several copies of the same ward's report are loaded, the most recent is used and a note is shown. Clear out old reports to avoid this.                                    |
| Old figures showing                                      | **[Browser]** Click **Clear reports** and load the folder again. **[Power App]** Click **Refresh**; also check the upload times in the status box.                           |
| Dragging files onto the page does nothing                | Drag the PDF files themselves (not the folder) from File Explorer, or use **Choose folder…** / **Choose files…** instead. **[Power App]** drop them onto the planner, not the Teams window around it. |
| Paste into email loses formatting                        | Paste with Ctrl+V into a new Outlook message (HTML format), not plain text                                                                                                  |
