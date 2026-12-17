#!/usr/bin/env python3
"""Add or update a book in the flipbook system.

Usage:
  python3 tools/add_book.py BOOK.pdf --slug my-book --title "MY BOOK" \
      --title-bn "আমার বই" --subtitle "..." --authors "Name" \
      [--chapter-starts 2,18,43] [--printed-offset 8] [--width 850]

Renders every PDF page to WebP under books/<slug>/pages/, writes
books/<slug>/config.json and adds/updates the entry in books.json.
Then commit + push; Vercel redeploys automatically (or redeploy manually).
Requires: PyMuPDF (fitz) and Pillow.
"""
import argparse, base64, hashlib, json, pathlib, sys

root = pathlib.Path(__file__).resolve().parent.parent

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf")
    ap.add_argument("--slug", required=True)
    ap.add_argument("--title", required=True)
    ap.add_argument("--title-bn", default="")
    ap.add_argument("--subtitle", default="")
    ap.add_argument("--authors", default="")
    ap.add_argument("--chapter-starts", default="")
    ap.add_argument("--printed-offset", type=int, default=0)
    ap.add_argument("--width", type=int, default=850)
    ap.add_argument("--quality", type=int, default=62)
    a = ap.parse_args()

    import fitz
    from PIL import Image
    import io

    book_dir = root / "books" / a.slug
    pages_dir = book_dir / "pages"
    pages_dir.mkdir(parents=True, exist_ok=True)
    for old in pages_dir.glob("page-*.webp"):
        old.unlink()

    doc = fitz.open(a.pdf)
    total = len(doc)
    for i, page in enumerate(doc, 1):
        zoom = a.width / page.rect.width
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom))
        img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        img.save(pages_dir / f"page-{i:03d}.webp", "WEBP", quality=a.quality, method=6)
        if i % 50 == 0:
            print(f"  {i}/{total}")
    print(f"rendered {total} pages -> {pages_dir}")

    starts = [int(x) for x in a.chapter_starts.split(",") if x.strip()]
    old_cfg = {}
    cfg_path = book_dir / "config.json"
    if cfg_path.exists():
        old_cfg = json.loads(cfg_path.read_text())
    cfg = {
        "title": a.title,
        "subtitle": a.subtitle or old_cfg.get("subtitle", ""),
        "authors": a.authors or old_cfg.get("authors", ""),
        "totalPages": total,
        "pagePattern": "pages/page-{page}.webp",
        "pagePad": 3,
        "printedPageOffset": a.printed_offset,
        "chapterStarts": starts or old_cfg.get("chapterStarts", []),
        "chapters": old_cfg.get("chapters", []) if not starts else [],
    }
    cfg_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2))

    # Pack pages into bundles (fast lazy loading) + base64 data for git push
    bundles_dir = book_dir / "bundles"; bundles_dir.mkdir(exist_ok=True)
    data_dir = root / "data"; data_dir.mkdir(exist_ok=True)
    for old in list(bundles_dir.glob("bundle-*.bin")) + list(data_dir.glob(f"bundle-{a.slug}-*.b64")):
        old.unlink()
    page_files = sorted(pages_dir.glob("page-*.webp"))
    bundles, cur, size, idx = [], [], 0, 0
    def flush(cur, idx):
        blob = b"".join(pathlib.Path(f).read_bytes() for f, pg, o, l in cur)
        name = f"bundle-{idx:02d}.bin"
        (bundles_dir / name).write_bytes(blob)
        (data_dir / f"bundle-{a.slug}-{idx:02d}.b64").write_text(base64.b64encode(blob).decode())
        bundles.append({"file": f"bundles/{name}", "sha1": hashlib.sha1(blob).hexdigest(),
                        "size": len(blob), "entries": [[pg, o, l] for f, pg, o, l in cur]})
    for i, f in enumerate(page_files, 1):
        l = f.stat().st_size
        if size + l > 900000 and cur:
            flush(cur, idx); idx += 1; cur = []; size = 0
        cur.append((str(f), i, size, l)); size += l
    if cur: flush(cur, idx)
    (bundles_dir / "manifest.json").write_text(json.dumps({"bundles": bundles}))
    cover = page_files[0].read_bytes()
    (data_dir / f"cover-{a.slug}.b64").write_text(base64.b64encode(cover).decode())
    print(f"packed {len(bundles)} bundles")

    books_path = root / "books.json"
    data = json.loads(books_path.read_text()) if books_path.exists() else {"books": []}
    entry = {
        "slug": a.slug, "title": a.title, "title_bn": a.title_bn or a.title,
        "subtitle": cfg["subtitle"], "authors": cfg["authors"], "pages": total,
        "cover": f"books/{a.slug}/pages/page-001.webp",
    }
    data["books"] = [b for b in data["books"] if b["slug"] != a.slug] + [entry]
    books_path.write_text(json.dumps(data, ensure_ascii=False, indent=2))
    print(f"books.json updated: {a.slug} ({total} pages)")
    print("Next: git add -A && git commit && git push  (Vercel auto-deploys)")

if __name__ == "__main__":
    main()
