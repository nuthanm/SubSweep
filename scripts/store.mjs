// Makes the Chrome Web Store pictures in store/ from the real extension on the test page,
// plus the frames that scripts/store.py turns into demo.gif.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { launch, root, sleep } from "../tests/browser.mjs";

const out = path.join(root, "store"), frames = path.join(root, "dist/frames");
rmSync(frames, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });
mkdirSync(out, { recursive: true });
const size = { width: 1280, height: 800 };
const browser = await launch();
const save = async (page, name) => writeFileSync(path.join(out, name), await page.screenshot());
const pick = (indexes) => `const t=[...document.querySelectorAll(".bu-tile input")];${JSON.stringify(indexes)}.forEach(i=>t[i].click())`;
const promo = async (name, width, height) => {
  const page = await browser.open(pathToFileURL(path.join(root, "scripts/promo.html")).href, { width, height });
  await page.until(`document.readyState==="complete"&&document.querySelector(".ss-tile")`);
  if (!await page.eval(`await document.fonts.ready;return [...document.fonts].some(f=>f.family.includes("Archivo")&&f.status==="loaded")`)) throw new Error("The Archivo font did not load. Check your connection.");
  await save(page, name);
};
await Promise.all([
  promo("promo-small-440x280.png", 440, 280),
  promo("promo-marquee-1400x560.png", 1400, 560),
  (async () => {
    const page = await browser.openDashboard("?a", size);
    await sleep(2500);
    await save(page, "screenshot-1-start.png");
  })(),
  (async () => {
    const page = await browser.openDashboard("?b", size);
    await browser.load(page);
    await page.eval(pick([12, 9, 7, 5, 1]));
    await sleep(900);
    await save(page, "screenshot-2-pick.png");
    await page.click("Review one by one");
    await page.eval("document.activeElement.blur()");
    await sleep(700);
    await save(page, "screenshot-3-review.png");
  })(),
  (async () => {
    const page = await browser.openDashboard("?limit", size);
    await browser.load(page);
    await page.eval(pick([12, 9, 7, 5, 1, 3, 8]));
    await page.click("Unsubscribe from 7");
    await page.click("Yes, unsubscribe");
    await page.until(`document.querySelector(".bu-status").textContent==="Paused"`);
    await sleep(700);
    await save(page, "screenshot-5-paused.png");
  })(),
  (async () => {
    const page = await browser.openDashboard("?d", size);
    let n = 0;
    const frame = async (ms) => writeFileSync(path.join(frames, `${String(n++).padStart(3, "0")}-${ms}.png`), await page.screenshot());
    for (let i = 0; i < 8; i++) { await frame(i ? 150 : 700); await sleep(150); }
    await browser.load(page);
    await sleep(500);
    await frame(900);
    for (const i of [12, 9, 7, 5]) { await page.eval(pick([i])); await sleep(450); await frame(450); }
    await sleep(300);
    await frame(900);
    await page.click("Unsubscribe from 4");
    await sleep(400);
    await frame(1700);
    await page.click("Yes, unsubscribe");
    for (let left = 3; left >= 0; left--) {
      await page.until(`document.querySelectorAll(".bu-pile-list li").length===${left}`);
      await sleep(500);
      await frame(left ? 800 : 2600);
      if (left === 2) await save(page, "screenshot-4-progress.png");
    }
  })(),
]);
await browser.close();
