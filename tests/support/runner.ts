import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ElementHandle, Page } from "puppeteer-core";
import type { ChromeSession } from "./chrome.js";
import { installBrowserInit } from "./browser-init.js";
import { MOCK_DIR, PRIVATE_REPORTS_DIR } from "./paths.js";
import type { PreparedTarget, RawView } from "./target.js";
import {
  type Capture,
  type Scenario,
  type Source,
  type Step,
} from "./scenarios.js";
import { FROZEN_MS, TZ } from "./time.js";

// Quiet time (ms) with no DOM change and no host round trip before a step counts as finished
const QUIET_MS = 800;
const SETTLE_TIMEOUT_MS = 120_000;
const CLIPBOARD_TIMEOUT_MS = 5_000;

export interface DirOption {
  value: string;
  label: string;
}

export interface View {
  dirSel: string;
  staff: boolean;
  tableDom: string;
  detailDom: string;
  raw?: Record<string, unknown>;
}

export interface Golden {
  scenario: string;
  target: string;
  description: string;
  steps: Step[];
  statusDom: string;
  statusRaw?: string | null;
  dirOptions: DirOption[];
  views?: View[];
  clipboard?: Record<string, Record<string, string>>;
  editors?: Record<string, string>;
  markup?: string;
  nav?: {
    click: string;
    ariaCurrent: string[];
    currentSections: string[];
    visibleSections: string[];
  }[];
  // One compact JSON string per text page (PDF.js rows), so each page stays on one line
  pdfPages?: Record<string, string[]>;
  summary: { detailWardsInAllView: number | null };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function sourceDir(source: Source): string {
  return source === "private" ? PRIVATE_REPORTS_DIR : MOCK_DIR;
}

const mutationCount = (page: Page) =>
  page.evaluate(() => (window as unknown as { __mut: number }).__mut);

// Waits until the page has stopped changing and any host round trip has finished.
// With "since" set, the page must also have changed after that mutation count.
async function settle(
  page: Page,
  target: PreparedTarget,
  since: number | null,
): Promise<void> {
  let last = since ?? (await mutationCount(page));
  let quietSince = performance.now();
  const t0 = performance.now();
  for (;;) {
    await sleep(100);
    const now = performance.now();
    const m = await mutationCount(page);
    if (m !== last) {
      last = m;
      quietSince = now;
    }
    const changed = since === null || m !== since;
    if (target.busy() === 0 && changed && now - quietSince >= QUIET_MS) return;
    if (now - t0 > SETTLE_TIMEOUT_MS) throw new Error("settle timed out");
  }
}

async function setSelect(
  page: Page,
  selector: string,
  value: string,
): Promise<void> {
  await page.$eval(
    selector,
    (el, v: string) => {
      const s = el as HTMLSelectElement;
      s.value = v;
      s.dispatchEvent(new Event("change", { bubbles: true }));
    },
    value,
  );
}

async function setChecked(
  page: Page,
  selector: string,
  checked: boolean,
): Promise<void> {
  await page.$eval(
    selector,
    (el, c: boolean) => {
      const box = el as HTMLInputElement;
      box.checked = c;
      box.dispatchEvent(new Event("change", { bubbles: true }));
    },
    checked,
  );
}

async function typeInto(
  page: Page,
  selector: string,
  value: string,
): Promise<void> {
  await page.$eval(
    selector,
    (el, v: string) => {
      const box = el as HTMLInputElement | HTMLTextAreaElement;
      box.value = v;
      box.dispatchEvent(new Event("input", { bubbles: true }));
      box.dispatchEvent(new Event("change", { bubbles: true }));
    },
    value,
  );
}

async function readClipboardEntry(
  page: Page,
): Promise<Record<string, string> | null> {
  return page.evaluate(() => {
    const clip = (window as unknown as { __clip: Record<string, string>[] })
      .__clip;
    return clip.length ? clip[clip.length - 1] : null;
  });
}

async function copyAndRead(
  page: Page,
  target: PreparedTarget,
  selector: string,
  msg: string,
): Promise<{ entry: Record<string, string> | null; message: string }> {
  const before = await page.evaluate(
    () => (window as unknown as { __clip: unknown[] }).__clip.length,
  );
  // The controls bar is hidden until reports give a table (the legacy tools
  // showed it regardless), so a hidden Copy button is clicked from script
  const visible = await page.$eval(
    selector,
    (el) => el.getClientRects().length > 0,
  );
  if (visible) await page.click(selector);
  else await page.$eval(selector, (el) => (el as HTMLElement).click());
  try {
    await page.waitForFunction(
      (n: number) =>
        (window as unknown as { __clip: unknown[] }).__clip.length > n,
      { timeout: CLIPBOARD_TIMEOUT_MS, polling: 50 },
      before,
    );
  } catch {
    // Nothing was written to the clipboard (e.g. the list was empty)
  }
  await settle(page, target, null);
  const entry = await readClipboardEntry(page);
  const message = await page.$eval(msg, (el) => el.textContent ?? "");
  return { entry, message };
}

async function runStep(
  page: Page,
  target: PreparedTarget,
  scenario: Scenario,
  step: Step,
  clipboard: Record<string, Record<string, string>>,
  pdfs: Record<string, Uint8Array>,
): Promise<void> {
  switch (step.op) {
    case "load": {
      const dir = sourceDir(scenario.source);
      const paths = step.files.map((f) => join(dir, f));
      for (const f of step.files) {
        if (f.toLowerCase().endsWith(".pdf"))
          pdfs[f] = await readFile(join(dir, f));
      }
      const input = (await page.$(
        "#pickFiles",
      )) as ElementHandle<HTMLInputElement> | null;
      if (!input) throw new Error("#pickFiles not found");
      const before = await mutationCount(page);
      await input.uploadFile(...paths);
      await settle(page, target, before);
      return;
    }
    case "select":
      await setSelect(page, step.selector, step.value);
      return;
    case "check":
      await setChecked(page, step.selector, step.checked);
      return;
    case "type":
      await typeInto(page, step.selector, step.value);
      return;
    case "click":
      await page.click(step.selector);
      // Answer OK to the in-page confirm box (PCF, used instead of confirm())
      if (await page.$("#askDialog[open]"))
        await page.click('#askDialog[open] button[value="ok"]');
      await settle(page, target, null);
      return;
    case "copy": {
      const { entry, message } = await copyAndRead(
        page,
        target,
        step.selector,
        step.msg,
      );
      clipboard[step.as] = { ...(entry ?? {}), message };
      return;
    }
  }
}

// Raw strings that equal the DOM are stored once, as the DOM copy, to keep goldens small
function withoutDomCopies(
  raw: RawView,
  view: { tableDom: string; detailDom: string },
): Record<string, unknown> {
  const sameAsDom: string[] = [];
  const { tableHtml, details, ...rest } = raw;
  const out: Record<string, unknown> = {};
  if (tableHtml === view.tableDom) sameAsDom.push("tableHtml");
  else out.tableHtml = tableHtml;
  out.emailHtml = rest.emailHtml;
  out.text = rest.text;
  out.csv = rest.csv;
  out.csvName = rest.csvName;
  if (details === view.detailDom) sameAsDom.push("details");
  else out.details = details;
  out.assignedMatch = rest.assignedMatch;
  if (sameAsDom.length) out.sameAsDom = sameAsDom;
  return out;
}

async function captureViews(
  page: Page,
  target: PreparedTarget,
  modes: boolean[],
): Promise<{ options: DirOption[]; views: View[] }> {
  const options = await page.$$eval("#dirSel option", (els) =>
    els.map((o) => ({
      value: (o as HTMLOptionElement).value,
      label: o.textContent ?? "",
    })),
  );
  const views: View[] = [];
  for (const staff of modes) {
    await setChecked(page, "#optStaff", staff);
    for (const opt of options) {
      await setSelect(page, "#dirSel", opt.value);
      const tableDom = await page.$eval("#tableWrap", (el) => el.innerHTML);
      const detailDom = await page.$eval("#detailWrap", (el) => el.innerHTML);
      const view: View = { dirSel: opt.value, staff, tableDom, detailDom };
      if (target.hasRaw)
        view.raw = withoutDomCopies(await target.rawView(page), view);
      views.push(view);
    }
  }
  return { options, views };
}

// Keeps the markup comparable across hosts: no comments, single spaces
export function normaliseMarkup(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function captureEditors(
  page: Page,
  target: PreparedTarget,
): Promise<Pick<Golden, "editors" | "markup" | "nav">> {
  const editors: Record<string, string> = {};
  for (const id of ["dirEdit", "critEdit", "condEdit", "surgEdit"]) {
    editors[id] = await page.$eval(`#${id}`, (el) => el.innerHTML);
  }
  const markup = normaliseMarkup(
    await page.$eval(
      target.rootSelector,
      (root) =>
        `${root.querySelector("header")?.outerHTML ?? ""}${root.querySelector("main")?.outerHTML ?? ""}`,
    ),
  );
  const buttons = await page.$$eval("header nav button", (els) =>
    els.map((b) => (b as HTMLElement).dataset.page ?? ""),
  );
  const nav: NonNullable<Golden["nav"]> = [];
  for (const name of buttons) {
    await page.click(`header nav button[data-page="${name}"]`);
    const state = await page.evaluate(() => ({
      ariaCurrent: [
        ...document.querySelectorAll("header nav button[aria-current]"),
      ].map((b) => (b as HTMLElement).dataset.page ?? ""),
      currentSections: [
        ...document.querySelectorAll("main > section[data-page].current"),
      ].map((s) => (s as HTMLElement).dataset.page ?? ""),
      visibleSections: [
        ...document.querySelectorAll("main > section[data-page]"),
      ]
        .filter((s) => s.getClientRects().length > 0)
        .map((s) => (s as HTMLElement).dataset.page ?? ""),
    }));
    nav.push({ click: name, ...state });
  }
  return { editors, markup, nav };
}

function countDetailWards(detailDom: string): number {
  return (detailDom.match(/<details[^>]*\bdetail-ward\b/g) ?? []).length;
}

// Boarders is now shown by default wherever a surgical ward is shown (e.g.
// All loaded wards); the legacy tools showed it by default for Surgery only.
// Scenarios without their own column choices pin the legacy default, which
// gives the legacy tools' output unchanged (see tests/unit/surgical.test.ts
// for the new default).
export const LEGACY_COLUMNS = { general: { medBords: false } };

export async function runScenario(
  chrome: ChromeSession,
  target: PreparedTarget,
  scenario: Scenario,
): Promise<Golden> {
  const page = await chrome.browser.newPage();
  // Native confirm() boxes (legacy HTML) are answered OK, like the in-page one
  page.on("dialog", (d) => void d.accept());
  try {
    await page.emulateTimezone(TZ);
    await installBrowserInit(
      page,
      FROZEN_MS,
      scenario.columnPrefs ?? LEGACY_COLUMNS,
    );
    await target.open(page);
    await settle(page, target, null);

    const golden: Golden = {
      scenario: scenario.id,
      target: target.name,
      description: scenario.description,
      steps: scenario.steps,
      statusDom: "",
      dirOptions: [],
      summary: { detailWardsInAllView: null },
    };
    const clipboard: Record<string, Record<string, string>> = {};
    const pdfs: Record<string, Uint8Array> = {};
    for (const step of scenario.steps) {
      await runStep(page, target, scenario, step, clipboard, pdfs);
    }

    const capture: Capture = scenario.capture;
    golden.statusDom = await page.$eval("#status", (el) => el.innerHTML);
    if (target.hasRaw) golden.statusRaw = await target.rawStatus(page);

    if (capture.email) {
      const { entry, message } = await copyAndRead(
        page,
        target,
        "#copyBtn",
        "#copyMsg",
      );
      clipboard.email = { ...(entry ?? {}), message };
    }
    if (Object.keys(clipboard).length) golden.clipboard = clipboard;

    if (capture.editors)
      Object.assign(golden, await captureEditors(page, target));

    if (capture.views) {
      const { options, views } = await captureViews(
        page,
        target,
        capture.views,
      );
      golden.dirOptions = options;
      golden.views = views;
      const all = views.find((v) => v.dirSel === "__all" && !v.staff);
      if (all)
        golden.summary.detailWardsInAllView = countDetailWards(all.detailDom);
    }

    if (target.hasRaw && Object.keys(pdfs).length) {
      golden.pdfPages = {};
      for (const [name, bytes] of Object.entries(pdfs)) {
        const pages = (await target.pdfPages(page, bytes)) as unknown[];
        golden.pdfPages[name] = pages.map((p) => JSON.stringify(p));
      }
    }

    const failures = target.failures();
    if (failures.length)
      throw new Error(`${target.name} host failures: ${failures.join("; ")}`);
    return golden;
  } finally {
    await page.close();
  }
}
