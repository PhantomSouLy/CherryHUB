"""Download the public Season card artwork and create numbered WebP assets."""
import argparse
import hashlib
import io
import json
import re
import urllib.request
from pathlib import Path
from PIL import Image, ImageOps

GACHA = Path(__file__).resolve().parents[1]
MANIFEST = GACHA / "assets/cards/manifest.json"
SOURCE = re.compile(r"https://cdn\.streamelements\.com/uploads/[a-zA-Z0-9_-]+\.(?:png|webp|jpe?g)$", re.I)
MAX_BYTES = 16 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 25_000_000

def sha(data):
    return hashlib.sha256(data).hexdigest()

def convert(data):
    with Image.open(io.BytesIO(data)) as original:
        original.load()
        image = ImageOps.exif_transpose(original)
        image.thumbnail((384, 512), Image.Resampling.LANCZOS)
        image = image.convert("RGBA" if "A" in image.getbands() or "transparency" in image.info else "RGB")
        out = io.BytesIO()
        image.save(out, "WEBP", quality=85, method=6)
        result = out.getvalue()
        with Image.open(io.BytesIO(result)) as check:
            check.verify()
        return result, image.size

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--refresh", action="store_true")
    args = parser.parse_args()
    text = (GACHA / "catalog.js").read_text()
    catalog = json.loads(text.split("window.CHERRY_GACHA = ", 1)[1].strip().rstrip(";"))
    previous = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {"cards": {}}
    entries = dict(previous.get("cards", {}))
    pending = {}
    seen = set()
    for c in catalog["cards"]:
        season, number = int(c["season"]), int(c["id"])
        source = c["image"]
        if season < 3 or not 1 <= number <= 51 or not SOURCE.fullmatch(source):
            raise ValueError("Invalid source or card identifier")
        key = f"{season}:{number:03d}"
        if key in seen:
            raise ValueError("Duplicate card ID")
        seen.add(key)
        rel = f"assets/cards/season-{season}/{number:03d}.webp"
        target = GACHA / rel
        old = entries.get(key, {})
        if not args.refresh and old.get("source") == source and old.get("path") == "/gacha/" + rel and target.is_file() and sha(target.read_bytes()) == old.get("sha256"):
            continue
        req = urllib.request.Request(source, headers={"User-Agent": "CherryHUB-Gacha-Archive/1.0"})
        with urllib.request.urlopen(req, timeout=30) as response:
            if not SOURCE.fullmatch(response.geturl()):
                raise ValueError("Unexpected CDN redirect")
            raw = response.read(MAX_BYTES + 1)
        if not raw or len(raw) > MAX_BYTES:
            raise ValueError("Invalid image size")
        converted, (width, height) = convert(raw)
        pending[target] = converted
        entries[key] = {"source": source, "path": "/gacha/" + rel, "sha256": sha(converted), "width": width, "height": height, "bytes": len(converted)}
        print(f"{key}: {width}x{height}, {len(converted)} bytes")
    if not seen:
        raise ValueError("Empty catalog, refusing archive")
    # Validate all sources before writing files.
    for target, data in pending.items():
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST.write_text(json.dumps({"version": 1, "cards": entries}, indent=2, sort_keys=True) + "\n")
    print(f"Verified {len(seen)} cards; converted {len(pending)}; {sum(entries[k]['bytes'] for k in seen)} bytes")

if __name__ == "__main__":
    main()
