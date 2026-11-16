import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

export const NEW_ROOT = resolve(here, "..", "..");
export const LEGACY_ROOT =
  process.env.WP_LEGACY_ROOT ??
  "/Users/nicholaslawson/Desktop/Daily workload tracker SRH Powerapp";

export const LEGACY_HTML = join(LEGACY_ROOT, "Workload Planner.html");
export const LEGACY_PCF_SRC = join(
  LEGACY_ROOT,
  "PowerApp",
  "WorkloadPlannerPCF",
);
export const PRIVATE_REPORTS_DIR =
  process.env.WP_PRIVATE_REPORTS ??
  join(LEGACY_ROOT, "Ward Reports", "Examples");

export const DATA_DIR = join(NEW_ROOT, "data");
// Frozen copies of data/*.js that the goldens were captured with, so editing
// the shipped lists doesn't change the parity results
export const LISTS_DIR = join(NEW_ROOT, "tests", "fixtures", "lists");
export const LIB_DIR = join(NEW_ROOT, "lib");
export const MOCK_DIR = join(NEW_ROOT, "tests", "fixtures", "mock");
export const GOLDEN_DIR = join(NEW_ROOT, "tests", "golden");
export const PRIVATE_OUT_DIR = join(NEW_ROOT, "tests", "private", "out");

export const DATA_FILE_NAMES = [
  "ward_directory.js",
  "critical_meds.js",
  "high_risk_conditions.js",
  "surgeon_mnemonics.js",
] as const;
