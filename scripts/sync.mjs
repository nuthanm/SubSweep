// Copies the files the website shares with the extension into docs/.
import { copyFileSync } from "node:fs";
for (const file of ["field.js", "field.css"]) {
  copyFileSync(new URL(`../extension/${file}`, import.meta.url), new URL(`../docs/${file}`, import.meta.url));
}
