// Retakes the pictures in docs/assets from the real extension on the test page.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { launch, root, sleep } from "../tests/browser.mjs";

const browser = await launch();
const save = async (page, name) => writeFileSync(path.join(root, "docs/assets", name), await page.screenshot());
const pick = (indexes) => `const t=[...document.querySelectorAll(".bu-tile input")];${JSON.stringify(indexes)}.forEach(i=>t[i].click())`;
await Promise.all([
  (async () => {
    const page = await browser.openDashboard("?s1");
    await sleep(2500);
    await save(page, "start.png");
  })(),
  (async () => {
    const page = await browser.openDashboard("?s2");
    await browser.load(page);
    await page.eval(pick([12, 9, 7, 5, 1]));
    await sleep(900);
    await save(page, "dashboard.png");
    await page.click("Review one by one");
    await page.eval("document.activeElement.blur()");
    await sleep(700);
    await save(page, "review.png");
  })(),
  (async () => {
    const page = await browser.openDashboard("?s3");
    await browser.load(page);
    await page.eval(pick([12, 9, 7, 5, 1, 3, 8]));
    await page.click("Unsubscribe from 7");
    await page.click("Yes, unsubscribe");
    await page.until(`document.querySelectorAll(".bu-pile-list li").length===4`);
    await sleep(700);
    await save(page, "progress.png");
  })(),
  (async () => {
    const page = await browser.openDashboard("?limit");
    await browser.load(page);
    await page.eval(pick([12, 9, 7, 5, 1, 3, 8]));
    await page.click("Unsubscribe from 7");
    await page.click("Yes, unsubscribe");
    await page.until(`document.querySelector(".bu-status").textContent==="Paused"`);
    await sleep(700);
    await save(page, "paused.png");
  })(),
]);
await browser.close();
