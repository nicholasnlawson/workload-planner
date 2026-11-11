export interface Diff {
  path: string;
  a: string;
  b: string;
}

export type Category = "meta" | "raw-only" | "host-text" | "unexpected";

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function excerptOf(v: unknown): string {
  if (v === undefined) return "<missing>";
  if (typeof v === "string")
    return JSON.stringify(v.length > 120 ? `${v.slice(0, 120)}...` : v);
  const s = JSON.stringify(v) ?? String(v);
  return s.length > 120 ? `${s.slice(0, 120)}...` : s;
}

// Shows where two differing strings first disagree, so the cause is visible
export function stringDiffContext(a: string, b: string): string {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const from = Math.max(0, i - 60);
  return `at ${i}: ${JSON.stringify(a.slice(from, i + 60))} vs ${JSON.stringify(b.slice(from, i + 60))}`;
}

export function diffJson(a: unknown, b: unknown, path = ""): Diff[] {
  if (isObject(a) && isObject(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    return keys.flatMap((k) => diffJson(a[k], b[k], `${path}.${k}`));
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const n = Math.max(a.length, b.length);
    const out: Diff[] = [];
    if (a.length !== b.length)
      out.push({
        path: `${path}#length`,
        a: String(a.length),
        b: String(b.length),
      });
    for (let i = 0; i < n; i++)
      out.push(...diffJson(a[i], b[i], `${path}[${i}]`));
    return out;
  }
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (a === undefined || b === undefined || typeof a !== typeof b) {
    return [{ path, a: excerptOf(a), b: excerptOf(b) }];
  }
  if (typeof a === "string" && typeof b === "string") {
    return [{ path, a: stringDiffContext(a, b), b: "" }];
  }
  return [{ path, a: excerptOf(a), b: excerptOf(b) }];
}

// Keys that only the legacy-html target records (its instrumentation hooks)
const RAW_ONLY = /(^|\.)(statusRaw|pdfPages)\b|\.views\[\d+\]\.raw\b/;
// Host-provided wording: status box, editor legends and buttons, app markup (share bar and labels)
const HOST_TEXT = /^\.(statusDom|editors|markup|nav)\b/;
// Names of the target and scenario, which differ by definition
const META = /^\.(target|scenario|description)$/;

export function classify(path: string): Category {
  if (META.test(path)) return "meta";
  if (RAW_ONLY.test(path)) return "raw-only";
  if (HOST_TEXT.test(path)) return "host-text";
  return "unexpected";
}

export function classifyDiffs(diffs: Diff[]): Record<Category, Diff[]> {
  const out: Record<Category, Diff[]> = {
    meta: [],
    "raw-only": [],
    "host-text": [],
    unexpected: [],
  };
  for (const d of diffs) out[classify(d.path)].push(d);
  return out;
}
