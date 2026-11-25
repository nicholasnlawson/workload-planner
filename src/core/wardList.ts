// =====================================================================
// READING "PHARMACY - WARD LIST" REPORTS
// =====================================================================
// A Ward List report contains one or more wards. For each ward it lists
// every patient in a bed, their hospital number (Med Rec Num), admission
// date/time, and any pharmacy status lines (e.g. UQ, Q, PRI, TMR, PRC)
// with the date/time and pharmacist comment.
//
// The patterns below (regular expressions, starting with RE_) spot each
// kind of line in the report text so parseReport() can build a structured
// list of wards and patients.
import type { DirEntry, Patient, PatientStatus, Ward } from "./types";
import { norm, parseDate } from "./util";

const RE_SKIP =
  /Pharmacy - Ward List|NHS Foundation Trust|User:|Status Key:|^\s*UQ\s+-\s+Urgent Queries/;
const RE_REPORT_DATE = /Date:\s*(\d{2}\/\d{2}\/\d{2,4})\s+(\d{1,2}:\d{2})/;
const RE_TOTAL = /Total Patients on Ward:\s*(\d+)/i;
const RE_WARD_EDD = /^\s{0,3}(\S+)\s+Initial EDD\s*$/;
const RE_STATUS =
  /^\s{0,3}([A-Za-z]{1,5})\s+(\d{2}\/\d{2}\/\d{2,4})\s+(\d{1,2}:\d{2})(.*)$/;
const RE_PATIENT =
  /^\s{0,3}(\S+)\s+(\S.*?)\s{2,}.*\s(\d{2}\/\d{2}\/\d{2,4})\s*$/;
const RE_TIME_END = /\s(\d{1,2}:\d{2})\s*$/;
// Ward codes may include : - / . (e.g. EAU:1-3, EAU-SR)
const RE_WARD_CODE = /^[A-Za-z0-9][A-Za-z0-9:\/.\-]{1,11}$/;
// Checks if a line holds only a ward code (ignoring column header words).
// Because PDFs sometimes split a ward code into separate fragments, the
// pieces are joined back together before checking.
function wardFromLine(line: string): string | null {
  const t = line.replace(/Admit (Date|Time)|Initial EDD/g, "").trim();
  if (!t || t.split(/\s+/).length > 3) return null;
  const c = t.replace(/\s+/g, "");
  return RE_WARD_CODE.test(c) ? c : null;
}
// Hospital number (called "Med Rec Num" on ward lists and "Unit Number" on
// review lists, e.g. X051400000). Used to match prescriptions to patients.
const RE_MRN = /^[A-Za-z]{0,3}\d{5,10}[A-Za-z]?$/;
export const findMrn = (tokens: string[]): string => {
  const t = tokens.find((x) => RE_MRN.test(x));
  return t ? t.toUpperCase() : "";
};
// Consultant mnemonic (e.g. JOIK, ITD.MP): at least two letters, so it
// can't be the sex (M/F) or an age (e.g. 2m, 24d)
const isMnemonic = (s: string) =>
  /[A-Za-z].*[A-Za-z]/.test(s) && !RE_MRN.test(s) && !/^\d{1,2}:\d{2}$/.test(s);

// A "ward list with history" is a variant of the Ward List that prints
// each patient's past medical history underneath them, starting at the
// very left edge of the page (every other patient line is indented).
// It has an "Admit Date" column but no "Admit Time".
export const isHxWardList = (text: string): boolean =>
  /Admit\s+Date/.test(text) && !/Admit\s+Time/.test(text);
const RE_HX_END = /^\[\s*End\s*\]$/i;
const RE_NO_RECORDS = /No records found/i;

// Text that marks a report as a Ward List
export const RE_WARDLIST = /Pharmacy - Ward List|Total Patients on Ward/i;

// Reads the text of a Ward List report line by line and returns an array
// of ward objects, each containing its code, report date, reported total,
// and the list of patients (with their bed, name, hospital number,
// admission date/time, latest pharmacy review status and, for a ward
// list with history, their past medical history lines).
// directory is the ward directory (its codes start wards in a ward list
// with history).
export const parseReport = (
  text: string,
  fileName: string,
  directory: DirEntry[],
): Ward[] => readWardList(text, fileName, directory, null);

// Identifying text is overwritten with "~" (same length, so every column
// stays where it was and the report reads back the same)
export const MASK = "~";
const mask = (s: string) => s.replace(/\S/g, MASK);
// The user who ran the report (in the page header) is masked too
export const maskUser = (s: string): string =>
  s.replace(/User:|(\S)/gi, (m, c?: string) => (c ? MASK : m));
const RE_MASKED = /^[~\s]+$/;
// Lines with only "~" kept where the parser read nothing
const maskExcept = (line: string, keep: { index: number; s: string }[]) =>
  keep.reduce(
    (out, k) => out.slice(0, k.index) + k.s + out.slice(k.index + k.s.length),
    mask(line),
  );

// The ward list with each patient's name, hospital number, birthdate,
// age and sex, and the lines under them (community pharmacy etc.)
// masked. Kept: bed, consultant, admission date/time, status lines and
// past medical history. Reads back to the same wards and patients, with
// no names or hospital numbers.
export function deidentifyWardList(
  text: string,
  directory: DirEntry[],
): string {
  const out = text.replace(/\r/g, "").split("\n");
  readWardList(text, "", directory, out);
  return out.join("\n");
}

// Reads a ward list; with out (its lines) given, masks identifying text in out
function readWardList(
  text: string,
  fileName: string,
  directory: DirEntry[],
  out: string[] | null,
): Ward[] {
  const withHx = isHxWardList(text);
  const lines = text.replace(/\r/g, "").split("\n");
  const fromName = (fileName.match(/^([A-Za-z0-9]+?)[ _-]*ward[ _-]*list/i) ||
    [])[1];
  let reportDate: Date | null = null,
    ward: Ward | null = null,
    patient: Patient | null = null,
    inHeader = false,
    afterPageHeader = false,
    consCol: number | null = null;
  const found: Ward[] = [];

  const startWard = (code: string): Ward => {
    code = norm(code);
    if (ward && ward.code === code) return ward;
    ward = found.find((w) => w.code === code) ?? null;
    if (!ward) {
      ward = {
        code,
        patients: [],
        reportedTotal: null,
        file: fileName,
        withHx,
      };
      found.push(ward);
    }
    patient = null;
    return ward;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!reportDate) {
      const m = line.match(RE_REPORT_DATE);
      if (m) reportDate = parseDate(m[1], m[2]);
    }
    if (/Patient Name/.test(line) && /Bed/.test(line)) {
      inHeader = true;
      afterPageHeader = false;
      continue;
    }
    // "User:" is the last line of each page header
    if (/User:/.test(line)) {
      if (out) out[i] = maskUser(line);
      afterPageHeader = true;
      continue;
    }
    if (RE_SKIP.test(line)) continue;

    let m: RegExpMatchArray | null;
    // A new ward starts on a new page with its code alone on the first line
    // after the page header, e.g. " DGD41" or " EAU:1-3". (In a ward list
    // with history, a patient's history can carry on at the top of the
    // next page, so there only directory ward codes count.)
    const code = !inHeader && /^\s{0,3}\S/.test(line) && wardFromLine(line);
    if (
      code &&
      /[A-Za-z]/.test(code) &&
      ((afterPageHeader && !withHx) ||
        directory.some((d) => d.ward === norm(code)))
    ) {
      startWard(code);
      afterPageHeader = false;
      continue;
    }
    if (line.trim()) afterPageHeader = false;
    if ((m = line.match(RE_TOTAL))) {
      const w: Ward =
        ward ?? startWard(found.length ? "UNKNOWN" : fromName || "UNKNOWN");
      w.reportedTotal = Number(m[1]);
      ward = null;
      patient = null;
      continue;
    }
    if (RE_WARD_EDD.test(line) || inHeader) {
      if (!line.trim()) {
        inHeader = false;
        continue;
      }
      const hc = wardFromLine(line);
      if (hc) {
        startWard(hc);
        inHeader = false;
      }
      if (inHeader || hc) continue;
    }
    // If a patient has several status lines, keep the most recent one
    if ((m = line.match(RE_STATUS))) {
      const p = patient as Patient | null;
      if (p) {
        const st: PatientStatus = {
          code: m[1].toUpperCase(),
          date: parseDate(m[2], m[3]),
          comment: m[4].trim(),
        };
        if (!p.status || st.date > p.status.date) p.status = st;
      }
      continue;
    }
    // A patient line has their bed, hospital number, name, and admission date
    if ((m = line.match(RE_PATIENT))) {
      const w: Ward =
        ward ?? startWard(found.length ? "UNKNOWN" : fromName || "UNKNOWN");
      // The consultant mnemonic is the last item before the admission
      // date. If it's missing there, it may be printed on the line below
      // (to the right of where the sex/age column ends)
      const before = line.slice(0, line.lastIndexOf(m[3])).trimEnd();
      const last = before.match(/\S+$/);
      const cons =
        last &&
        (last.index as number) >= line.indexOf(m[2]) + m[2].length &&
        isMnemonic(last[0])
          ? norm(last[0])
          : "";
      if (out) {
        const from = (line.match(/^\s{0,3}\S+\s+/) as RegExpMatchArray)[0]
          .length;
        const to = cons ? (last as RegExpMatchArray).index : before.length;
        out[i] =
          line.slice(0, from) + mask(line.slice(from, to)) + line.slice(to);
      }
      patient = {
        bed: m[1],
        mrn: findMrn(line.trim().split(/\s+/).slice(1)),
        name: RE_MASKED.test(m[2]) ? "" : m[2].trim(),
        status: null,
        admitDate: m[3],
        admitTime: null,
        consultant: cons,
        ...(withHx ? { history: [] } : {}),
      };
      consCol = cons ? null : before.length;
      w.patients.push(patient);
      continue;
    }
    const p = patient as Patient | null;
    // What was read from a line under a patient (kept when masking)
    const used: { index: number; s: string }[] = [];
    if (p && consCol != null && line.trim() && !(withHx && /^\S/.test(line))) {
      const col = consCol;
      const t = [...line.matchAll(/\S+/g)].find(
        (x) => (x.index as number) >= col && isMnemonic(x[0]),
      );
      if (t) {
        p.consultant = norm(t[0]);
        used.push({ index: t.index as number, s: t[0] });
      }
      consCol = null;
    }
    // Past medical history lines start at the left edge of the page
    if (withHx && /^\S/.test(line)) {
      const h = line.replace(/[\s\x00-\x1f]+/g, " ").trim();
      if (p && !RE_HX_END.test(h) && !RE_NO_RECORDS.test(h))
        (p.history as string[]).push(h);
      continue;
    }
    // The admission time sits at the end of the line immediately below the patient line
    if (p && !p.admitTime && (m = line.match(RE_TIME_END))) {
      p.admitTime = m[1];
      used.push({ index: line.lastIndexOf(m[1]), s: m[1] });
    }
    if (out && p) out[i] = maskExcept(line, used);
  }
  found.forEach((w) => {
    w.reportDate = reportDate;
    w.patients.forEach(
      (p) => (p.admitted = parseDate(p.admitDate, p.admitTime)),
    );
  });
  return found;
}
