// Fixture names: WL = ward list, RL = review list, HX = ward list with history
export const MOCK = {
  WL: "surgicalwardlist.txt",
  RL: "surgicalreviewlist.txt",
  HX: "surgicalwardlistwithhx.txt",
  WL_PDF: "surgicalwardlist.pdf",
  RL_PDF: "surgicalreviewlist.pdf",
  HX_PDF: "surgicalwardlistwithhx.pdf",
} as const;

export type Source = "mock" | "private";

export type Step =
  | { op: "load"; files: string[] }
  | { op: "select"; selector: string; value: string }
  | { op: "check"; selector: string; checked: boolean }
  | { op: "type"; selector: string; value: string }
  | { op: "click"; selector: string }
  | { op: "copy"; selector: string; msg: string; as: string };

export interface Capture {
  // Staffing modes to record every directorate under (omit to skip views)
  views?: boolean[];
  // Copy the table for email at the end of the steps
  email?: boolean;
  // Editor tables, app markup and navigation state
  editors?: boolean;
}

export interface Scenario {
  id: string;
  description: string;
  source: Source;
  columnPrefs?: Record<string, Record<string, boolean>>;
  steps: Step[];
  capture: Capture;
}

const ALL = [MOCK.WL, MOCK.RL, MOCK.HX];
const BOTH_STAFF = [false, true];

const typedSteps: Step[] = [
  { op: "load", files: ALL },
  { op: "select", selector: "#dirSel", value: "Surgery" },
  { op: "check", selector: "#optStaff", checked: true },
  { op: "type", selector: '[data-staff="coord"]', value: "Alex Lead" },
  { op: "type", selector: '[data-staff="mrPharm"]', value: "Jane Smith" },
  { op: "type", selector: '[data-staff="latePharm"]', value: "jane  smith" },
  { op: "type", selector: '[data-staff="mrTech"]', value: "n/a" },
  { op: "type", selector: '[data-staff="lateCover"]', value: "Ali Khan" },
  { op: "type", selector: '[data-staff="mrTrainee"]', value: "n/a" },
  {
    op: "type",
    selector: 'input[data-ward="DGC30"][data-key="medBords"]',
    value: "3",
  },
  {
    op: "type",
    selector: 'textarea[data-ward="DGC30"][data-key="am"]',
    value: "Jane Smith",
  },
  {
    op: "type",
    selector: 'textarea[data-ward="DGC30"][data-key="pm"]',
    value: "jane smith",
  },
  {
    op: "type",
    selector: 'textarea[data-ward="DGC31"][data-key="am"]',
    value: "Ali Khan",
  },
  {
    op: "type",
    selector: 'textarea[data-ward="DGC31"][data-key="pm"]',
    value: "n/a",
  },
  {
    op: "type",
    selector: 'textarea[data-ward="DGC33"][data-key="comment"]',
    value: 'Line one\nLine <b>two</b> & "quoted"',
  },
];

const detailSteps: Step[] = [
  { op: "load", files: ALL },
  { op: "check", selector: 'input[data-st="Hx"]', checked: false },
  { op: "check", selector: 'input[data-st="PRC"]', checked: false },
  { op: "click", selector: "#expandAll" },
  { op: "check", selector: "#optNotes", checked: true },
];

export const PUBLIC_SCENARIOS: Scenario[] = [
  {
    id: "txt-all",
    description:
      "Ward list, review list and ward list with history in one batch",
    source: "mock",
    steps: [{ op: "load", files: ALL }],
    capture: { views: BOTH_STAFF, email: true },
  },
  {
    id: "txt-wl-only",
    description: "Ward list only",
    source: "mock",
    steps: [{ op: "load", files: [MOCK.WL] }],
    capture: { views: BOTH_STAFF, email: true },
  },
  {
    id: "txt-wl-rl",
    description: "Ward list and review list",
    source: "mock",
    steps: [{ op: "load", files: [MOCK.WL, MOCK.RL] }],
    capture: { views: BOTH_STAFF, email: true },
  },
  {
    id: "txt-hx-only",
    description: "Ward list with history only",
    source: "mock",
    steps: [{ op: "load", files: [MOCK.HX] }],
    capture: { views: BOTH_STAFF, email: true },
  },
  {
    id: "txt-rl-only",
    description: "Review list only",
    source: "mock",
    steps: [{ op: "load", files: [MOCK.RL] }],
    capture: { views: BOTH_STAFF, email: true },
  },
  {
    id: "pdf-all",
    description: "PDF versions of the three reports in one batch",
    source: "mock",
    steps: [{ op: "load", files: [MOCK.WL_PDF, MOCK.RL_PDF, MOCK.HX_PDF] }],
    capture: { views: BOTH_STAFF, email: true },
  },
  {
    id: "txt-all-typed",
    description:
      "Staffing, pharmacist, boarders and comment boxes typed on the Surgery directorate",
    source: "mock",
    steps: typedSteps,
    capture: { views: [true], email: true },
  },
  {
    id: "txt-all-columns",
    description:
      "Column preferences hiding several columns, boarders enabled outside Surgery",
    source: "mock",
    columnPrefs: {
      surgery: { specialty: false, pts: false, hx18: false, medBords: false },
      general: { specialty: false, pts: false, hx18: false, medBords: true },
    },
    steps: [{ op: "load", files: ALL }],
    capture: { views: BOTH_STAFF, email: true },
  },
  {
    id: "txt-batches-wl-rl-hx",
    description:
      "Three separate drops: ward list, then review list, then ward list with history",
    source: "mock",
    steps: [
      { op: "load", files: [MOCK.WL] },
      { op: "load", files: [MOCK.RL] },
      { op: "load", files: [MOCK.HX] },
    ],
    capture: { views: BOTH_STAFF, email: true },
  },
  {
    id: "txt-batches-rl-then-wl",
    description: "Review list dropped before the ward list",
    source: "mock",
    steps: [
      { op: "load", files: [MOCK.RL] },
      { op: "load", files: [MOCK.WL] },
    ],
    capture: { views: BOTH_STAFF, email: true },
  },
  {
    id: "txt-clear-reload",
    description: "Load all, clear, then load the ward list again",
    source: "mock",
    steps: [
      { op: "load", files: ALL },
      { op: "click", selector: "#clearBtn" },
      { op: "load", files: [MOCK.WL] },
    ],
    capture: { views: [false], email: true },
  },
  {
    id: "details-filters",
    description: "Patient details: status filters, expand all, notes on",
    source: "mock",
    steps: detailSteps,
    capture: { views: BOTH_STAFF },
  },
  {
    id: "ward-codes-copy",
    description: "Copy ward codes and order types for the EMR",
    source: "mock",
    steps: [
      { op: "copy", selector: "#copyWards", msg: "#emrMsg", as: "copyWards" },
      { op: "copy", selector: "#copyOrders", msg: "#emrMsg", as: "copyOrders" },
    ],
    capture: {},
  },
  {
    id: "editors-initial",
    description: "No reports loaded: editor tables, app markup and navigation",
    source: "mock",
    steps: [],
    capture: { editors: true },
  },
];

export const PRIVATE_SCENARIOS: Scenario[] = [
  {
    id: "private-pdf-all",
    description: "Real PDF reports (private, never committed)",
    source: "private",
    steps: [
      {
        op: "load",
        files: ["dg06wardlist.pdf", "dg06reviewlist.pdf", "wardlistwithhx.pdf"],
      },
    ],
    capture: { views: BOTH_STAFF, email: true },
  },
  {
    id: "private-txt-all",
    description: "Real text reports (private, never committed)",
    source: "private",
    steps: [
      {
        op: "load",
        files: ["dg06wardlist", "dg06reviewlist.txt", "wardlistwithhx.txt"],
      },
    ],
    capture: { views: BOTH_STAFF, email: true },
  },
];
