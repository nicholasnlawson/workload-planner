import type { Page } from "puppeteer-core";
import type { Lists } from "./lists.js";

export interface RawView {
  tableHtml: string;
  emailHtml: string;
  text: string;
  csv: string;
  csvName: string;
  details: string;
  // Whether the last innerHTML string the app assigned equals the element now (legacy-html only)
  assignedMatch: { tableWrap: boolean; detailWrap: boolean };
}

// A target is one way of running the app. The runner only talks to it through
// this interface, so a new product (e.g. the refactored browser build or PCF)
// only needs a factory that copies or builds the app and knows how to open it.
export interface PreparedTarget {
  readonly name: string;
  // Selector of the element that holds the app markup (header + main)
  readonly rootSelector: string;
  // Whether this target can expose internal values (legacy-html only)
  readonly hasRaw: boolean;
  // Loads the app into a page that already has its browser init script installed
  open(page: Page): Promise<void>;
  // Number of host round trips still in flight (0 for a standalone page)
  busy(): number;
  // Host-side errors seen so far; a non-empty list means the run is not valid
  failures(): string[];
  rawStatus(page: Page): Promise<string | null>;
  rawView(page: Page): Promise<RawView>;
  pdfPages(page: Page, bytes: Uint8Array): Promise<unknown>;
  dispose(): Promise<void>;
}

export interface TargetFactory {
  readonly name: string;
  prepare(lists: Lists): Promise<PreparedTarget>;
}

export function unsupported(name: string): never {
  throw new Error(`${name} does not expose raw values`);
}
