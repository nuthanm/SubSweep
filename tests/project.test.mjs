import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (file) => readFileSync(path.join(root, file), "utf8");
const manifest = JSON.parse(read("extension/manifest.json"));

it("manifest files exist and versions match", () => {
  const files = [manifest.background.service_worker, ...Object.values(manifest.icons), ...manifest.content_scripts.flatMap((c) => [...c.js, ...c.css])];
  for (const file of files) assert.ok(existsSync(path.join(root, "extension", file)), file);
  assert.equal(manifest.version, JSON.parse(read("package.json")).version);
  assert.match(read("CHANGELOG.md"), new RegExp(`## ${manifest.version}`));
});
it("runs on youtube.com only, with no extra permissions", () => {
  assert.deepEqual(manifest.content_scripts[0].matches, ["https://www.youtube.com/*"]);
  assert.equal(manifest.permissions, undefined);
  assert.equal(manifest.host_permissions, undefined);
});
it("makes no network requests of its own", () => {
  for (const file of ["content.js", "field.js", "background.js"]) assert.doesNotMatch(read(`extension/${file}`), /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon/);
});
it("website copies are in sync (npm run sync)", () => {
  for (const file of ["field.js", "field.css"]) assert.equal(read(`docs/${file}`), read(`extension/${file}`), file);
});
it("local links point to real files", () => {
  for (const [file, pattern] of [["README.md", /(?:\]\(|src=")([^)"#\s]+)/g], ["docs/index.html", /(?:href|src)="([^"#]+)/g], ["docs/privacy.html", /(?:href|src)="([^"#]+)/g]]) {
    for (const [, link] of read(file).matchAll(pattern)) {
      if (!/^https?:/.test(link)) assert.ok(existsSync(path.join(root, path.dirname(file), link)), `${file}: ${link}`);
    }
  }
});
it("shared links have a full preview card", () => {
  const png = readFileSync(path.join(root, "docs/assets/share.png"));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.ok(png.length < 300_000, "WhatsApp may skip large pictures");
  for (const file of ["docs/index.html", "docs/privacy.html"]) {
    const html = read(file);
    for (const tag of ["og:type", "og:site_name", "og:url", "og:title", "og:description", "og:image:width", "og:image:height", "og:image:alt", "twitter:title", "twitter:description"]) assert.match(html, new RegExp(`"${tag}" content="[^"]+"`), `${file}: ${tag}`);
    for (const tag of ["og:image", "twitter:image"]) assert.match(html, new RegExp(`"${tag}" content="https://nuthanm.github.io/SubSweep/assets/share.png\\?v=\\d+"`), `${file}: ${tag}`);
    assert.match(html, /"twitter:card" content="summary_large_image"/);
  }
});
