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
import type { ListException, ListKind, State } from "./types";
import { clean, norm, partKey } from "./util";

export interface EditorConfig {
  label: string;
  page: string;
  // [field, heading, wraps onto more lines (or "check": a tick box)]
  fields: [string, string, (boolean | "check")?][];
  ordered?: boolean;
  rules?: Record<string, Rule<never>>;
  // ids of the search box and "only with exceptions" checkbox
  search?: string;
  onlyExc?: string;
  // Field suggestions: field -> datalist id
  lists?: Record<string, string>;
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
};

// A row of an editor table (all fields as typed)
export interface DraftRow {
  [field: string]: unknown;
  exceptions?: ListException[];
  _new?: boolean;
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
        `"${kind === "dir" ? key : kind === "surg" ? `${item.name} (${item.mnemonic})` : item.name}" is already on row ${(seen.get(key) as number) + 1}.`,
      );
    seen.set(key, i);
    items.push(item);
  });
  const az = (a: unknown, b: unknown) =>
    String(a).localeCompare(String(b), "en", { sensitivity: "base" });
  if (kind === "surg")
    items.sort((a, b) => az(a.specialty, b.specialty) || az(a.name, b.name));
  else if (kind !== "dir") items.sort((a, b) => az(a.name, b.name));
  return { items, errors, bad };
}
