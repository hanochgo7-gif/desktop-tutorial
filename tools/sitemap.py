"""Builds sitemap.xml from the site's pages: canonical URLs, language pairs, images, real lastmod.

Run from the repository root:  python3 tools/sitemap.py
"""
import re, subprocess, datetime
from pathlib import Path
from xml.sax.saxutils import escape
ROOT = Path(__file__).resolve().parents[1]
files = [p for d in ("", "services", "articles", "en", "en/services", "en/articles") for p in sorted((ROOT / d).glob("*.html"))]
today = datetime.date.today().isoformat()
dirty = set(subprocess.run(["git", "status", "--porcelain", "-uall"], cwd=ROOT, capture_output=True, text=True).stdout.split())
out = ['<?xml version="1.0" encoding="UTF-8"?>',
       '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">']
n = 0
for p in files:
    rel = p.relative_to(ROOT).as_posix(); h = p.read_text("utf-8")
    canon = re.search(r'<link[^>]*rel="canonical"[^>]*>', h)
    if not canon or re.search(r'noindex', h[:h.find("</head>")]):
        continue
    url = re.search(r'href="([^"]*)', canon[0])[1]
    mod = today if rel in dirty else subprocess.run(["git", "log", "-1", "--format=%as", "--", rel], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    out.append(f"  <url>\n    <loc>{escape(url)}</loc>\n    <lastmod>{mod}</lastmod>")
    for l in re.findall(r'<link[^>]*hreflang=[^>]*>', h):
        out.append(f'    <xhtml:link rel="alternate" hreflang="{re.search(chr(34).join(("hreflang=", "([^", "]*)")), l)[1]}" href="{escape(re.search(chr(34).join(("href=", "([^", "]*)")), l)[1])}"/>')
    imgs = []
    main = h[h.find("<main"):h.find("</main>")]
    for s in re.findall(r'<img[^>]*?src="([^"]*images/[^"]*)"', main):
        u = "https://gotovski.com/" + s[s.find("images/"):]
        if u not in imgs: imgs.append(u)
    out += [f"    <image:image><image:loc>{escape(u)}</image:loc></image:image>" for u in imgs[:60]]
    out.append("  </url>"); n += 1
out.append("</urlset>")
(ROOT / "sitemap.xml").write_text("\n".join(out) + "\n", "utf-8")
print(n, "URLs")
