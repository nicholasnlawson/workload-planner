import type { Page } from "puppeteer-core";

// Runs in the page before any app script. Kept as a string so the transpiler
// cannot add helper calls to code that is serialised into the browser.
const INIT_SCRIPT = `
(() => {
  const frozen = __FROZEN_MS__;
  const RealDate = Date;
  class FrozenDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(frozen);
      else super(...args);
    }
    static now() {
      return frozen;
    }
  }
  window.Date = FrozenDate;

  let seed = 0x2f6e2b1;
  Math.random = function () {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const prefs = __COLUMN_PREFS__;
  if (prefs === null) localStorage.removeItem("workloadPlanner.columns");
  else localStorage.setItem("workloadPlanner.columns", prefs);

  window.__clip = [];
  window.ClipboardItem = class ClipboardItem {
    constructor(items) {
      this.items = items;
    }
    get types() {
      return Object.keys(this.items);
    }
  };
  const record = async (entries) => {
    const rec = {};
    for (const [type, value] of Object.entries(entries)) {
      rec[type] = typeof value === "string" ? value : await value.text();
    }
    window.__clip.push(rec);
  };
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      write: async (items) => {
        for (const item of items) await record(item.items);
      },
      writeText: async (text) => record({ "text/plain": text }),
    },
  });

  window.__mut = 0;
  new MutationObserver(() => {
    window.__mut++;
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
})();
`;

export async function installBrowserInit(
  page: Page,
  frozenMs: number,
  columnPrefs: Record<string, Record<string, boolean>> | null,
): Promise<void> {
  const script = INIT_SCRIPT.replace("__FROZEN_MS__", String(frozenMs)).replace(
    "__COLUMN_PREFS__",
    columnPrefs === null ? "null" : JSON.stringify(JSON.stringify(columnPrefs)),
  );
  await page.evaluateOnNewDocument(script);
}
