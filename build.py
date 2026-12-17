#!/usr/bin/env python3
import base64, pathlib, shutil
root=pathlib.Path(__file__).parent; dist=root/'dist'
if dist.exists(): shutil.rmtree(dist)
dist.mkdir(parents=True)
for name in ['index.html','book.html','app.js','styles.css','books.json','robots.txt']:
    shutil.copy(root/name, dist/name)
shutil.copytree(root/'books', dist/'books')
for f in sorted((root/'data').glob('bundle-*.b64')):
    out=dist/'books/computing-career/bundles'/(f.stem+'.bin')
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_bytes(base64.b64decode(f.read_text()))
cover=dist/'books/computing-career/pages/page-001.webp'
cover.parent.mkdir(parents=True,exist_ok=True)
cover.write_bytes(base64.b64decode((root/'data/cover-computing-career.b64').read_text()))
print('built flipbook dist')
