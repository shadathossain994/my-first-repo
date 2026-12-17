#!/usr/bin/env python3
"""Build dist/: copy app + books, decode base64 bundle data into .bin files."""
import base64, json, pathlib, re, shutil
root = pathlib.Path(__file__).parent
dist = root / 'dist'
if dist.exists():
    shutil.rmtree(dist)
dist.mkdir(parents=True)
for name in ['index.html', 'book.html', 'app.js', 'styles.css', 'books.json', 'robots.txt',
    'platform.html', 'platform.js', 'supabase-config.js']:
    shutil.copy(root / name, dist / name)
shutil.copytree(root / 'books', dist / 'books')
slugs = [b['slug'] for b in json.loads((root / 'books.json').read_text())['books']]
for f in sorted((root / 'data').glob('*.b64')):
    m = re.match(r'bundle-(?:(.+)-)?(\d+)$', f.stem)
    if m:
        slug = m.group(1) or 'computing-career'
        out = dist / 'books' / slug / 'bundles' / f'bundle-{m.group(2)}.bin'
    elif f.stem.startswith('cover-'):
        slug = f.stem[len('cover-'):]
        out = dist / 'books' / slug / 'pages' / 'page-001.webp'
    else:
        continue
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(base64.b64decode(f.read_text()))
print('built flipbook dist for', ', '.join(slugs))
