import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { launch, root, sleep } from "./browser.mjs";

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());
const pick = (...indexes) => `const t=[...document.querySelectorAll(".bu-tile input")];${JSON.stringify(indexes)}.forEach(i=>t[i].click())`;
const site = (name) => pathToFileURL(path.join(root, "docs", name)).href;

describe("SubSweep in a real browser", { concurrency: true }, () => {
  it("start screen: 80% moving tiles, never over the text, 20% links", async () => {
    const page = await browser.openDashboard("?start");
    await sleep(1000);
    const r = await page.eval(`
      const p=document.querySelector(".bu-pitch").getBoundingClientRect(),h=document.querySelector(".bu-hero").getBoundingClientRect();
      const pos=()=>[...document.querySelectorAll(".ss-tile")].map(t=>t.getBoundingClientRect());
      const a=pos();let over=0;const moved=()=>pos().filter((t,i)=>Math.hypot(t.x-a[i].x,t.y-a[i].y)>5).length;
      for(let i=0;i<100&&(i<20||moved()<a.length*.9);i++){await new Promise(r=>setTimeout(r,150));over+=pos().filter(t=>t.right>p.left+8&&t.left<p.right-8&&t.bottom>p.top+8&&t.top<p.bottom-8).length}
      return {share:h.height/innerHeight,tiles:a.length,moved:moved(),over,links:document.querySelectorAll(".bu-links a").length,x:[...document.querySelectorAll('.bu-app header button')].filter(b=>b.getClientRects().length).length}`);
    assert.ok(Math.abs(r.share - 0.8) < 0.01, `hero share ${r.share}`);
    // Linux and Mac have no Bahnschrift, so the headline can be wider and wrap to four lines.
    const wide = await page.eval(`const root=document.querySelector("#bu-panel");root.style.setProperty("--head","Verdana,'DejaVu Sans'");await new Promise(r=>setTimeout(r,200));const v=document.querySelector(".bu-hero").offsetHeight/innerHeight;root.style.removeProperty("--head");return v`);
    assert.ok(Math.abs(wide - 0.8) < 0.01, `hero share with a wide font ${wide}`);
    assert.ok(r.tiles >= 15 && r.moved > r.tiles * 0.8, JSON.stringify(r));
    assert.equal(r.over, 0);
    assert.equal(r.links, 4);
    assert.equal(r.x, 0, "no close icon on the start screen");
    const counts = await page.eval(`const s=document.querySelector(".bu-slider input");s.value=200;s.dispatchEvent(new Event("input"));return [...document.querySelectorAll(".bu-versus b")].map(b=>b.textContent)`);
    assert.deepEqual(counts, ["600", "203"]);
    await page.click("Back to YouTube");
    await page.until(`getComputedStyle(document.querySelector(".bu-app")).visibility==="hidden"`);
    await page.click("Open SubSweep");
    await page.until(`getComputedStyle(document.querySelector(".bu-app")).visibility==="visible"`);
    assert.deepEqual(page.errors, []);
  });

  it("removes only the picked channels, skips unsafe ones and saves a CSV first", async () => {
    const page = await browser.openDashboard("?run");
    await browser.load(page);
    assert.equal(await page.eval(`return document.querySelectorAll(".bu-tile").length`), 45);
    await page.eval(pick(0, 1, 2, 4));
    assert.deepEqual(await page.eval("return unsubscribed"), [], "nothing happens before confirming");
    await page.click("Unsubscribe from 4");
    assert.deepEqual(await page.eval("return unsubscribed"), []);
    await page.click("Yes, unsubscribe");
    await page.until(`document.querySelector(".bu-status").textContent==="Finished"`);
    // The mock breaks channel 3 (no menu) and channel 5 (dialog names someone else).
    assert.deepEqual((await page.eval("return unsubscribed")).sort(), [1, 2]);
    assert.equal(await page.eval("return Boolean(window.resubscribed)"), false);
    assert.equal(await page.eval(`return document.querySelectorAll(".bu-failed").length`), 2);
    // Parallel tests share the downloads folder, so wait for the finished file with exactly these picks.
    const url = "https://www.youtube.com/@channel";
    const expected = ['"Channel","URL"', `"Paper History","${url}5"`, `"Night Trails","${url}3"`, `"Slow Garage","${url}2"`, `"Copper Kitchen","${url}1"`].join("\r\n");
    const read = (f) => { try { return readFileSync(path.join(browser.downloads, f), "utf8").replace("\ufeff", ""); } catch { return ""; } };
    let saved = false;
    for (let n = 0; n < 50 && !saved; n++) {
      saved = readdirSync(browser.downloads).some((f) => read(f) === expected);
      if (!saved) await sleep(100);
    }
    assert.ok(saved, "CSV with the picked channels was saved");
    await page.click("Done");
    await page.click("Removed");
    await sleep(500);
    assert.deepEqual(await page.eval(`return [...document.querySelectorAll(".bu-tile")].map(t=>getComputedStyle(t).opacity)`), ["1", "1"]);
    assert.deepEqual(page.errors, []);
  });

  it("stops after three failures in a row", async () => {
    const page = await browser.openDashboard("?broken");
    await browser.load(page);
    await page.eval(pick(0, 1, 2, 3, 4));
    await page.click("Unsubscribe from 5");
    await page.click("Yes, unsubscribe");
    await page.until(`document.querySelector(".bu-status").textContent==="Paused"`);
    assert.match(await page.eval(`return document.querySelector(".bu-footer").innerText`), /Paused[^]*0 channels removed\. The other 5 are still in your pile[^]*changed its page/);
    assert.deepEqual(await page.eval("return unsubscribed"), []);
  });

  it("pauses when YouTube stops responding, then carries on with Try again", async () => {
    const page = await browser.openDashboard("?limit");
    await browser.load(page);
    await page.eval(pick(0, 1, 5, 6, 7, 8));
    await page.click("Unsubscribe from 6");
    assert.match(await page.eval(`return document.querySelector(".bu-footer").innerText`), /YouTube may stop responding/);
    await page.click("Yes, unsubscribe");
    await page.until(`document.querySelector(".bu-status").textContent==="Paused"`);
    assert.match(await page.eval(`return document.querySelector(".bu-footer").innerText`), /2 channels removed\. The other 4 are still in your pile[^]*Wait a few minutes/);
    await page.eval("window.limitLifted=true");
    await page.click("Try again");
    assert.equal(await page.eval("return unsubscribed.length"), 2, "asks again before continuing");
    await page.click("Yes, unsubscribe");
    await page.until(`document.querySelector(".bu-status").textContent==="Finished"`);
    assert.deepEqual((await page.eval("return unsubscribed")).sort(), [1, 2, 6, 7, 8, 9]);
    assert.equal(await page.eval(`return document.querySelectorAll(".bu-failed").length`), 0);
    assert.deepEqual(page.errors, []);
  });

  it("Stop ends the run after the current channel", async () => {
    const page = await browser.openDashboard("?stop");
    await browser.load(page);
    await page.eval(pick(0, 1, 5, 6));
    await page.click("Unsubscribe from 4");
    await page.click("Yes, unsubscribe");
    await sleep(400);
    await page.click("Stop");
    await page.until(`document.querySelector(".bu-status").textContent==="Finished"`);
    assert.equal(await page.eval("return unsubscribed.length"), 1);
  });

  it("review, undo, filters and search", async () => {
    const page = await browser.openDashboard("?review");
    await browser.load(page);
    const inPile = () => page.eval(`return Number(document.querySelector(".bu-pile-head b").textContent)`);
    await page.click("Review one by one");
    await page.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowLeft" });
    await sleep(500);
    assert.equal(await inPile(), 1);
    await page.click("Undo");
    assert.equal(await inPile(), 0);
    await page.click("Back to channels");
    const r = await page.eval(`const s=document.querySelector(".bu-search");s.value="kitchen";s.dispatchEvent(new Event("input"));return document.querySelectorAll(".bu-tile").length`);
    assert.equal(r, 9);
    assert.deepEqual(page.errors, []);
  });

  for (const blocked of [true, false]) {
    it(`website first screen holds the pitch and links, web font ${blocked ? "blocked" : "loaded"}`, async () => {
      const page = await browser.open("about:blank", { width: 1440, height: 860 });
      await page.cdp("Network.enable");
      if (blocked) await page.cdp("Network.setBlockedURLs", { urls: ["*fonts.googleapis.com*", "*fonts.gstatic.com*"] });
      await page.cdp("Page.navigate", { url: site("index.html") });
      await page.until(`document.querySelectorAll(".ss-tile").length`);
      const r = await page.eval(`await document.fonts.ready;return {bottom:document.querySelector(".strip").getBoundingClientRect().bottom,hero:document.getElementById("hero").offsetHeight/innerHeight}`);
      assert.ok(r.bottom <= 861 && Math.abs(r.hero - 0.8) < 0.01, JSON.stringify(r));
    });
  }

  for (const width of [375, 1440]) {
    it(`start screen and dashboard fit at ${width}px`, async () => {
      const page = await browser.openDashboard(`?fit${width}`, { width, height: 780 });
      const overflow = () => page.eval(`return [".bu-app",".bu-pitch",".bu-links",".bu-pile"].map(s=>document.querySelector(s)).filter(e=>e.getClientRects().length&&(e.getBoundingClientRect().right>innerWidth+1||e.scrollWidth>e.clientWidth+1)).map(e=>e.className)`);
      assert.deepEqual(await overflow(), []);
      await browser.load(page);
      await page.eval(pick(0, 1));
      assert.deepEqual(await overflow(), []);
    });
    it(`website works at ${width}px`, async () => {
      const page = await browser.open(site("index.html"), { width, height: 860 });
      await page.until(`document.querySelectorAll(".ss-tile").length`);
      const r = await page.eval(`
        const c=document.getElementById("count");c.value=200;c.dispatchEvent(new Event("input"));
        document.querySelector(".ss-tile").click();
        return {wide:document.documentElement.scrollWidth-innerWidth,hand:hand.textContent,ours:ours.textContent,swept:swept.textContent,
          broken:[...document.images].filter(i=>i.loading!=="lazy"&&i.complete&&!i.naturalWidth).map(i=>i.src)}`);
      assert.ok(r.wide <= 0, `overflows by ${r.wide}px`);
      assert.equal(r.hand, "600");
      assert.equal(r.ours, "203");
      assert.match(r.swept, /^1 swept in 1 click\. On YouTube that takes 3\.$/);
      assert.deepEqual(r.broken, []);
      assert.deepEqual(page.errors, []);
    });
  }
});
