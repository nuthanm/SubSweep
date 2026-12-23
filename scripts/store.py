"""Builds store/demo.gif and the upload package dist/subsweep-<version>.zip. Needs Pillow. Run through: npm run store"""
import json
import zipfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
paths = sorted((ROOT / "dist/frames").glob("*.png"))
images = [Image.open(p).convert("RGB").resize((800, 500), Image.LANCZOS) for p in paths]
# One palette for every frame, so colours do not flicker
sheet = Image.new("RGB", (800, 500 * 4))
for i, image in enumerate(images[j] for j in (0, len(images) // 2, -4, -1)):
    sheet.paste(image, (0, 500 * i))
palette = sheet.quantize(255, dither=Image.Dither.NONE)
flat = [i.quantize(palette=palette, dither=Image.Dither.NONE) for i in images]
flat[0].save(ROOT / "store/demo.gif", save_all=True, append_images=flat[1:], duration=[int(p.stem.split("-")[1]) for p in paths], loop=0, optimize=True)

extension = ROOT / "extension"
version = json.loads((extension / "manifest.json").read_text("utf-8"))["version"]
target = ROOT / f"dist/subsweep-{version}.zip"
with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
    for file in sorted(p for p in extension.rglob("*") if p.is_file()):
        z.write(file, file.relative_to(extension).as_posix())
print(target.name)
