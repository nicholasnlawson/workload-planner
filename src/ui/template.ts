// The page markup, shared by the browser page and the Power App. Wording
// that depends on where the planner runs (where lists are saved, whether
// reports are shared) comes from the host as TemplateText.
import type { ListKind } from "../core";

export interface TemplateText {
  // Label of each editor Save button
  saveLabel: Record<ListKind, string>;
  // End of each editor legend, after "Changes take effect for everyone"
  savedAs: Record<ListKind, string>;
  // Extra button(s) in each editor bar, e.g. "Change save folder..."
  folderButton(kind: ListKind): string;
  // Extra sentence(s) after "select saved reports to create the workload table."
  stepTwoNote: string;
  // Buttons after "Choose files..."
  reportButtons: string;
  // Anything under the buttons, before the status box
  afterButtons: string;
}

export const buildTemplate = (t: TemplateText): string => `<header>
  <h1>Pharmacy Workload Planner</h1>
  <p>
    Builds the daily directorate workload table from Pharmacy Ward List and
    Review List reports.
  </p>
  <nav>
    <button type="button" data-page="planner">Workload table</button>
    <button type="button" data-page="directory">Ward directory</button>
    <button type="button" data-page="medicines">Critical medicines</button>
    <button type="button" data-page="conditions">
      High-risk conditions
    </button>
    <button type="button" data-page="surgeons">Surgeon mnemonics</button>
    <button type="button" data-page="settings">Directorate settings</button>
  </nav>
</header>
<main>
  <!--
    PAGE: WARD DIRECTORY EDITOR
    Allows staff to view and edit the list of hospital wards (their raw EMR
    ward code, display name, specialty, directorate, and whether several
    sub-wards combine into one row). Saving makes the change for everyone.
  -->
  <section id="dirPage" class="card" data-page="directory">
    <h2>Ward directory</h2>
    <details class="key">
      <summary>Notes on the ward directory</summary>
      <div class="legend">
      Sets each ward's display name, specialty and directorate, the order of the workload table and the ward codes copied for EMR reports.<br>
      The <b>Ward code</b> must match the code printed on the reports exactly (e.g. <b>EAU:1-3</b>). Use the arrows to change the order.<br>
      Wards split across several reports can be shown as one: give each part the same <b>Part of</b> name (e.g. <b>EAU</b> for EAU-SR, EAU:1-3 and EAU:4-6; capitals and spacing don't matter) and their patients and unreviewed items are combined under that name, in the position of the first part. Leave it blank for a ward that stands alone.<br>
      Tick <b>Surgical ward</b> for wards where medical boarders should be found (patients whose consultant isn't on the Surgeon mnemonics list).<br>
      Changes take effect for everyone ${t.savedAs.dir}
      </div>
    </details>
    <div class="btns ed-bar">
      <button type="button" class="btn" data-ed-add="dir">Add ward</button>
      <button type="button" class="btn primary" data-ed-save="dir">
        ${t.saveLabel.dir}
      </button>
      <button type="button" class="btn" data-ed-discard="dir">
        Discard changes
      </button>
      ${t.folderButton("dir")}<span class="ed-msg" id="dirMsg"></span>
    </div>
    <div class="ed-errs" id="dirErrs"></div>
    <div class="ed-scroll"><table class="ed" id="dirEdit"></table></div>
    <datalist id="dirDirectorates"></datalist>
    <datalist id="dirParts"></datalist>
  </section>

  <!--
    PAGE: CRITICAL MEDICINES EDITOR
    Allows staff to view and edit the list of high-risk ("critical")
    medicines, their alternative/brand names (aliases), and any exception
    rules (for example, ignoring low-dose prophylactic enoxaparin). Saving makes the change for everyone.
  -->
  <section id="medPage" class="card" data-page="medicines">
    <h2>Critical medicines</h2>
    <details class="key">
      <summary>Notes on critical medicines</summary>
      <div class="legend">
      Medicines flagged as <b>CRITICAL MEDS</b> for Hx patients.<br>
      Names and aliases (e.g. brand names) are matched as whole words, in any case, in the review list drug name. Separate aliases with commas.<br>
      <b>Exceptions</b> stop a matching prescription being flagged, e.g. Enoxaparin with <i>Dose is at or below</i> <b>40 MG</b>.<br>
      The <i>drug name</i> is the review list's drug name column; the <i>full prescription</i> adds the dose, directions and type (SCH, PRN, ONCE).<br>
      Words are matched as whole words, any case; separate several with commas (any one of them counts).<br>
      The list is sorted A&ndash;Z when saved. Changes take effect for everyone ${t.savedAs.crit}
      </div>
    </details>
    <div class="btns ed-bar">
      <input
        type="search"
        id="medSearch"
        placeholder="Search medicines and aliases"
      />
      <label class="legend"
        ><input type="checkbox" id="medOnlyExc" /> Only medicines with
        exceptions</label
      >
      <button type="button" class="btn" data-ed-add="crit">
        Add medicine
      </button>
      <button type="button" class="btn primary" data-ed-save="crit">
        ${t.saveLabel.crit}
      </button>
      <button type="button" class="btn" data-ed-discard="crit">
        Discard changes
      </button>
      ${t.folderButton("crit")}<span class="ed-msg" id="critMsg"></span>
    </div>
    <div class="ed-errs" id="critErrs"></div>
    <div class="ed-scroll"><table class="ed" id="critEdit"></table></div>
  </section>

  <!--
    PAGE: HIGH-RISK CONDITIONS EDITOR
    Allows staff to view and edit the list of high-risk conditions looked
    for in the past medical history printed on a "ward list with history",
    their alternative names and abbreviations (aliases), and any exception
    rules. Saving makes the change for everyone.
  -->
  <section id="condPage" class="card" data-page="conditions">
    <h2>High-risk conditions</h2>
    <details class="key">
      <summary>Notes on high-risk conditions</summary>
      <div class="legend">
      Conditions flagged as <b>HIGH-RISK CONDITIONS</b> for Hx patients when a <b>ward list with history</b> is loaded.<br>
      Each line of the patient's past medical history is checked for the name and aliases (other names, abbreviations, or medicines that point to the condition). Separate aliases with commas.<br>
      Matching ignores capitals, punctuation, apostrophes and plural "s" (<i>Parkinson's</i> = <i>parkinsons</i>), and allows for one typing mistake in words of 6 or more letters (two for 9 or more) if the first letter is right; those matches are shown with a <b>?</b> so they can be checked.<br>
      Short words, abbreviations and numbers must match exactly, so avoid aliases that are also everyday words or have another meaning (e.g. <i>MS</i>, <i>PD</i>, <i>MG</i>).<br>
      <b>Exceptions</b> stop a condition being flagged when the history line it was found on contains (or doesn't contain) certain words, e.g. Epilepsy with <i>History line contains</i> <b>family history</b>.<br>
      The list is sorted A&ndash;Z when saved. Changes take effect for everyone ${t.savedAs.cond}
      </div>
    </details>
    <div class="btns ed-bar">
      <input
        type="search"
        id="condSearch"
        placeholder="Search conditions and aliases"
      />
      <label class="legend"
        ><input type="checkbox" id="condOnlyExc" /> Only conditions with
        exceptions</label
      >
      <button type="button" class="btn" data-ed-add="cond">
        Add condition
      </button>
      <button type="button" class="btn primary" data-ed-save="cond">
        ${t.saveLabel.cond}
      </button>
      <button type="button" class="btn" data-ed-discard="cond">
        Discard changes
      </button>
      ${t.folderButton("cond")}<span class="ed-msg" id="condMsg"></span>
    </div>
    <div class="ed-errs" id="condErrs"></div>
    <div class="ed-scroll"><table class="ed" id="condEdit"></table></div>
  </section>

  <!--
    PAGE: SURGEON MNEMONICS EDITOR
    Allows staff to view and edit the list of surgeons, their specialty and
    the mnemonic printed in the Consultant column of the ward list. On
    Surgery wards, patients whose consultant mnemonic is not on this list
    are counted as medical boarders. Saving makes the change for everyone.
  -->
  <section id="surgPage" class="card" data-page="surgeons">
    <h2>Surgeon mnemonics</h2>
    <details class="key">
      <summary>Notes on surgeon mnemonics</summary>
      <div class="legend">
      Surgeons and the <b>mnemonic</b> printed in the Consultant column of the ward list (e.g. <b>JATJ</b> for Mr Jignesh Jatania).<br>
      On wards in the <b>Surgery</b> directorate, any patient whose consultant mnemonic is not on this list is counted as a <b>medical boarder</b>, and their bed is listed in the <b>Boarders</b> column.<br>
      Mnemonics must match the ward list exactly (capitals don't matter).<br>
      Click a column heading to sort the list by it (names sort without Mr, Miss, Dr etc.; click again to reverse). The saved file is always sorted by specialty, then name.<br>
      Changes take effect for everyone ${t.savedAs.surg}
      </div>
    </details>
    <div class="btns ed-bar">
      <input
        type="search"
        id="surgSearch"
        placeholder="Search surgeons, specialties and mnemonics"
      />
      <button type="button" class="btn" data-ed-add="surg">
        Add surgeon
      </button>
      <button type="button" class="btn primary" data-ed-save="surg">
        ${t.saveLabel.surg}
      </button>
      <button type="button" class="btn" data-ed-discard="surg">
        Discard changes
      </button>
      ${t.folderButton("surg")}<span class="ed-msg" id="surgMsg"></span>
    </div>
    <div class="ed-errs" id="surgErrs"></div>
    <div class="ed-scroll"><table class="ed" id="surgEdit"></table></div>
    <datalist id="surgSpecialties"></datalist>
  </section>

  <!--
    PAGE: DIRECTORATE SETTINGS EDITOR
    Sets, for each directorate, the workload table columns everyone sees by
    default and the time cut-offs its columns use (the Hx time bands, PRI,
    Not r/v and Unreviewed items ages). Saving makes the change for everyone.
  -->
  <section id="dsetPage" class="card" data-page="settings">
    <h2>Directorate settings</h2>
    <details class="key">
      <summary>Notes on directorate settings</summary>
      <div class="legend">
      Sets each directorate's <b>default columns</b> in the workload table and the <b>time cut-offs</b> its columns use.<br>
      The <b>Default</b> row is used for every directorate without a row of its own, for any box left blank in a directorate's row, and for <b>All loaded wards</b> and <b>Not in directory</b>; a blank box shows the value it will use in grey.<br>
      The <b>Directorate</b> must match a directorate name in the Ward directory.<br>
      <b>Hx time bands</b> are the hours since admission at which each Hx column starts, separated by commas: <b>18, 24, 48</b> gives the columns 18&ndash;24 hrs, 24&ndash;48 hrs and &gt;48 hrs, and <b>6, 12, 18, 24, 48</b> adds 6&ndash;12 and 12&ndash;18 hrs (Hx Total also counts patients admitted less than the first number of hours ago).<br>
      <b>PRI patients over</b> and <b>Patients not r/v over</b> count patients: they set the PRI &gt;24 hrs and Not r/v &gt;1 week columns.<br>
      The two <b>Unreviewed meds over</b> boxes count unreviewed medicines (review list items): they set the Unreviewed items &gt;48 hrs and &gt;7 days columns (and the count in brackets in Patient details).<br>
      <b>Default columns</b> chooses the columns everyone sees for the directorate; anyone can still change them on their own computer with <b>Columns&hellip;</b> on the Workload table page.<br>
      <b>Staffing table</b> lays out the boxes shown above the table when <b>Include staffing &amp; pharmacist allocation</b> is ticked: their labels, how many go in each row, their order, and grey blank cells.<br>
      Changes take effect for everyone ${t.savedAs.dset}
      </div>
    </details>
    <div class="btns ed-bar">
      <button type="button" class="btn" data-ed-add="dset">
        Add directorate
      </button>
      <button type="button" class="btn primary" data-ed-save="dset">
        ${t.saveLabel.dset}
      </button>
      <button type="button" class="btn" data-ed-discard="dset">
        Discard changes
      </button>
      ${t.folderButton("dset")}<span class="ed-msg" id="dsetMsg"></span>
    </div>
    <div class="ed-errs" id="dsetErrs"></div>
    <div class="ed-scroll"><table class="ed" id="dsetEdit"></table></div>
    <datalist id="dsetDirectorates"></datalist>
  </section>

  <!--
    POP-UP DIALOG: A DIRECTORATE'S STAFFING TABLE
    Opened by the "Staffing table" buttons on the Directorate settings page.
    Sets the boxes above the workload table (labels, notes, grey blank
    cells), how many go in each row, and their order, with a preview.
  -->
  <dialog id="dsetStaffDialog">
    <form method="dialog">
      <h3 id="staffTitle"></h3>
      <p class="legend" id="staffFor"></p>
      <div class="btns staff-opts">
        <label
          >Boxes per row:
          <select id="staffPerRow">
            <option>1</option>
            <option>2</option>
            <option>3</option>
            <option>4</option>
          </select></label
        >
        <label
          >Start again from:
          <select id="staffStart"></select></label
        >
      </div>
      <div class="staff-scroll"><table class="ed" id="staffCells"></table></div>
      <datalist id="staffLabels"></datalist>
      <div class="btns">
        <button type="button" class="btn small" id="staffAddBox">
          + Add box
        </button>
        <button type="button" class="btn small" id="staffAddBlank">
          + Add grey blank cell
        </button>
      </div>
      <div class="ed-errs" id="staffErr"></div>
      <div class="legend"><b>Preview</b></div>
      <div id="staffPreview"></div>
      <div class="btns">
        <button type="button" id="staffReset" class="btn">
          Use the defaults
        </button>
        <button type="button" id="staffDone" class="btn primary">Done</button>
        <button value="cancel" class="btn">Cancel</button>
      </div>
    </form>
  </dialog>

  <!--
    POP-UP DIALOG: A DIRECTORATE'S DEFAULT COLUMNS
    Opened by the "Default columns" buttons on the Directorate settings page.
  -->
  <dialog id="dsetColDialog">
    <form method="dialog">
      <h3 id="dsetColTitle"></h3>
      <p class="legend" id="dsetColFor"></p>
      <div id="dsetColList"></div>
      <div class="btns">
        <button type="button" id="dsetColReset" class="btn">
          Use the defaults
        </button>
        <button value="ok" class="btn primary">Done</button>
        <button value="cancel" class="btn">Cancel</button>
      </div>
    </form>
  </dialog>

  <!--
    PAGE: WORKLOAD TABLE (MAIN PAGE) — STEP 1: LOAD REPORTS
    The drag-and-drop box and file picker buttons where staff load the
    daily Ward List and Review List reports (PDF or text files), plus the
    status area (#status) that shows loaded files, counts, and any warnings.
  -->
  <section class="card">
    <!--
      Copy buttons for running the reports in the EMR: every ward code from
      the Ward directory, one per line, or the order types (SCH, PRN, ONE,
      STA). Both copy in the same way as Microsoft Word so the EMR accepts
      the whole list in one paste.
    -->
    <p class="step">
      <b>Step ONE:</b> Use <b>'Copy ward codes for reports'</b> to copy a
      list of orders that can be pasted into Meditech reports (<span
        class="rep"
        >&lsquo;Pharmacy Wardlist&rsquo;</span
      >
      plus optionally
      <span class="rep">&lsquo;Pharmacy Wardlist with History&rsquo;</span>
      and <span class="rep">&lsquo;Unreviewed med list2&rsquo;</span>). Use
      <b>'Copy order types'</b> to copy a list of orders for the Unreviewed
      meds list. Save reports as a PDF to be uploaded below.
    </p>
    <div class="btns emr-bar">
      <button type="button" id="copyWards" class="btn">
        Copy ward codes for reports
      </button>
      <button type="button" id="copyOrders" class="btn">
        Copy order types
      </button>
      <span id="emrMsg"></span>
    </div>
    <p class="step">
      <b>Step TWO:</b> select saved reports to create the workload table.${t.stepTwoNote}
    </p>
    <div id="drop" class="drop">
      Drag the ward list and review list report files (PDF or text) here.
    </div>
    <div class="btns">
      <label class="btn primary"
        >Choose folder&hellip;<input
          type="file"
          id="pickFolder"
          webkitdirectory
          multiple
          hidden
      /></label>
      <label class="btn"
        >Choose files&hellip;<input
          type="file"
          id="pickFiles"
          multiple
          hidden
      /></label>
${t.reportButtons}
    </div>
${t.afterButtons}
    <div id="status"></div>
  </section>

  <!--
    WORKLOAD TABLE — STEP 2: CONTROLS BAR
    Appears once reports are loaded. Lets the user pick which hospital
    directorate to display, toggle the staffing and pharmacist allocation
    columns, choose which columns are visible, copy the table for pasting
    into an Outlook email, or save the table as a CSV spreadsheet file.
  -->
  <section id="controls" class="card" hidden>
    <label
      >Directorate:
      <select id="dirSel"></select
    ></label>
    <label
      ><input type="checkbox" id="optStaff" /> Include staffing &amp;
      pharmacist allocation</label
    >
    <button id="colBtn" class="btn">Columns&hellip;</button>
    <button id="copyBtn" class="btn primary">Copy</button>
    <button id="trackerBtn" class="btn" title="Patient rows (names and hospital numbers masked) for the Import sheet of the Workload Tracker spreadsheet">
      Copy for Workload Tracker
    </button>
    <!-- Save as CSV is switched off for now; uncomment to bring it back
    <button id="csvBtn" class="btn">Save as CSV&hellip;</button>
    -->
    <span id="copyMsg"></span>
  </section>

  <!--
    POP-UP DIALOG: COLUMN CHOOSER
    Opens when the user clicks "Columns...". Lets them tick or untick which
    columns appear in the workload table; choices are saved on this computer.
  -->
  <dialog id="colDialog">
    <form method="dialog">
      <h3>Columns to show</h3>
      <p class="legend" id="colFor"></p>
      <div id="colList"></div>
      <div class="btns">
        <button type="button" id="colReset" class="btn">
          Reset to defaults
        </button>
        <button class="btn primary">Done</button>
      </div>
    </form>
  </dialog>

  <!--
    POP-UP DIALOG: CONFIRM
    Used instead of the browser's confirm() box, which Teams can block.
  -->
  <dialog id="askDialog" class="ask-dialog">
    <form method="dialog">
      <p id="askText"></p>
      <div class="btns">
        <button value="ok" class="btn primary">OK</button>
        <button value="cancel" class="btn">Cancel</button>
      </div>
    </form>
  </dialog>

  <!--
    WORKLOAD TABLE — STEP 3: SUMMARY TABLE AND KEY
    Holds the generated directorate workload table (#tableWrap) and a
    plain-English key explaining what each column heading means.
  -->
  <section id="output" class="card" hidden>
    <div id="tableWrap"></div>
    <details class="key">
      <summary>Key to the columns</summary>
      <div class="legend">
      <b>Hx.</b> = History required <b>Total</b> = all patients with history required; the hrs columns separate them by time since admission (cut-offs can be configured in directorate settings)<br>
      <b>UQ</b> = Urgent Queries<br>
      <b>Q</b> = Outstanding Queries<br>
      <b>PRI</b> = Review Incomplete (a cut-off period can be specified in directorate settings)<br>
      <b>TMR</b> = Tech Meds Rec<br>
      <b>PRC</b> = Review Complete<br>
      <b>Not r/v &gt;1 week</b> = patients with a status whose last PCP update was more than 7 days before the report date (cut-off period can be configured in directorate settings)<br>
      <b>Unreviewed items</b> come from the review list. <b>Total</b> = all unreviewed items; the hrs columns categorise them by time since prescription (cut-offs can be configured in directorate settings). &ndash; means no review list was loaded for that ward.<br> 
      On Surgery wards, <b>Boarders</b> lists the beds of medical boarders (patients whose consultant mnemonic isn't on the <b>Surgeon mnemonics</b> list); it can be changed manually.<br><br>
      <b>***PLEASE ENSURE SURGEON MNEMONICS ARE UP KEPT UP TO DATE***</b>
      <span id="cutoffNote"></span>
      </div>
    </details>
  </section>

  <!--
    WORKLOAD TABLE — STEP 4: PATIENT DETAILS (FOR CHECKING AND PRINTING)
    Shows an expandable list for each ward with every patient's bed, name,
    admission date/hours, review status, unreviewed item count, and any
    flagged critical medicines. This section is not copied into emails,
    and can be filtered by status or printed out (one ward per page).
  -->
  <section id="details" class="card" hidden>
    <div class="det-title">Patient details (for checking; not copied)</div>
    <div class="det-actions no-print">
      <button id="printAll" class="btn">Print all ward lists</button>
      <span class="legend"
        >Prints the patient details for the wards in the selected
        directorate, one ward per page.</span
      >
      <label
        ><input type="checkbox" id="optNotes" /> Space for written
        notes</label
      >
    </div>
    <div class="det-actions no-print">
      <button id="expandAll" class="btn small">Expand all</button>
      <button id="collapseAll" class="btn small">Collapse all</button>
      <span id="stFilter" class="st-filter"></span>
    </div>
    <div id="detailWrap"></div>
  </section>
</main>
`;
