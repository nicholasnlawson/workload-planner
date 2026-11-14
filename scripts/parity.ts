// Runs every scenario against the refactored products and compares them with
// the legacy goldens: new-browser with legacy-html, new-pcf with legacy-pcf.
//   npm run parity                      both (build them first)
//   npm run parity -- --only=new-browser
//   npm run parity -- --private         real reports (WP_PRIVATE_REPORTS):
//       compares with fresh legacy captures in tests/private/out; prints counts only
// Captures are written under tests/private/parity (git-ignored).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { launchChrome } from "../tests/support/chrome.js";
import { loadLists, withLegacySurgical } from "../tests/support/lists.js";
import {
  GOLDEN_DIR,
  NEW_ROOT,
  PRIVATE_OUT_DIR,
} from "../tests/support/paths.js";
import {
  PRIVATE_SCENARIOS,
  PUBLIC_SCENARIOS,
} from "../tests/support/scenarios.js";
import { runScenario, type Golden } from "../tests/support/runner.js";
import { newBrowserTarget, newPcfTarget } from "../tests/support/target-new.js";
import { diffJson, type Diff } from "../tests/support/compare.js";
import { acceptedDifference } from "../tests/support/accepted.js";

const isPrivate = process.argv.includes("--private");
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
const pairs = [
  { target: newBrowserTarget, legacy: "legacy-html" },
  { target: newPcfTarget, legacy: "legacy-pcf" },
].filter((p) => !only || only.split(",").includes(p.target.name));
const OUT = join(NEW_ROOT, "tests", "private", "parity");

async function main(): Promise<void> {
  const lists = withLegacySurgical(await loadLists());
  const scenarios = isPrivate ? PRIVATE_SCENARIOS : PUBLIC_SCENARIOS;
  let failures = 0;
  for (const { target: factory, legacy } of pairs) {
    const target = await factory.prepare(lists);
    try {
      for (const scenario of scenarios) {
        const chrome = await launchChrome();
        let got: Golden;
        try {
          got = await runScenario(chrome, target, scenario);
        } finally {
          await chrome.close();
        }
        await mkdir(join(OUT, factory.name), { recursive: true });
        await writeFile(
          join(OUT, factory.name, `${scenario.id}.json`),
          `${JSON.stringify(got, null, 2)}\n`,
        );
        const wantFile = join(
          isPrivate ? PRIVATE_OUT_DIR : GOLDEN_DIR,
          legacy,
          `${scenario.id}.json`,
        );
        const want = JSON.parse(await readFile(wantFile, "utf8")) as Golden;
        const diffs = diffJson(want, got).filter(
          (d: Diff) =>
            !acceptedDifference(factory.name, scenario.id, d, want, got),
        );
        if (diffs.length) failures++;
        console.log(
          `${factory.name.padEnd(12)} ${scenario.id.padEnd(24)} ${diffs.length ? `FAIL ${diffs.length} differing paths` : "PASS"}`,
        );
        // Real reports: paths only, never contents
        for (const d of diffs.slice(0, 8))
          console.log(
            isPrivate ? `    ${d.path}` : `    ${d.path}\n      ${d.a} ${d.b}`,
          );
      }
    } finally {
      await target.dispose();
    }
  }
  if (failures) {
    console.log(`${failures} scenario(s) differ from the legacy goldens`);
    process.exitCode = 1;
  } else console.log("All scenarios match the legacy goldens");
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
