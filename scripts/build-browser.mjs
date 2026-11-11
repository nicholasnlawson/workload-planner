// Builds the browser version into dist/browser:
//   Workload Planner.html  the page, with the planner's code and styles inside it
//   lib/                   PDF.js (copied from lib/)
//   *.js, ward_codes.docx  starting copies of the lists (copied from data/)
// To update a live shared folder, copy only "Workload Planner.html" (and lib/
// if it changed): the folder's list files hold everyone's saved edits.
import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist", "browser");

const js = (
  await build({
    entryPoints: [join(root, "src/hosts/browser/main.ts")],
    bundle: true,
    format: "iife",
    target: "es2020",
    write: false,
    legalComments: "none",
    charset: "utf8",
  })
).outputFiles[0].text;
const css = await readFile(join(root, "src/styles/planner.css"), "utf8");
const shell = await readFile(join(root, "src/hosts/browser/page.html"), "utf8");
// Text like "</script>" inside the code would end the script tag early
const safe = (s) => s.replace(/<\/(script|style)/gi, "<\\/$1");
const html = shell
  .replace("/*__PLANNER_CSS__*/", () => safe(css))
  .replace("/*__PLANNER_JS__*/", () => safe(js));

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await writeFile(join(out, "Workload Planner.html"), html);
await cp(join(root, "lib"), join(out, "lib"), { recursive: true });
await cp(join(root, "data"), out, { recursive: true });
console.log(`Built ${join("dist", "browser", "Workload Planner.html")}`);
