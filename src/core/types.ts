// Shapes of the data the planner works with. Everything here is plain data:
// the report parsers produce it, the editors change the lists, and the table
// and patient details builders read it.

// The four editable lists, by their short name
export type ListKind = "dir" | "crit" | "cond" | "surg";

// A pharmacy status line printed under a patient on a Ward List
export interface PatientStatus {
  code: string;
  date: Date;
  comment: string;
}

export interface Patient {
  bed: string;
  mrn: string;
  name: string;
  status: PatientStatus | null;
  admitDate: string;
  admitTime: string | null;
  consultant: string;
  // Past medical history lines (ward list with history only)
  history?: string[];
  admitted?: Date;
  // Code of the ward list it came from, when wards are combined
  part?: string;
}

// One ward read from a Ward List report
export interface Ward {
  code: string;
  patients: Patient[];
  reportedTotal: number | null;
  file: string;
  withHx: boolean;
  reportDate?: Date | null;
  // Set on a combined ward (several directory wards shown as one)
  parts?: string[];
  files?: string[];
  closed?: undefined;
}

// A directory ward with no ward list data
export interface ClosedWard {
  code: string;
  closed: true;
}

export type ShownWard = Ward | ClosedWard;

// One unreviewed prescription from a Review List report
export interface ReviewItem {
  ward: string;
  bed: string;
  mrn: string;
  px: Date;
  type: string;
  med: string;
  dose: string;
  directions: string;
  // Report date of the review list it came from (set when combining)
  rd?: Date | null;
  // A past medical history line checked like a drug name
  hx?: boolean;
}

export interface Review {
  items: ReviewItem[];
  reportDate: Date | null;
  file: string;
  parts?: string[];
  files?: string[];
  code?: string;
}

export interface DirEntry {
  ward: string;
  display: string;
  specialty: string;
  directorate: string;
  partOf: string;
  // Medical boarders are found on this ward (Surgical ward ticked)
  surgical: boolean;
  // Set on the made-up entry of a combined ward
  parts?: DirEntry[];
}

export interface Surgeon {
  name: string;
  specialty: string;
  mnemonic: string;
}

export interface ListException {
  rule: string;
  value: string;
}

// A prescription (or a history line written as one) that an exception tests
export type ExceptionTest = (item: never) => boolean;

export interface CompiledEntry {
  name: string;
  aliases: string[];
  exceptions: ListException[];
  tests: { x: ListException; test: (v: never) => boolean }[];
}

export interface CriticalMed extends CompiledEntry {
  re: RegExp;
  tests: { x: ListException; test: (i: ReviewItem) => boolean }[];
}

export interface Condition extends CompiledEntry {
  terms: string[][];
  tests: { x: ListException; test: (line: string) => boolean }[];
}

// A report as stored for re-reading: the extracted text of a ward list, or
// the rows of a review list. "meta" on loaded files points back to it.
export interface ReportDoc {
  key: string;
  name: string;
  // ward = ward list text, review = review list PDF rows (JSON), reviewText = review list text
  kind: "ward" | "review" | "reviewText";
  text: string;
  by: string;
  at: number;
  // Review list PDF rows kept in memory (not saved), so they are read
  // exactly as extracted rather than from the rounded JSON copy
  pages?: Page[];
}

export interface LoadedFile {
  name: string;
  wards: string[];
  kind: "ward list" | "ward list with history" | "review list";
  noRecords?: number;
  meta?: ReportDoc | null;
}

// Numbers and names typed into a ward's row of the workload table
export interface WardEdit {
  medBords: string | null;
  am: string;
  pm: string;
  comment: string;
}

// Everything currently loaded or typed into the planner
export interface State {
  wards: Map<string, Ward>;
  reviews: Map<string, Review>;
  directory: DirEntry[];
  dirFile: string | null;
  critical: CriticalMed[];
  critFile: string | null;
  critProblems?: string[];
  conditions: Condition[];
  condFile: string | null;
  condProblems?: string[];
  surgeons: Surgeon[];
  surgMnemonics: Set<string>;
  surgFile: string | null;
  hxWards: Map<string, Ward>;
  files: LoadedFile[];
  warnings: string[];
  edits: Record<string, WardEdit>;
  noRecords: number;
  hxNoRecords: number;
  staff: Record<string, string>;
}

// Rows of a report page: each row a list of parts {x, s, w}. x is in points
// for PDFs and in character columns for text files.
export interface Part {
  x: number;
  s: string;
  w?: number;
  i?: number;
}
export interface Row {
  y?: number;
  parts: Part[];
}
export type Page = Row[];

// Column visibility choices ("Columns..." button), per staffing layout
export type ColumnPrefs = Partial<Record<string, Record<string, boolean>>>;

// How the workload table is being viewed
export interface ViewOptions {
  // Directorate drop-down value: a directorate name, "__all" or "__none"
  directorate: string;
  // "Include staffing & pharmacist allocation"
  includeStaff: boolean;
  columns: ColumnPrefs;
}

// Patient details options: expanded wards and the status filter
export interface DetailsOptions {
  openWards: ReadonlySet<string>;
  statusShown: ReadonlySet<string>;
}
