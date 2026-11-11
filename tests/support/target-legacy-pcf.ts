import { spawn } from "node:child_process";
import { cp, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Page } from "puppeteer-core";
import type { ConfigRow, Lists } from "./lists.js";
import { LEGACY_PCF_SRC } from "./paths.js";
import type { PreparedTarget, TargetFactory } from "./target.js";
import { unsupported } from "./target.js";
import { FROZEN_ISO, HOST_USER } from "./time.js";

// Build products and dependencies are left out; the build recreates them
const EXCLUDED = new Set(["node_modules", "out", "obj", "generated", "~"]);

interface ReportRow {
  ReportKey: string;
  FileName: string;
  Kind: string;
  Seq: number;
  Parts: number;
  Chunk: string;
  UploadedBy?: string;
  UploadedAt?: string;
}

type SaveRequest =
  | {
      op: "addReports";
      rows: Omit<ReportRow, "UploadedBy" | "UploadedAt">[];
      id: string;
    }
  | { op: "clearReports"; id: string }
  | {
      op: "saveConfig";
      kind: string;
      rows: Omit<ConfigRow, "SavedBy" | "SavedAt">[];
      id: string;
    }
  | { op: "refresh"; id: string };

interface PcfControl {
  init(
    context: unknown,
    notify: () => void,
    state: Record<string, unknown>,
    container: HTMLDivElement,
  ): void;
  updateView(context: unknown): void;
  getOutputs(): { saveRequest: string };
  destroy(): void;
}

interface PcfPage {
  __wpCtor?: new () => PcfControl;
  __wpCtl?: PcfControl;
  __wpNotify?: (json: string) => void;
  __wpUpdate?: (p: HostInputs) => void;
}

interface HostInputs {
  reports: string;
  config: string;
  user: string;
  status: string;
}

const HARNESS_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="out/controls/WorkloadPlanner/css/WorkloadPlanner.css">
</head>
<body>
<div id="container"></div>
<script>
window.ComponentFramework = {
  registerControl: function (name, ctor) {
    window.__wpCtor = ctor;
  },
};
</script>
<script src="out/controls/WorkloadPlanner/bundle.js"></script>
</body>
</html>
`;

function run(cmd: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      shell: process.platform === "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (d: Buffer) => (output += d.toString()));
    child.stderr.on("data", (d: Buffer) => (output += d.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(output);
      else
        reject(
          new Error(
            `${cmd} ${args.join(" ")} exited ${code}:\n${output.slice(-4000)}`,
          ),
        );
    });
  });
}

// Copies the control, builds it, and returns the built bundle folder
async function buildControl(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "wp-legacy-pcf-"));
  await cp(LEGACY_PCF_SRC, dir, {
    recursive: true,
    filter: (src) => !EXCLUDED.has(basename(src)),
  });
  await cp(join(LEGACY_PCF_SRC, "node_modules"), join(dir, "node_modules"), {
    recursive: true,
  });
  await run("npm", ["run", "build"], dir);
  const bundle = join(dir, "out", "controls", "WorkloadPlanner", "bundle.js");
  await stat(bundle);
  return dir;
}

// A target that runs a built PCF control. build() returns a folder holding
// out/controls/WorkloadPlanner/{bundle.js,css/WorkloadPlanner.css}; it is
// deleted afterwards if temporary.
export async function preparePcf(
  name: string,
  lists: Lists,
  build: () => Promise<{ dir: string; temporary: boolean }>,
): Promise<PreparedTarget> {
  const built = await build();
  const dir = built.dir;
  await writeFile(join(dir, "harness.html"), HARNESS_HTML);
  const url = pathToFileURL(join(dir, "harness.html")).href;
  const state = {
    reports: [] as ReportRow[],
    config: [...lists.configRows],
    pending: 0,
    status: "",
    failures: [] as string[],
  };

  const push = async (page: Page): Promise<void> => {
    const inputs: HostInputs = {
      reports: JSON.stringify(state.reports),
      config: JSON.stringify(state.config),
      user: HOST_USER,
      status: state.status,
    };
    await page.evaluate((p: HostInputs) => {
      (window as unknown as PcfPage).__wpUpdate?.(p);
    }, inputs);
  };

  // Plays the host app: applies each save request the way SharePoint would
  const handleSave = async (page: Page, json: string): Promise<void> => {
    state.pending++;
    try {
      const req = JSON.parse(json) as SaveRequest;
      if (req.op === "addReports") {
        state.reports = [
          ...state.reports,
          ...req.rows.map((r) => ({
            ...r,
            UploadedBy: HOST_USER,
            UploadedAt: FROZEN_ISO,
          })),
        ];
      } else if (req.op === "clearReports") {
        state.reports = [];
      } else if (req.op === "saveConfig") {
        state.config = [
          ...state.config.filter((r) => r.Kind !== req.kind),
          ...req.rows.map((r) => ({
            ...r,
            SavedBy: HOST_USER,
            SavedAt: FROZEN_ISO,
          })),
        ];
      }
      await push(page);
    } catch (err) {
      state.failures.push(err instanceof Error ? err.message : String(err));
    } finally {
      state.pending--;
    }
  };

  return {
    name,
    rootSelector: ".wp-live",
    hasRaw: false,
    async open(page: Page) {
      state.reports = [];
      state.config = [...lists.configRows];
      state.pending = 0;
      state.failures = [];
      await page.exposeFunction("__wpNotify", (json: string) => {
        void handleSave(page, json);
      });
      await page.goto(url, { waitUntil: "load" });
      await page.evaluate(
        (p: HostInputs) => {
          const w = window as unknown as PcfPage;
          const ctor = w.__wpCtor;
          if (!ctor) throw new Error("PCF bundle did not register its control");
          const ctl = new ctor();
          const context = {
            parameters: {
              reportsData: { raw: p.reports },
              configData: { raw: p.config },
              userName: { raw: p.user },
              saveStatus: { raw: p.status },
            },
          };
          w.__wpCtl = ctl;
          w.__wpUpdate = (next: HostInputs) => {
            ctl.updateView({
              parameters: {
                reportsData: { raw: next.reports },
                configData: { raw: next.config },
                userName: { raw: next.user },
                saveStatus: { raw: next.status },
              },
            });
          };
          const container = document.getElementById(
            "container",
          ) as HTMLDivElement;
          ctl.init(
            context,
            () => w.__wpNotify?.(ctl.getOutputs().saveRequest),
            {},
            container,
          );
        },
        {
          reports: JSON.stringify(state.reports),
          config: JSON.stringify(state.config),
          user: HOST_USER,
          status: state.status,
        },
      );
    },
    busy: () => state.pending,
    failures: () => [...state.failures],
    async rawStatus() {
      return unsupported(name);
    },
    async rawView() {
      return unsupported(name);
    },
    async pdfPages() {
      return unsupported(name);
    },
    async dispose() {
      if (built.temporary)
        await rm(dir, { recursive: true, force: true, maxRetries: 5 });
      else await rm(join(dir, "harness.html"), { force: true });
    },
  };
}

export const legacyPcfTarget: TargetFactory = {
  name: "legacy-pcf",
  prepare: (lists) =>
    preparePcf("legacy-pcf", lists, async () => ({
      dir: await buildControl(),
      temporary: true,
    })),
};
