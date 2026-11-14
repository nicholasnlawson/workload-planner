// =====================================================================
// WARD DIRECTORY AND LIST EDITORS (THE DATA SIDE)
// =====================================================================
// Each editor works on a temporary copy ("drafts") of the list so staff
// can add, edit, reorder, or delete rows freely without affecting the
// planner until they click "Save". validateDraft() checks the draft
// before saving (for example, checking for blank or duplicate names,
// spaces in ward codes, or invalid exception values) and returns the
// cleaned list, or the rows with problems. The critical medicines and
// high-risk conditions editors work the same way; "rules" are the
// exception types offered.
import { COND_RULES, CRIT_RULES, type Rule } from "./lists";
import {
  BUILTIN_CUTOFFS,
  bandsProblem,
  cleanStaff,
  CUTOFF_FIELDS,
  cutoffProblem,
  DEFAULT_DIRECTORATE,
  parseBands,
  staffProblem,
} from "./settings";
import type {
  Cutoffs,
  ListException,
  ListKind,
  StaffGrid,
  State,
} from "./types";
import { clean, norm, partKey } from "./util";

export interface EditorConfig {
  label: string;
  page: string;
  // [field, heading, wraps onto more lines (or "check": a tick box,
  // "cols": a button choosing the default columns, "staff": a button
  // laying out the staffing table)]
  fields: [string, string, (boolean | "check" | "cols" | "staff")?][];
  ordered?: boolean;
  rules?: Record<string, Rule<never>>;
  // ids of the search box and "only with exceptions" checkbox
  search?: string;
  onlyExc?: string;
  // Field suggestions: field -> datalist id
  lists?: Record<string, string>;
  // Hover text on column headings: field -> text
  tips?: Record<string, string>;
  sortable?: boolean;
}

export const ED: Record<ListKind, EditorConfig> = {
  dir: {
    label: "ward",
    page: "directory",
    fields: [
      ["ward", "Ward code"],
      ["display", "Display name"],
      ["specialty", "Specialty"],
      ["directorate", "Directorate"],
      ["partOf", "Part of (combined ward)"],
      ["surgical", "Surgical ward", "check"],
    ],
    ordered: true,
    lists: { directorate: "dirDirectorates", partOf: "dirParts" },
  },
  crit: {
    label: "medicine",
    page: "medicines",
    fields: [
      ["name", "Medicine", true],
      ["aliases", "Aliases (separate with commas)", true],
    ],
    rules: CRIT_RULES as Record<string, Rule<never>>,
    search: "medSearch",
    onlyExc: "medOnlyExc",
  },
  cond: {
    label: "condition",
    page: "conditions",
    fields: [
      ["name", "Condition", true],
      ["aliases", "Aliases (separate with commas)", true],
    ],
    rules: COND_RULES as Record<string, Rule<never>>,
    search: "condSearch",
    onlyExc: "condOnlyExc",
  },
  surg: {
    label: "surgeon",
    page: "surgeons",
    fields: [
      ["name", "Surgeon"],
      ["specialty", "Specialty"],
      ["mnemonic", "Mnemonic"],
    ],
    search: "surgSearch",
    lists: { specialty: "surgSpecialties" },
    sortable: true,
  },
  dset: {
    label: "directorate",
    page: "settings",
    fields: [
      ["directorate", "Directorate"],
      ["hxBands", "Hx time bands (hrs each band starts)"],
      ["priHrs", "PRI patients over (hrs)"],
      ["notRvDays", "Patients not r/v over (days)"],
      ["unrevHrs", "Unreviewed meds over (hrs)"],
      ["unrevDays", "Unreviewed meds over (days)"],
      ["columns", "Default columns", "cols"],
      ["staff", "Staffing table", "staff"],
    ],
    lists: { directorate: "dsetDirectorates" },
    tips: {
      hxBands:
        "Patients needing a history: the hours since admission at which each Hx column starts",
      priHrs:
        "Patients with status PRI last updated more than this many hours before the ward list (PRI >24 hrs column)",
      notRvDays:
        "Patients whose status was last reviewed more than this many days before the ward list (Not r/v >1 week column)",
      unrevHrs:
        "Unreviewed medicines (review list items) prescribed more than this many hours before the review list was run (Unreviewed items >48 hrs column)",
      unrevDays:
        "Unreviewed medicines (review list items) prescribed more than this many days before the review list was run (Unreviewed items >7 days column)",
      columns: "The workload table columns everyone sees by default",
      staff:
        "The boxes shown above the workload table when 'Include staffing & pharmacist allocation' is ticked, and where each goes",
    },
  },
};

// A row of an editor table (all fields as typed)
export interface DraftRow {
  [field: string]: unknown;
  exceptions?: ListException[];
  _new?: boolean;
  // The directorate settings' default row (can't be renamed or deleted)
  _fixed?: boolean;
}

// The cut-offs a directorate settings row gives as typed (a box that is
// blank or can't be used falls back to the default row, then built-in)
export function draftCutoffs(
  row: DraftRow,
  defaultRow: DraftRow | undefined,
): Cutoffs {
  const bands = (r: DraftRow | undefined) => {
    const b = r && clean(r.hxBands) ? parseBands(r.hxBands) : null;
    return b && !bandsProblem(b) ? b : undefined;
  };
  const num = (r: DraftRow | undefined, f: string) => {
    const v = clean(r?.[f]);
    return /^\d+$/.test(v) && !cutoffProblem(Number(v)) ? Number(v) : undefined;
  };
  const out: Cutoffs = {
    ...BUILTIN_CUTOFFS,
    hxBands: bands(row) ?? bands(defaultRow) ?? BUILTIN_CUTOFFS.hxBands,
  };
  for (const [f] of CUTOFF_FIELDS)
    out[f] = num(row, f) ?? num(defaultRow, f) ?? BUILTIN_CUTOFFS[f];
  return out;
}

// What a blank box in the directorate settings uses: the default row's
// value for a directorate, the built-in value for the default row
export function settingsPlaceholder(
  f: string,
  row: DraftRow,
  defaultRow: DraftRow | undefined,
): string {
  const inherited = row._fixed ? "" : clean(defaultRow?.[f]);
  if (inherited) return inherited;
  const b = BUILTIN_CUTOFFS[f as keyof typeof BUILTIN_CUTOFFS];
  return Array.isArray(b) ? b.join(", ") : b === undefined ? "" : String(b);
}

// Names sort without their title (Mr, Mr., Miss / Mrs, Dr, ...)
const RE_TITLE =
  /^(?:(?:mr|mrs|miss|ms|mx|dr|prof|professor|sir|dame|lady)\.?\s*(?:\/\s*)?)+/i;
const sortKey = (f: string, v: unknown) =>
  f === "name" ? clean(v).replace(RE_TITLE, "") : clean(v);
// Column sort chosen by clicking a heading on the Surgeon mnemonics
// page ({ f, desc }); the display order only, not saved
export function applySort(
  rows: DraftRow[],
  sort: { f: string; desc: boolean } | null,
): void {
  if (!sort) return;
  rows.sort(
    (a, b) =>
      (sort.desc ? -1 : 1) *
      sortKey(sort.f, a[sort.f]).localeCompare(
        sortKey(sort.f, b[sort.f]),
        "en",
        {
          sensitivity: "base",
        },
      ),
  );
}

// A fresh draft of a list, from what the planner has loaded
export function draftOf(s: State, kind: ListKind): DraftRow[] {
  if (kind === "dset") {
    const rows: DraftRow[] = s.dirSettings.map((d) => ({
      directorate: d.directorate,
      hxBands: d.hxBands ? d.hxBands.join(", ") : "",
      ...Object.fromEntries(CUTOFF_FIELDS.map(([f]) => [f, d[f] ?? ""])),
      columns: d.columns ? { ...d.columns } : undefined,
      staff: d.staff ? cleanStaff(d.staff) : undefined,
    }));
    const i = rows.findIndex((r) => r.directorate === DEFAULT_DIRECTORATE);
    const def =
      i < 0
        ? {
            directorate: DEFAULT_DIRECTORATE,
            hxBands: "",
            ...Object.fromEntries(CUTOFF_FIELDS.map(([f]) => [f, ""])),
          }
        : rows.splice(i, 1)[0];
    return [{ ...def, _fixed: true }, ...rows];
  }
  return kind === "dir"
    ? s.directory.map((d) => ({ ...d }))
    : kind === "surg"
      ? s.surgeons.map((r) => ({ ...r }))
      : (kind === "crit" ? s.critical : s.conditions).map((c) => ({
          name: c.name,
          aliases: c.aliases.join(", "),
          exceptions: c.exceptions.map((x) => ({ ...x })),
        }));
}

const splitAliases = (s: unknown) => String(s).split(",").map(clean);

// Check the draft; returns the cleaned list, or the problems found.
// dirDraft is the ward directory draft (Part of names mustn't be ward codes).
export function validateDraft(
  kind: ListKind,
  rows: DraftRow[],
  dirDraft: DraftRow[],
): { items: Record<string, unknown>[]; errors: string[]; bad: Set<number> } {
  const errors: string[] = [],
    bad = new Set<number>(),
    seen = new Map<string, number>(),
    items: Record<string, unknown>[] = [];
  const codes = new Set(dirDraft.map((r) => norm(r.ward)));
  rows.forEach((r, i) => {
    const fail = (msg: string) => {
      errors.push(`Row ${i + 1}: ${msg}`);
      bad.add(i);
    };
    if (
      ED[kind].fields.every(([f, , t]) => t === "check" || !clean(r[f])) &&
      !(r.exceptions || []).length
    )
      return;
    let item: Record<string, unknown>, key: string;
    if (kind === "dir") {
      item = {
        ward: norm(r.ward),
        display: clean(r.display) || norm(r.ward),
        specialty: clean(r.specialty),
        directorate: clean(r.directorate) || "Unassigned",
      };
      const partOf = clean(r.partOf);
      if (partOf) item.partOf = partOf;
      item.surgical = r.surgical === true;
      key = item.ward as string;
      if (!key) return fail("the ward code is missing.");
      if (/\s/.test(key)) return fail(`ward code "${key}" contains a space.`);
      if (partOf && codes.has(partKey(partOf)))
        return fail(
          `"Part of" name "${partOf}" is the same as a ward code; use a different name.`,
        );
    } else if (kind === "surg") {
      // The same mnemonic may be listed under more than one name
      item = {
        name: clean(r.name),
        specialty: clean(r.specialty),
        mnemonic: norm(r.mnemonic),
      };
      if (!item.name) return fail("the surgeon's name is missing.");
      if (!item.mnemonic) return fail("the mnemonic is missing.");
      if (/\s/.test(item.mnemonic as string))
        return fail(`mnemonic "${item.mnemonic}" contains a space.`);
      key = `${(item.name as string).toLowerCase()}|${item.mnemonic}`;
    } else if (kind === "dset") {
      const directorate = r._fixed ? DEFAULT_DIRECTORATE : clean(r.directorate);
      if (!directorate) return fail("the directorate is missing.");
      if (!r._fixed && directorate === DEFAULT_DIRECTORATE)
        return fail(
          `"${DEFAULT_DIRECTORATE}" is the default row's name; use the directorate's name.`,
        );
      item = { directorate };
      const bands = clean(r.hxBands);
      if (bands) {
        const b = parseBands(bands);
        const p = b ? bandsProblem(b) : "use whole numbers of hours";
        if (p)
          return fail(
            `Hx time bands "${bands}": ${p} (e.g. 18, 24, 48 for 18-24, 24-48 and >48 hrs).`,
          );
        item.hxBands = b;
      }
      for (const [f, unit] of CUTOFF_FIELDS) {
        const v = clean(r[f]);
        if (!v) continue;
        const n = /^\d+$/.test(v) ? Number(v) : NaN;
        if (cutoffProblem(n))
          return fail(
            `${(ED.dset.fields.find((x) => x[0] === f) as [string, string])[1]} "${v}": use a whole number of ${unit} above 0.`,
          );
        item[f] = n;
      }
      if (r.columns && typeof r.columns === "object")
        item.columns = { ...(r.columns as Record<string, boolean>) };
      if (r.staff && typeof r.staff === "object") {
        const p = staffProblem(r.staff);
        if (p) return fail(`staffing table: ${p}.`);
        item.staff = cleanStaff(r.staff as StaffGrid);
      }
      key = directorate.toLowerCase();
    } else {
      const name = clean(r.name);
      if (!name) return fail(`the ${ED[kind].label} name is missing.`);
      const lower = new Set([name.toLowerCase()]);
      const exceptions: ListException[] = [];
      const rules = ED[kind].rules as Record<string, Rule<never>>;
      for (const x of r.exceptions || []) {
        const rule = rules[x.rule];
        const value =
          rule.kind === "type" ? clean(x.value).toUpperCase() : clean(x.value);
        if (!value)
          return fail(
            `the exception "${rule.label}" needs a value (${rule.placeholder}).`,
          );
        if (!rule.compile(value))
          return fail(
            `"${value}" doesn't work with "${rule.label}" (${rule.placeholder}).`,
          );
        exceptions.push({ rule: x.rule, value });
      }
      item = {
        name,
        aliases: splitAliases(r.aliases).filter(
          (a) => a && !lower.has(a.toLowerCase()) && lower.add(a.toLowerCase()),
        ),
        ...(exceptions.length ? { exceptions } : {}),
      };
      key = name.toLowerCase();
    }
    if (seen.has(key))
      return fail(
        `"${kind === "dir" ? key : kind === "surg" ? `${item.name} (${item.mnemonic})` : kind === "dset" ? item.directorate : item.name}" is already on row ${(seen.get(key) as number) + 1}.`,
      );
    seen.set(key, i);
    items.push(item);
  });
  const az = (a: unknown, b: unknown) =>
    String(a).localeCompare(String(b), "en", { sensitivity: "base" });
  const isDefault = (r: Record<string, unknown>) =>
    Number(r.directorate === DEFAULT_DIRECTORATE);
  if (kind === "surg")
    items.sort((a, b) => az(a.specialty, b.specialty) || az(a.name, b.name));
  else if (kind === "dset")
    items.sort(
      (a, b) => isDefault(b) - isDefault(a) || az(a.directorate, b.directorate),
    );
  else if (kind !== "dir") items.sort((a, b) => az(a.name, b.name));
  return { items, errors, bad };
}
