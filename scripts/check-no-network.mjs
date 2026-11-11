// Safeguard: the build fails if the code component could send data anywhere.
// The control must only exchange data with the host app through its manifest
// properties (the app then saves to SharePoint). Runs before every PCF build
// (npm "prebuild" in pcf/WorkloadPlannerPCF), including the solution build
// (dotnet build).
//
// Every file the control is built from is checked: starting at the control's
// index.ts, each relative import is followed (into src/core, src/ui and
// src/hosts/pcf), and no other imports are allowed. Code that only the
// browser version uses (src/hosts/browser) must never be reachable from here.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// PDF.js 3.11.174, unchanged from the HTML version's lib folder. It contains
// network code for loading PDFs by URL, which is never used (PDFs are passed
// in as bytes). Pinning the files stops a different build being swapped in.
const PINNED = {
  "lib/pdf.min.js":
    "978fd1b2d134a98e98966186a97777bebf87d8e770dadab1ece3687e21a5aa6c",
  "lib/pdf.worker.min.js":
    "38cde5311957b86bc3669f93e7d2566de333a90055ed6635bef60d9bf00e96f2",
};

// Folders the control's code may come from
const ALLOWED_DIRS = [
  "src/core",
  "src/ui",
  "src/hosts/pcf",
  "pcf/WorkloadPlannerPCF/WorkloadPlanner",
];
// Imports that aren't files in the folders above
const ALLOWED_SPECIFIERS = new Set(["./generated/ManifestTypes"]);

// Ways browser code can send or load something over the network
const FORBIDDEN = [
  [/\bfetch\s*\(/, "fetch()"],
  [/XMLHttpRequest/, "XMLHttpRequest"],
  [/\bWebSocket\b/, "WebSocket"],
  [/\bEventSource\b/, "EventSource"],
  [/\bRTCPeerConnection\b/, "WebRTC"],
  [/sendBeacon/, "navigator.sendBeacon"],
  [/importScripts/, "importScripts"],
  [/\bpostMessage\b/, "postMessage"],
  [/\bnew\s+(Image|Audio|Worker|SharedWorker)\b/, "new Image/Audio/Worker"],
  [
    /\.(src|href|srcset|action|formAction|poster|background)\s*=[^=]/,
    "setting a URL property",
  ],
  [
    /setAttribute\(\s*["'`](src|href|srcset|action|formaction|poster|background|ping)\b/i,
    "setting a URL attribute",
  ],
  [
    /\b(src|href|srcset|action|formaction|poster|background|ping)\s*=\s*\\?["'`]/i,
    "URL attribute in HTML",
  ],
  [
    /<\s*(script|link|img|iframe|frame|form|object|embed|video|audio|source|track|base|svg|image)\b/i,
    "loading element in HTML",
  ],
  [/http-equiv/i, "meta http-equiv"],
  [/\bwindow\.open\b/, "window.open"],
  [/\blocation\s*(\.\s*\w+)?\s*=[^=]/, "changing location"],
  [/\blocation\.(assign|replace)\b/, "changing location"],
  [/\b(https?|ftp|wss?):\/\//i, "web address"],
  [/["'`(]\s*\/\/[a-z0-9-]+\./i, "web address"],
  [/@import/, "CSS @import"],
  [/url\s*\(/i, "CSS url()"],
  [/\bimport\s*\(/, "dynamic import()"],
  [/\brequire\s*\(/, "require()"],
  [/\beval\s*\(/, "eval()"],
  [/\bnew\s+Function\b/, "new Function"],
  [/\bnavigator\s*\.\s*(?!clipboard\b)\w+/, "navigator (other than clipboard)"],
];

// Text that matches a pattern above but is safe: forms that only close a
// <dialog> (they can't submit anywhere), and the XML namespaces Word needs in
// the copied ward lists (they are names, never fetched)
const SAFE_TEXT = [
  '<form method="dialog">',
  'xmlns:o="urn:schemas-microsoft-com:office:office"',
  'xmlns:w="urn:schemas-microsoft-com:office:word"',
  'xmlns="http://www.w3.org/TR/REC-html40"',
];

// Resolves a relative import the way TypeScript/webpack do
function resolveImport(from, spec) {
  const base = resolve(dirname(from), spec);
  for (const c of [base, base + ".ts", join(base, "index.ts")])
    if (existsSync(c) && !c.endsWith(sep) && /\.(ts|js|mjs)$/.test(c)) return c;
  return null;
}

export function checkNoNetwork(root = ROOT) {
  const rel = (f) => relative(root, f).split(sep).join("/");
  const inAllowedDir = (f) =>
    ALLOWED_DIRS.some((d) => rel(f) === d || rel(f).startsWith(d + "/"));
  const problems = [];
  const control = join(root, "pcf/WorkloadPlannerPCF/WorkloadPlanner");
  for (const [file, hash] of Object.entries(PINNED)) {
    const actual = createHash("sha256")
      .update(readFileSync(join(root, file)))
      .digest("hex");
    if (actual !== hash)
      problems.push(`${file}: contents changed (sha256 ${actual})`);
  }
  const pinned = new Set(Object.keys(PINNED).map((f) => join(root, f)));

  // Follow the imports from the control's entry point
  const seen = new Set();
  const queue = [join(control, "index.ts")];
  const scan = (file, text) => {
    for (const safe of SAFE_TEXT) text = text.split(safe).join("");
    text.split("\n").forEach((line, i) => {
      for (const [re, what] of FORBIDDEN)
        if (re.test(line))
          problems.push(
            `${rel(file)}:${i + 1}: ${what}: ${line.trim().slice(0, 120)}`,
          );
    });
  };
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!inAllowedDir(file)) {
      problems.push(`${rel(file)}: not in a folder the control may use`);
      continue;
    }
    const text = readFileSync(file, "utf8");
    scan(file, text);
    for (const m of text.matchAll(/\b(?:from|import)\s+["'`]([^"'`]+)["'`]/g)) {
      const spec = m[1];
      if (ALLOWED_SPECIFIERS.has(spec)) continue;
      if (!spec.startsWith(".")) {
        problems.push(
          `${rel(file)}: imports "${spec}" (not on the allowed list)`,
        );
        continue;
      }
      const target = resolveImport(file, spec);
      if (!target) {
        problems.push(`${rel(file)}: import "${spec}" not found`);
        continue;
      }
      if (pinned.has(target)) continue;
      queue.push(target);
    }
  }

  // The stylesheets (the source and the copy the manifest points at)
  for (const css of [
    join(root, "src/styles/planner.css"),
    ...(existsSync(join(control, "css"))
      ? readdirSync(join(control, "css")).map((f) => join(control, "css", f))
      : []),
  ])
    scan(css, readFileSync(css, "utf8"));

  // The manifest must keep declaring that no external services are used, and
  // load nothing but the control's own code and styles
  const manifest = readFileSync(
    join(control, "ControlManifest.Input.xml"),
    "utf8",
  );
  if (!/<external-service-usage\s+enabled="false"\s*>/.test(manifest))
    problems.push(
      'ControlManifest.Input.xml: must contain <external-service-usage enabled="false">',
    );
  if (/<domain\b/i.test(manifest))
    problems.push("ControlManifest.Input.xml: must not list any <domain>");
  const resources = [
    ...manifest.matchAll(
      /<(code|css|html|img|resx|platform-library|library)\b[^>]*>/g,
    ),
  ].map((m) => m[0]);
  const allowedResources = [
    /^<code path="index\.ts"/,
    /^<css path="css\/WorkloadPlanner\.css"/,
  ];
  for (const r of resources)
    if (!allowedResources.some((re) => re.test(r)))
      problems.push(`ControlManifest.Input.xml: unexpected resource ${r}`);
  return { problems, files: [...seen].map(rel) };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { problems, files } = checkNoNetwork();
  if (problems.length) {
    console.error(
      "\nBuild stopped: the Workload Planner must not be able to send data outside the app.\n" +
        "Remove the following, or (after an information governance review) update scripts/check-no-network.mjs:\n\n  " +
        problems.join("\n  ") +
        "\n",
    );
    process.exit(1);
  }
  console.log(
    `check-no-network: OK (${files.length} files checked; no network access in the code component)`,
  );
}
