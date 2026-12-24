"""Every request in all of Merav's review emails (docs/reviews/merav-*.txt), latest per text number, against the site now.
Run after every round and before reporting a round as done (lesson from 16 Nov 2026):

    python3 src/build.py && python3 src/tools/review_audit.py

Lists edits whose wording is not live, removals whose exact text is still a text on the site (identical texts share one
number, so a removal must reach every place that text appears), and every note, to check one by one (picture notes by eye)."""
import json, re, sys, unicodedata
from pathlib import Path
W = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(W / "src/tools"))
from apply_review import parse
norm = lambda s: re.sub(r"[\"'״׳“”]", "", re.sub(r"\s+", " ", unicodedata.normalize("NFC", s or ""))).strip()
D = json.loads((W / "public/text-review/data.js").read_text(encoding="utf-8")[len("window.TEXTS = "):].rstrip().rstrip(";"))
by = {it["id"]: it for it in D["items"]}
pages = norm("\n".join(re.sub(r"<[^>]+>", " ", p.read_text(encoding="utf-8")) for p in (W / "public/he").glob("*.html")))
latest, notes, adds_all, others = {}, [], [], []
for f in sorted((W / "docs/reviews").glob("merav-*.txt")):
    items, adds, other = parse(f.read_text(encoding="utf-8"))
    for i, it in items.items():
        if it["new"] or it["del"]:
            latest[i] = (f.stem[6:], it)
        if it["note"]:
            notes.append((f.stem[6:], i, it["note"], by.get(i, {}).get("he", "(gone)")))
    adds_all += [(f.stem[6:], a) for a in adds]
    others += [(f.stem[6:], o) for o in other]
ok = 0; look = []
for i, (src, it) in sorted(latest.items()):
    cur = by.get(i)
    if it["del"]:
        same = [x for x in D["items"] if norm(x["he"]) == norm(it["old"])]
        if same: look.append((i, src, "REMOVAL: THE SAME TEXT IS STILL ON THE SITE", f'{it["old"][:60]} at {same[0].get("paths")}'))
        else: ok += 1
        continue
    if cur and norm(cur["he"]) == norm(it["new"]): ok += 1
    elif len(norm(it["new"])) >= 25 and norm(it["new"]) in pages: ok += 1  # only long texts: a short word ("רשת") is on every page (bug found 17 Nov 2026)
    else: look.append((i, src, "EDIT NOT LIVE", f"she: {it['new'][:110]} || now: {cur['he'][:110] if cur else '(gone)'}"))
print("requests (latest per id):", len(latest), " live/done:", ok, " to look at:", len(look))
for x in look: print(" #%s [%s] %s: %s" % x)
print("\nNOTES:", len(notes))
for s, i, n, cur in notes: print(f" [{s}] #{i}: {n[:230]}\n      text now: {cur[:90]}")
print("\nADDS:", len(adds_all))
for s, a in adds_all: print(f" [{s}]", json.dumps(a, ensure_ascii=False)[:300])
print("\nOTHER:", others[:20])

# Things the owners asked to take off the site: none of them may come back on any page, Hebrew or English (24 Dec 2026).
GONE = {"working directly with the owners": r"מול הבעלים|directly with the owners", "comma after שקט": r"שקט, וזמן",
        "the most common mistake": r"הטעות הנפוצה|most common mistake", "what stays with you": r"מה נשאר אצלכם|What stays with you",
        "how we work abroad": r"איך אנחנו עובדים בחו|How we work abroad", "nectarine": r"נקטרינ|[Nn]ectarine",
        "tobacco": r"טבק|[Tt]obacco", "cherry project": r"למטע דובדבנים|Cherry orchard net", "maintenance": r"תחזוקה|[Mm]aintenance",
        "WhatsApp": r"וואטסאפ|WhatsApp", "loading sheds": r"[Ll]oading shed", "co-CEO": r"מנכ״ל משותף|[Cc]o-CEO",
        "visible illustration label": r">\s*(?:הדמיה\.|Illustration\.)", "Fruit Logistica": r"Fruit Logistica",
        "slogan with a dash": r"מיפתח פרויקטים [-–] חקלאות", "photo taken off the gallery (Merav, 24 Dec 2026)": r"/(?:s005|s150|s153)-\d", "project sizes": r"\d\s*(?:דונם|dunam)"}
back = [(k, str(p.relative_to(W / "public"))) for p in sorted((W / "public").glob("*.html")) + sorted((W / "public/he").glob("*.html"))
        for k, rx in GONE.items() if re.search(rx, re.sub(r"<(script|style|svg)\b.*?</\1>", "", p.read_text(encoding="utf-8"), flags=re.S))]
print("\nREMOVED THINGS THAT CAME BACK:", len(back))
for b in back: print("  %s: %s" % b)
sys.exit(1 if back else 0)
