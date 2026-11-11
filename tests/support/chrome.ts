import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer, { type Browser } from "puppeteer-core";
import "./time.js";

export const CHROME_PATH =
  process.env.CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

export interface ChromeSession {
  browser: Browser;
  version: string;
  close(): Promise<void>;
}

export async function launchChrome(): Promise<ChromeSession> {
  const userDataDir = await mkdtemp(join(tmpdir(), "wp-chrome-"));
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    userDataDir,
    defaultViewport: { width: 1400, height: 900 },
    args: [
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--mute-audio",
    ],
  });
  const version = await browser.version();
  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    try {
      await browser.close();
    } finally {
      await rm(userDataDir, { recursive: true, force: true, maxRetries: 5 });
    }
  };
  return { browser, version, close };
}
