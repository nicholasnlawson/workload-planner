// The refactored products: the built browser page (dist/browser) and the
// built PCF control (pcf/WorkloadPlannerPCF/out). Build them first:
// npm run build:browser / npm run build:pcf
import { copyFile, cp, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Page } from "puppeteer-core";
import { LIST_FILE_NAMES } from "./lists.js";
import { LISTS_DIR, NEW_ROOT } from "./paths.js";
import { preparePcf } from "./target-legacy-pcf.js";
import { unsupported, type TargetFactory } from "./target.js";

const BROWSER_DIST = join(NEW_ROOT, "dist", "browser");
export const PCF_PROJECT = join(NEW_ROOT, "pcf", "WorkloadPlannerPCF");

export const newBrowserTarget: TargetFactory = {
  name: "new-browser",
  async prepare(lists) {
    // A copy, so nothing can write into dist
    const dir = await mkdtemp(join(tmpdir(), "wp-new-browser-"));
    await cp(BROWSER_DIST, dir, { recursive: true });
    // The frozen lists the goldens were captured with, not the copies of
    // data/ the build put in dist; the ward directory is then replaced below
    for (const f of LIST_FILE_NAMES)
      await copyFile(join(LISTS_DIR, f), join(dir, f));
    // The ward directory being compared (see withLegacySurgical)
    await writeFile(
      join(dir, "ward_directory.js"),
      `window.WARD_DIRECTORY = ${JSON.stringify({ wards: lists.items.dir })};\n`,
    );
    const url = pathToFileURL(join(dir, "Workload Planner.html")).href;
    return {
      name: "new-browser",
      rootSelector: ".wp-root",
      hasRaw: false,
      async open(page: Page) {
        await page.goto(url, { waitUntil: "load" });
        await page.waitForSelector(".wp-root #status");
      },
      busy: () => 0,
      failures: () => [],
      rawStatus: async () => unsupported("new-browser"),
      rawView: async () => unsupported("new-browser"),
      pdfPages: async () => unsupported("new-browser"),
      async dispose() {
        await rm(dir, { recursive: true, force: true, maxRetries: 5 });
      },
    };
  },
};

export const newPcfTarget: TargetFactory = {
  name: "new-pcf",
  prepare: (lists) =>
    preparePcf("new-pcf", lists, async () => {
      await stat(
        join(PCF_PROJECT, "out", "controls", "WorkloadPlanner", "bundle.js"),
      );
      return { dir: PCF_PROJECT, temporary: false };
    }),
};
