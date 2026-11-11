// Lists the JSON paths that differ between two golden folders (or two golden files).
//   npm run compare -- tests/golden/legacy-html tests/golden/legacy-pcf
// Differences are grouped: raw-only (legacy-html instrumentation), host-text
// (status box, editor wording, markup) and UNEXPECTED (everything else).
import { readFile, readdir, stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import {
  classifyDiffs,
  diffJson,
  type Diff,
} from "../tests/support/compare.js";

async function loadPair(a: string, b: string): Promise<[string, string][]> {
  const sa = await stat(a);
  if (!sa.isDirectory()) return [[a, b]];
  const names = (await readdir(a))
    .filter((f) => f.endsWith(".json") && f !== "META.json")
    .sort();
  return names.map((n) => [join(a, n), join(b, n)]);
}

async function main(): Promise<void> {
  const [rawA, rawB] = process.argv.slice(2);
  if (!rawA || !rawB)
    throw new Error(
      "usage: compare-captures <folder-or-file> <folder-or-file>",
    );
  const pairs = await loadPair(resolve(rawA), resolve(rawB));
  let unexpectedTotal = 0;
  for (const [fa, fb] of pairs) {
    const a: unknown = JSON.parse(await readFile(fa, "utf8"));
    const b: unknown = JSON.parse(await readFile(fb, "utf8"));
    const groups = classifyDiffs(diffJson(a, b));
    const name = basename(fa);
    console.log(
      `${name}: raw-only ${groups["raw-only"].length}, host-text ${groups["host-text"].length}, UNEXPECTED ${groups.unexpected.length}`,
    );
    const show = (label: string, diffs: Diff[]) => {
      for (const d of diffs)
        console.log(`  [${label}] ${d.path}\n      a: ${d.a}\n      b: ${d.b}`);
    };
    show("host-text", groups["host-text"].slice(0, 20));
    show("UNEXPECTED", groups.unexpected);
    unexpectedTotal += groups.unexpected.length;
  }
  console.log(`Total UNEXPECTED differing paths: ${unexpectedTotal}`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
