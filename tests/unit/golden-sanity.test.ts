import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { diffJson } from "../support/compare.js";
import { GOLDEN_DIR } from "../support/paths.js";

interface GoldenView {
  dirSel: string;
  staff: boolean;
  tableDom: string;
  detailDom: string;
  raw?: Record<string, unknown>;
}

interface Golden {
  scenario: string;
  target: string;
  description: string;
  steps: unknown[];
  statusDom: string;
  statusRaw?: string | null;
  dirOptions: { value: string; label: string }[];
  views?: GoldenView[];
  clipboard?: Record<string, Record<string, string>>;
  editors?: Record<string, string>;
  markup?: string;
  nav?: unknown[];
  pdfPages?: Record<string, unknown>;
  summary: { detailWardsInAllView: number | null };
}

interface Meta {
  legacyCommit: string;
  legacyWorkingTreeChanges: string[];
  frozenTime: string;
  timezone: string;
  chromeVersion: string;
  targets: string[];
  scenarios: string[];
  sha256: Record<string, string>;
}

const TARGETS = ["legacy-html", "legacy-pcf"] as const;
const REQUIRED = [
  "txt-all",
  "txt-wl-only",
  "txt-wl-rl",
  "txt-hx-only",
  "pdf-all",
  "txt-all-typed",
  "txt-all-columns",
  "txt-batches-wl-rl-hx",
  "txt-batches-rl-then-wl",
  "details-filters",
  "ward-codes-copy",
  "editors-initial",
];
const NICE_TO_HAVE = ["txt-rl-only", "txt-clear-reload"];

// Accepted differences between legacy-html and legacy-pcf, pinned here so the test
// fails on anything new. Each entry needs the lead's review before it is added.
const KNOWN_DIVERGENCES: Record<string, string[]> = {};

const load = <T>(target: string, scenario: string): T =>
  JSON.parse(
    readFileSync(join(GOLDEN_DIR, target, `${scenario}.json`), "utf8"),
  ) as T;

const meta = JSON.parse(
  readFileSync(join(GOLDEN_DIR, "META.json"), "utf8"),
) as Meta;

// The values that must agree between targets
const comparable = (g: Golden) => ({
  views: g.views?.map((v) => ({
    tableDom: v.tableDom,
    detailDom: v.detailDom,
  })),
  email: {
    "text/html": g.clipboard?.email?.["text/html"],
    "text/plain": g.clipboard?.email?.["text/plain"],
  },
});

describe("golden files", () => {
  it("META.json records the legacy commit, frozen time, timezone and Chrome version", () => {
    expect(meta.legacyCommit).toMatch(/^[0-9a-f]{40}$/);
    expect(meta.frozenTime).toBe("2026-11-02T09:00:00.000Z");
    expect(meta.timezone).toBe("Europe/London");
    expect(meta.chromeVersion).toMatch(/^Chrome\/\d+/);
    expect(meta.targets).toEqual([...TARGETS]);
    expect(Object.keys(meta.sha256).length).toBeGreaterThan(0);
  });

  it("every required and nice-to-have scenario has a golden for each target", () => {
    for (const scenario of [...REQUIRED, ...NICE_TO_HAVE]) {
      expect(meta.scenarios).toContain(scenario);
      for (const target of TARGETS) {
        expect(
          existsSync(join(GOLDEN_DIR, target, `${scenario}.json`)),
          `${target}/${scenario}`,
        ).toBe(true);
      }
    }
  });

  it("each golden has the required keys and the target's own name", () => {
    for (const target of TARGETS) {
      for (const scenario of [...REQUIRED, ...NICE_TO_HAVE]) {
        const g = load<Golden>(target, scenario);
        expect(g.scenario).toBe(scenario);
        expect(g.target).toBe(target);
        expect(Array.isArray(g.steps)).toBe(true);
        expect(typeof g.statusDom).toBe("string");
        expect(Array.isArray(g.dirOptions)).toBe(true);
        expect(g.summary).toHaveProperty("detailWardsInAllView");
        if (target === "legacy-html") {
          expect(g).toHaveProperty("statusRaw");
        }
        for (const v of g.views ?? []) {
          expect(typeof v.dirSel).toBe("string");
          expect(typeof v.staff).toBe("boolean");
          expect(typeof v.tableDom).toBe("string");
          expect(typeof v.detailDom).toBe("string");
          if (target === "legacy-html") expect(v.raw).toBeDefined();
          if (target === "legacy-pcf") expect(v.raw).toBeUndefined();
        }
      }
    }
  });

  it("txt-all shows at least one ward row in the table views", () => {
    const g = load<Golden>("legacy-html", "txt-all");
    expect(g.views?.length).toBeGreaterThan(0);
    const all = g.views?.find((v) => v.dirSel === "__all" && !v.staff);
    expect(all).toBeDefined();
    expect(all?.tableDom).toMatch(/<td class="txt">[A-Z]/);
    expect(g.summary.detailWardsInAllView).toBeGreaterThan(0);
  });
});

describe("legacy-html and legacy-pcf agree", () => {
  for (const scenario of [...REQUIRED, ...NICE_TO_HAVE]) {
    if (scenario === "editors-initial" || scenario === "ward-codes-copy")
      continue;
    it(`${scenario}: tableDom, detailDom and email clipboard`, () => {
      const html = load<Golden>("legacy-html", scenario);
      const pcf = load<Golden>("legacy-pcf", scenario);
      const paths = diffJson(comparable(html), comparable(pcf)).map(
        (d) => d.path,
      );
      expect(paths.sort()).toEqual(
        [...(KNOWN_DIVERGENCES[scenario] ?? [])].sort(),
      );
    });
  }

  it("ward-codes-copy: the EMR clipboard payloads and messages agree", () => {
    const html = load<Golden>("legacy-html", "ward-codes-copy");
    const pcf = load<Golden>("legacy-pcf", "ward-codes-copy");
    expect(pcf.clipboard).toEqual(html.clipboard);
    expect(html.clipboard?.copyWards?.["text/plain"]).toBeTruthy();
  });

  it("editors-initial: the editor tables agree", () => {
    const html = load<Golden>("legacy-html", "editors-initial");
    const pcf = load<Golden>("legacy-pcf", "editors-initial");
    expect(pcf.editors).toEqual(html.editors);
  });
});
