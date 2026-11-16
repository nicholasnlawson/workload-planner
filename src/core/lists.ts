// =====================================================================
// WARD DIRECTORY, CRITICAL MEDICINES, HIGH-RISK CONDITIONS AND SURGEONS
// =====================================================================
// Reading the four editable lists into the planner, and the rules used to
// match critical medicines (in unreviewed prescriptions) and high-risk
// conditions (in past medical history).
import type {
  Condition,
  CriticalMed,
  ListException,
  ListKind,
  ReviewItem,
  State,
} from "./types";
import {
  DEFAULT_SURGICAL_WARDS,
  LISTS,
  SURGERY_DIRECTORATES,
} from "./constants";
import { setDirSettings } from "./settings";
import { clean, norm, splitList, wordsRe } from "./util";

// Entries of a list as saved (before they are read in)
export type RawEntry = Record<string, unknown>;

// Surgeons and the mnemonic shown in the ward list's Consultant column.
// On surgical wards, a patient whose consultant mnemonic isn't on this
// list is a medical boarder.
export function setSurgeons(
  s: State,
  list: RawEntry[] | null | undefined,
  label: string | null,
): void {
  s.surgeons = (list || [])
    .map((r) => ({
      name: clean(r.name),
      specialty: clean(r.specialty),
      mnemonic: norm(r.mnemonic),
    }))
    .filter((r) => r.mnemonic);
  s.surgMnemonics = new Set(s.surgeons.map((r) => r.mnemonic));
  s.surgFile = label;
}

export function setDirectory(
  s: State,
  list: RawEntry[] | null | undefined,
  label: string | null,
): void {
  s.directory = (list || [])
    .map((r) => {
      const ward = norm(r.ward),
        directorate = clean(r.directorate) || "Unassigned";
      return {
        ward,
        display: clean(r.display) || ward,
        specialty: clean(r.specialty),
        directorate,
        partOf: clean(r.partOf),
        // Saved before the Surgical ward tick box: see DEFAULT_SURGICAL_WARDS
        surgical:
          typeof r.surgical === "boolean"
            ? r.surgical
            : SURGERY_DIRECTORATES.includes(directorate.toLowerCase()) ||
              DEFAULT_SURGICAL_WARDS.includes(ward),
      };
    })
    .filter((r) => r.ward);
  s.dirFile = label;
}

// =====================================================================
// CRITICAL MEDICINE MATCHING AND EXCEPTION RULES
// =====================================================================
// When a patient has not yet had a medicines history completed (Hx),
// their unreviewed prescriptions are checked against the critical
// medicines list.
//
// However, some prescriptions for a critical medicine should NOT be
// flagged (for example, low-dose Enoxaparin 40 MG used routinely for
// clot prevention rather than full treatment). Each critical medicine
// can have "exceptions" — rules that stop a matching prescription from
// being flagged as critical.
//
// Each exception is stored as { "rule": key, "value": "..." } and checks
// one of the parts of a review list item:
//   drug name    - the drug name column (e.g. "Enoxaparin 40 MG/0.4 ML Syringe")
//   prescription - drug name, dose, directions, and type combined
//   dose         - the prescribed dose (e.g. "40 MG", "1-2 TABLET")
//   type         - the prescription type code (SCH, PRN, ONCE, etc.)
export const rxText = (i: ReviewItem): string =>
  [i.med, i.dose, i.directions, i.type].filter(Boolean).join(" ");
// Conversion table so doses can be compared even if written in different
// units (e.g. 500 MICROGRAM vs 0.5 MG, or 1000 ML vs 1 L).
const UNITS: Record<string, [string, number]> = {
  NG: ["mass", 1e-6],
  NANOGRAM: ["mass", 1e-6],
  MCG: ["mass", 1e-3],
  UG: ["mass", 1e-3],
  MICROGRAM: ["mass", 1e-3],
  MG: ["mass", 1],
  MILLIGRAM: ["mass", 1],
  G: ["mass", 1e3],
  GM: ["mass", 1e3],
  GRAM: ["mass", 1e3],
  ML: ["vol", 1],
  L: ["vol", 1e3],
  LITRE: ["vol", 1e3],
  UNIT: ["unit", 1],
  IU: ["unit", 1],
};
interface Dose {
  nums: number[];
  unit: string;
  conv: [string, number] | undefined;
}
export function parseDose(s: unknown): Dose | null {
  const m = String(s || "")
    .toUpperCase()
    .match(/^\s*([\d.,\s\-–]*\d)\s*([A-Z]*)/);
  if (!m) return null;
  const nums = (m[1].match(/\d[\d,]*(?:\.\d+)?|\.\d+/g) || []).map((n) =>
    Number(n.replace(/,/g, "")),
  );
  const u = m[2].replace(/S$/, "");
  return nums.length ? { nums, unit: u, conv: UNITS[u] } : null;
}
// Dose numbers in the rule's unit (null if the units can't be compared)
export function doseIn(dose: Dose, unit: Dose | "" | null): number[] | null {
  if (!unit) return dose.nums;
  if (dose.unit === unit.unit) return dose.nums;
  if (!dose.conv || !unit.conv || dose.conv[0] !== unit.conv[0]) return null;
  const [, f] = unit.conv;
  return dose.nums.map((n) => (n * (dose.conv as [string, number])[1]) / f);
}

// An exception type: compile(value) returns a test, or a falsy value if
// the value can't be used with this rule
export interface Rule<T> {
  label: string;
  kind: string;
  placeholder: string;
  compile: (v: string) => ((i: T) => boolean) | null | false | 0 | "";
}
const doseRule = (cmp: (nums: number[], lim: number) => boolean) => ({
  kind: "dose",
  placeholder: "e.g. 40 MG",
  compile: (v: string) => {
    const lim = parseDose(v);
    return (
      lim &&
      lim.nums.length === 1 &&
      ((i: ReviewItem) => {
        const d = parseDose(i.dose);
        const nums = d && doseIn(d, lim.unit && lim);
        return !!nums && cmp(nums, lim.nums[0]);
      })
    );
  },
});
const wordRule = <T>(part: (i: T) => string, has: boolean) => ({
  kind: "words",
  placeholder: "words, separated by commas",
  compile: (v: string) => {
    const w = splitList(v).filter(Boolean);
    if (!w.length) return null;
    const re = wordsRe(w);
    return (i: T) => re.test(part(i)) === has;
  },
});
export const CRIT_RULES: Record<string, Rule<ReviewItem>> = {
  nameHas: {
    label: "Drug name contains",
    ...wordRule((i: ReviewItem) => i.med, true),
  },
  nameLacks: {
    label: "Drug name does not contain",
    ...wordRule((i: ReviewItem) => i.med, false),
  },
  rxHas: {
    label: "Full prescription contains",
    ...wordRule(rxText, true),
  },
  rxLacks: {
    label: "Full prescription does not contain",
    ...wordRule(rxText, false),
  },
  // A dose range (e.g. 20-40 MG) counts as at or below only if all of it is
  doseAtMost: {
    label: "Dose is at or below",
    ...doseRule((nums, lim) => Math.max(...nums) <= lim),
  },
  doseAtLeast: {
    label: "Dose is at or above",
    ...doseRule((nums, lim) => Math.min(...nums) >= lim),
  },
  typeIs: {
    label: "Prescription type is",
    kind: "type",
    placeholder: "e.g. PRN (or SCH, ONCE)",
    compile: (v: string) => {
      const t = splitList(v.toUpperCase()).filter(Boolean);
      return (
        t.length &&
        ((i: ReviewItem) => t.includes(String(i.type).toUpperCase()))
      );
    },
  },
};
export const ruleText = (
  x: ListException,
  rules: Record<string, Rule<never>> = CRIT_RULES as Record<
    string,
    Rule<never>
  >,
): string => `${rules[x.rule].label.toLowerCase()} ${x.value}`;

// Reads a critical medicines or high-risk conditions list: each entry's
// name, aliases and exceptions (compiled into tests using the given
// rules). Exceptions that can't be understood are listed in problems.
function compileList<T>(
  list: unknown[] | null | undefined,
  rules: Record<string, Rule<T>>,
  problems: string[],
) {
  return (list || [])
    .map((m) => (typeof m === "string" ? { name: m } : (m as RawEntry) || {}))
    .map((m) => {
      const name = clean(m.name);
      if (!name) return null;
      const aliases = ((m.aliases as unknown[]) || [])
        .map(clean)
        .filter(Boolean);
      const exceptions: ListException[] = [],
        tests: { x: ListException; test: (i: T) => boolean }[] = [];
      for (const x of (m.exceptions as Partial<ListException>[]) || []) {
        const rule = rules[(x && x.rule) as string];
        const value = clean(x && x.value);
        const test = rule && rule.compile(value);
        if (!test) {
          problems.push(
            `${name}: exception ${JSON.stringify(x)} not understood, so ignored.`,
          );
          continue;
        }
        exceptions.push({ rule: x.rule as string, value });
        tests.push({ x: exceptions[exceptions.length - 1], test });
      }
      return { name, aliases, exceptions, tests };
    })
    .filter((e) => e !== null);
}

// Names and aliases are matched as whole words (any case) in the drug name
export function setCritical(
  s: State,
  list: unknown[] | null | undefined,
  label: string | null,
): void {
  s.critProblems = [];
  s.critical = compileList(list, CRIT_RULES, s.critProblems).map(
    (c): CriticalMed => ({ ...c, re: wordsRe([c.name, ...c.aliases]) }),
  );
  s.critFile = label;
}

// Checks a patient's unreviewed prescriptions against the critical
// medicines list. For each critical medicine that matches by drug name
// or alias, it separates the prescriptions into "hits" (flagged as
// CRITICAL MEDS) and "skipped" (not flagged because an exception rule
// applied, along with which rule excluded it).
export const criticalMeds = (s: State, items: ReviewItem[]) =>
  s.critical
    .map((c) => {
      const hits: ReviewItem[] = [],
        skipped: { item: ReviewItem; x: ListException }[] = [];
      for (const i of items.filter((i) => c.re.test(i.med))) {
        const t = c.tests.find((t) => t.test(i));
        if (t) skipped.push({ item: i, x: t.x });
        else hits.push(i);
      }
      return { c, hits, skipped };
    })
    .filter((r) => r.hits.length || r.skipped.length);

// =====================================================================
// HIGH-RISK CONDITION MATCHING (PAST MEDICAL HISTORY)
// =====================================================================
// When a "ward list with history" is loaded, each Hx patient's past
// medical history lines are checked against the high-risk conditions
// list. History is typed by hand, so names and aliases are compared
// word by word:
// - Case, punctuation and apostrophes are ignored, and a plural "s" is
//   dropped from longer words, so "Parkinson's", "parkinsons" and
//   "PARKINSON" all read as "parkinson".
// - Words of 6 or more letters may have one typing mistake (a missing,
//   extra, wrong or swapped letter), or two for words of 9 or more
//   letters, as long as the first letter is right. Shorter words,
//   abbreviations and anything containing a number must match exactly
//   (so "type 1" never matches "type 2"). Matches that needed this
//   allowance are shown with a "?" so they can be checked.
// Exceptions work like those for critical medicines, but check the
// history line the condition was found on.
const condWords = (s: unknown): string[] =>
  String(s ?? "")
    .toLowerCase()
    .replace(/['\u2018\u2019`]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => (w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w));
const typoLimit = (w: string) =>
  /\d/.test(w) ? 0 : w.length >= 9 ? 2 : w.length >= 6 ? 1 : 0;
// Number of single-letter edits (insert, delete, change, or swap two
// neighbouring letters) needed to turn one word into the other; stops
// counting once it is over max
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [],
    prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
    }
    if (Math.min(...cur) > max) return max + 1;
    [prev2, prev] = [prev, cur];
  }
  return prev[b.length];
}
// 0 = same word, 1 = within the typing-mistake allowance, -1 = no match
const wordMatch = (term: string, word: string) => {
  if (term === word) return 0;
  const max = typoLimit(term);
  return max && term[0] === word[0] && editDistance(term, word, max) <= max
    ? 1
    : -1;
};
// Looks for a name or alias (as a list of words) among a history
// line's words. Returns null, or { fuzzy, text } where text is the
// words found (an exact match is preferred over a fuzzy one).
export function findTerm(
  term: string[],
  words: string[],
): { fuzzy: boolean; text: string } | null {
  let best: { fuzzy: boolean; text: string } | null = null;
  for (let i = 0; i + term.length <= words.length; i++) {
    const m = term.map((t, k) => wordMatch(t, words[i + k]));
    if (m.includes(-1)) continue;
    const found = {
      fuzzy: m.includes(1),
      text: words.slice(i, i + term.length).join(" "),
    };
    if (!found.fuzzy) return found;
    best ||= found;
  }
  return best;
}
export const COND_RULES: Record<string, Rule<string>> = {
  lineHas: {
    label: "History line contains",
    ...wordRule((line: string) => line, true),
  },
  lineLacks: {
    label: "History line does not contain",
    ...wordRule((line: string) => line, false),
  },
};
export function setConditions(
  s: State,
  list: unknown[] | null | undefined,
  label: string | null,
): void {
  s.condProblems = [];
  s.conditions = compileList(list, COND_RULES, s.condProblems).map(
    (c): Condition => ({
      ...c,
      terms: [c.name, ...c.aliases].map(condWords).filter((t) => t.length),
    }),
  );
  s.condFile = label;
}
// Checks a patient's history lines against the high-risk conditions
// list. For each condition found, "hits" are the lines it was found on
// ({ line, fuzzy, text }) and "skipped" the lines where an exception
// applied ({ line, x }).
export const highRiskConditions = (s: State, lines: string[]) => {
  const split = lines.map((line) => ({ line, words: condWords(line) }));
  return s.conditions
    .map((c) => {
      const hits: { line: string; fuzzy: boolean; text: string }[] = [],
        skipped: { line: string; x: ListException }[] = [];
      for (const { line, words } of split) {
        const found = c.terms
          .map((t) => findTerm(t, words))
          .filter((f) => f !== null);
        if (!found.length) continue;
        const t = c.tests.find((t) => t.test(line));
        if (t) skipped.push({ line, x: t.x });
        else
          hits.push({
            line,
            ...(found.find((f) => !f.fuzzy) || found[0]),
          });
      }
      return { c, hits, skipped };
    })
    .filter((r) => r.hits.length || r.skipped.length);
};

// Reads one of the lists into the planner (label: where it came from,
// shown in the status box; null if it couldn't be read)
export function loadList(
  s: State,
  kind: ListKind,
  list: unknown[] | null | undefined,
  label: string | null,
): void {
  if (kind === "dir") setDirectory(s, list as RawEntry[], label);
  else if (kind === "crit") setCritical(s, list, label);
  else if (kind === "cond") setConditions(s, list, label);
  else if (kind === "dset") setDirSettings(s, list, label);
  else setSurgeons(s, list as RawEntry[], label);
}

// Formats a list back into the exact JavaScript file format needed for
// "ward_directory.js", "critical_meds.js" etc. (one JSON entry per line)
export function dataFileText(kind: ListKind, items: unknown[]): string {
  const f = LISTS[kind];
  return (
    `// ${f.title} for the Pharmacy Workload Planner.\n` +
    `// Edit it on the "${f.page}" page of Workload Planner.html. If editing by hand,\n` +
    `// keep the JSON format: double quotes, and a comma after every entry but the last.\n` +
    `window.${f.global} = {\n  "${f.key}": [\n` +
    items.map((i) => "    " + JSON.stringify(i)).join(",\n") +
    `\n  ]\n};\n`
  );
}
