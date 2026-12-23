// Draws docs/assets/share.png, the picture shown when the website link is shared.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { launch, root } from "../tests/browser.mjs";

const browser = await launch();
const page = await browser.open(pathToFileURL(path.join(root, "scripts/share.html")).href, { width: 1200, height: 630 });
await page.until(`document.readyState==="complete"&&document.querySelectorAll(".ss-tile").length===6`);
const font = await page.eval(`await document.fonts.ready;return [...document.fonts].some(f=>f.family.includes("Archivo")&&f.status==="loaded")`);
const fits = await page.eval(`const m=document.querySelector("main"),b=[...m.children].map(e=>e.getBoundingClientRect());const t=[...document.querySelectorAll(".ss-tile")].map(e=>e.getBoundingClientRect());return b[0].top>=40&&b.at(-1).bottom<=590&&!t.some(t=>b.some(b=>t.left<b.right+10&&t.right>b.left-10&&t.top<b.bottom&&t.bottom>b.top))`);
if (font && fits) writeFileSync(path.join(root, "docs/assets/share.png"), await page.screenshot());
await browser.close();
if (!font) throw new Error("The Archivo font did not load, so share.png was left as it was. Check your connection.");
if (!fits) throw new Error("The text does not fit the card or touches a tile, so share.png was left as it was.");
