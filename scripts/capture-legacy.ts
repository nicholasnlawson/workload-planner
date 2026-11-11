// Runs every scenario against the legacy targets and writes the goldens.
//   npm run capture:legacy              regenerate tests/golden/<target>/*.json and META.json
//   npm run capture:legacy -- --private real reports (env WP_PRIVATE_REPORTS), output under tests/private/out
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import { launchChrome } from "../tests/support/chrome.js";
import { loadLists } from "../tests/support/lists.js";
import {
  GOLDEN_DIR,
  LEGACY_HTML,
  LEGACY_PCF_SRC,
  LEGACY_ROOT,
  MOCK_DIR,
  NEW_ROOT,
  PRIVATE_OUT_DIR,
  PRIVATE_REPORTS_DIR,
} from "../tests/support/paths.js";
import {
  PRIVATE_SCENARIOS,
  PUBLIC_SCENARIOS,
  type Scenario,
} from "../tests/support/scenarios.js";
import { runScenario, type Golden } from "../tests/support/runner.js";
import { legacyHtmlTarget } from "../tests/support/target-legacy-html.js";
import { legacyPcfTarget } from "../tests/support/target-legacy-pcf.js";
import type { TargetFactory } from "../tests/support/target.js";
import { diffJson, classifyDiffs } from "../tests/support/compare.js";
import { FROZEN_ISO, TZ } from "../tests/support/time.js";

const exec = promisify(execFile);
const TARGETS: TargetFactory[] = [legacyHtmlTarget, legacyPcfTarget];
const sha256 = async (file: string) =>
  createHash("sha256")
    .update(await readFile(file))
    .digest("hex");

async function writeGolden(dir: string, golden: Golden): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, `${golden.scenario}.json`),
    `${JSON.stringify(golden, null, 2)}\n`,
  );
}

async function writeMeta(
  chromeVersion: string,
  scenarioIds: string[],
): Promise<void> {
  const git = async (args: string[]) =>
    (await exec("git", ["-C", LEGACY_ROOT, ...args])).stdout.trim();
  const hashes: Record<string, string> = {
    "legacy/Workload Planner.html": await sha256(LEGACY_HTML),
    "legacy/PowerApp/WorkloadPlannerPCF/WorkloadPlanner/planner.ts":
      await sha256(join(LEGACY_PCF_SRC, "WorkloadPlanner", "planner.ts")),
  };
  for (const f of (await readdir(MOCK_DIR)).sort()) {
    hashes[`tests/fixtures/mock/${f}`] = await sha256(join(MOCK_DIR, f));
  }
  const meta = {
    legacyCommit: await git(["rev-parse", "HEAD"]),
    legacyWorkingTreeChanges: (await git(["status", "--short"]))
      .split("\n")
      .filter(Boolean),
    frozenTime: FROZEN_ISO,
    timezone: TZ,
    chromeVersion,
    node: process.version,
    targets: TARGETS.map((t) => t.name),
    scenarios: scenarioIds,
    sha256: hashes,
  };
  await writeFile(
    join(GOLDEN_DIR, "META.json"),
    `${JSON.stringify(meta, null, 2)}\n`,
  );
}

// Each scenario gets its own browser profile, so nothing (localStorage, IndexedDB)
// carries over from one scenario, target or run to the next
async function runAll(
  scenarios: Scenario[],
  outDir: (target: string) => string,
) {
  const lists = await loadLists();
  const results = new Map<string, Map<string, Golden>>();
  let chromeVersion = "";
  for (const factory of TARGETS) {
    const target = await factory.prepare(lists);
    const byScenario = new Map<string, Golden>();
    try {
      for (const scenario of scenarios) {
        const chrome = await launchChrome();
        chromeVersion = chrome.version;
        try {
          const golden = await runScenario(chrome, target, scenario);
          byScenario.set(scenario.id, golden);
          await writeGolden(outDir(factory.name), golden);
          console.log(`${factory.name.padEnd(12)} ${scenario.id}`);
        } finally {
          await chrome.close();
        }
      }
    } finally {
      await target.dispose();
    }
    results.set(factory.name, byScenario);
  }
  return { results, chromeVersion };
}

function selected(all: Scenario[]): Scenario[] {
  const only = process.argv.find((a) => a.startsWith("--only="));
  if (!only) return all;
  const ids = only.slice("--only=".length).split(",");
  return all.filter((s) => ids.includes(s.id));
}

async function publicRun(): Promise<void> {
  const scenarios = selected(PUBLIC_SCENARIOS);
  const { chromeVersion } = await runAll(scenarios, (t) => join(GOLDEN_DIR, t));
  await writeMeta(
    chromeVersion,
    scenarios.map((s) => s.id),
  );
  console.log(`Wrote goldens to ${relative(NEW_ROOT, GOLDEN_DIR)}`);
}

// Counts and pass/fail only: nothing from the reports is printed
async function privateRun(): Promise<void> {
  await mkdir(PRIVATE_OUT_DIR, { recursive: true });
  if (!(await readdir(PRIVATE_REPORTS_DIR).catch(() => null))) {
    throw new Error("WP_PRIVATE_REPORTS folder is missing or unreadable");
  }
  const { results } = await runAll(selected(PRIVATE_SCENARIOS), (t) =>
    join(PRIVATE_OUT_DIR, t),
  );
  const html = results.get("legacy-html");
  const pcf = results.get("legacy-pcf");
  for (const scenario of selected(PRIVATE_SCENARIOS)) {
    const a = html?.get(scenario.id);
    const b = pcf?.get(scenario.id);
    if (!a || !b) continue;
    const allView = a.views?.find((v) => v.dirSel === "__all" && !v.staff);
    const wards = a.summary.detailWardsInAllView;
    const pick = (g: Golden) => ({
      tableDom: g.views?.map((v) => v.tableDom) ?? [],
      detailDom: g.views?.map((v) => v.detailDom) ?? [],
      email: g.clipboard?.email?.["text/html"] ?? null,
    });
    const diffs = diffJson(pick(a), pick(b));
    const unexpected = classifyDiffs(diffs).unexpected.length;
    console.log(
      `${scenario.id}: wards in All view ${wards ?? "n/a"}, views ${a.views?.length ?? 0}, ` +
        `all-view table ${allView ? "present" : "absent"}; legacy-html vs legacy-pcf ` +
        `(tableDom/detailDom/email): ${unexpected === 0 && diffs.length === 0 ? "PASS" : `FAIL, ${diffs.length} differing paths`}`,
    );
  }
}

const isPrivate = process.argv.includes("--private");
const run = isPrivate ? privateRun() : publicRun();
run.catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
