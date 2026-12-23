// Starts headless Chrome or Edge in a throwaway profile with the real extension loaded.
// Requests to www.youtube.com are answered with tests/mock.html, so YouTube is never contacted.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("..", import.meta.url));
const candidates = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch() {
  const exe = candidates.find((c) => c && existsSync(c));
  if (!exe) throw new Error("Chrome or Edge not found. Set CHROME_PATH.");
  const temp = mkdtempSync(path.join(tmpdir(), "subsweep-"));
  const downloads = path.join(temp, "downloads");
  const child = spawn(exe, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging",
    `--user-data-dir=${path.join(temp, "profile")}`, "--no-first-run", "--no-default-browser-check", "--no-sandbox",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "about:blank"],
  { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  let id = 0, buffer = "";
  const waiting = new Map(), listeners = [];
  child.stdio[4].setEncoding("utf8").on("data", (chunk) => {
    buffer += chunk;
    const parts = buffer.split("\0");
    buffer = parts.pop();
    for (const part of parts) {
      const m = JSON.parse(part);
      if (!m.id) { listeners.forEach((fn) => fn(m)); continue; }
      const { resolve, reject, method } = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error) reject(new Error(`${method}: ${m.error.message}`));
      else resolve(m.result);
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    waiting.set(++id, { resolve, reject, method });
    child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
  await send("Extensions.loadUnpacked", { path: path.join(root, "extension") });
  await send("Browser.setDownloadBehavior", { behavior: "allowAndName", downloadPath: downloads });

  // The extension injects its own files, so take the mock page's copies out.
  const mock = readFileSync(path.join(root, "tests/mock.html"), "utf8")
    .replace(/<script src="\/(field|content)\.js"><\/script>/g, "").replace(/<link [^>]*>/g, "");

  async function open(url, { width = 1440, height = 860, scale = 1 } = {}) {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const errors = [];
    const cdp = (method, params) => send(method, params, sessionId);
    listeners.push((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description);
      if (m.method === "Fetch.requestPaused") {
        const { pathname } = new URL(m.params.request.url);
        const body = pathname === "/feed/channels" ? mock : pathname === "/art.js" ? readFileSync(path.join(root, "docs/art.js"), "utf8") : null;
        cdp("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: body === null ? 404 : 200,
          responseHeaders: [{ name: "Content-Type", value: pathname.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8" }],
          body: Buffer.from(body || "").toString("base64") });
      }
    });
    await cdp("Runtime.enable");
    await cdp("Page.enable");
    await cdp("Fetch.enable", { patterns: [{ urlPattern: "https://www.youtube.com/*" }] });
    await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: width < 700 });
    await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await cdp("Page.navigate", { url });
    const page = {
      errors, cdp,
      async eval(code) {
        const r = await cdp("Runtime.evaluate", { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      },
      async until(expression, timeout = 45000) {
        const end = Date.now() + timeout;
        while (Date.now() < end) {
          if (await page.eval(`return Boolean(${expression})`).catch(() => false)) return;
          await sleep(100);
        }
        throw new Error(`Timed out waiting for ${expression}`);
      },
      click: (text) => page.eval(`const b=[...document.querySelectorAll("button")].find(b=>b.textContent.startsWith(${JSON.stringify(text)})&&b.getClientRects().length&&!b.disabled);if(!b)throw Error("No button "+${JSON.stringify(text)});b.click()`),
      screenshot: async (options = {}) => Buffer.from((await cdp("Page.captureScreenshot", { format: "png", ...options })).data, "base64"),
    };
    return page;
  }
  async function openDashboard(query = "", size) {
    const page = await open(`https://www.youtube.com/feed/channels${query}#cleanup`, size);
    await page.until(`document.querySelector(".bu-pitch")`);
    return page;
  }
  async function load(page) {
    await page.click("Load my channels");
    await page.until(`/loaded/.test(document.querySelector(".bu-status").textContent)`);
  }
  async function close() {
    const gone = new Promise((r) => child.once("exit", r));
    await send("Browser.close").catch(() => {});
    await Promise.race([gone, sleep(4000)]);
    try { rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the system clears temp files */ }
  }
  return { open, openDashboard, load, close, downloads, send };
}
