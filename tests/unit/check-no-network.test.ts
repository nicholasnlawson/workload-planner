// The network guard must still catch problems now that the control is built
// from shared code: each case copies the project to a temp folder, adds one
// problem, and checks the guard reports it.
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript module without types
import { checkNoNetwork } from "../../scripts/check-no-network.mjs";
import { NEW_ROOT } from "../support/paths.js";

const run = (root?: string) =>
  checkNoNetwork(root) as { problems: string[]; files: string[] };

let tmp = "";
function copy(): string {
  tmp = mkdtempSync(join(tmpdir(), "wp-netcheck-"));
  for (const d of ["src", "lib"])
    cpSync(join(NEW_ROOT, d), join(tmp, d), { recursive: true });
  cpSync(
    join(NEW_ROOT, "pcf/WorkloadPlannerPCF/WorkloadPlanner"),
    join(tmp, "pcf/WorkloadPlannerPCF/WorkloadPlanner"),
    { recursive: true, filter: (s) => !s.includes("generated") },
  );
  return tmp;
}
const append = (root: string, file: string, text: string) =>
  writeFileSync(
    join(root, file),
    readFileSync(join(root, file), "utf8") + text,
  );
afterEach(() => {
  if (tmp) rmSync(tmp, { recursive: true, force: true });
  tmp = "";
});

describe("check-no-network", () => {
  it("passes the real project and covers the shared code", () => {
    const { problems, files } = run();
    expect(problems).toEqual([]);
    expect(files).toContain("src/core/reports.ts");
    expect(files).toContain("src/ui/app.ts");
    expect(files.some((f) => f.startsWith("src/hosts/browser"))).toBe(false);
  });
  it("catches fetch() in the shared core", () => {
    const root = copy();
    append(root, "src/core/util.ts", '\nexport const x = () => fetch("x");\n');
    expect(run(root).problems.join()).toMatch(
      /src\/core\/util\.ts:\d+: fetch\(\)/,
    );
  });
  it("catches a web address in the UI", () => {
    const root = copy();
    append(
      root,
      "src/ui/host.ts",
      '\nexport const u = "https://example.org";\n',
    );
    expect(run(root).problems.join()).toMatch(/web address/);
  });
  it("catches a package import", () => {
    const root = copy();
    append(root, "src/ui/host.ts", '\nimport "left-pad";\n');
    expect(run(root).problems.join()).toMatch(/imports "left-pad"/);
  });
  it("catches browser-only code reached from the control", () => {
    const root = copy();
    append(
      root,
      "src/ui/host.ts",
      '\nexport { saveFile } from "../hosts/browser/saveFolder";\n',
    );
    expect(run(root).problems.join()).toMatch(
      /src\/hosts\/browser\/saveFolder\.ts: not in a folder the control may use/,
    );
  });
  it("catches a changed PDF.js", () => {
    const root = copy();
    append(root, "lib/pdf.min.js", "\n");
    expect(run(root).problems.join()).toMatch(
      /lib\/pdf\.min\.js: contents changed/,
    );
  });
});
