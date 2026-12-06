"""Builds the text-review page for the owners: every Hebrew text on the site, page by page, in the order a visitor reads it.
Run after build.py: python3 src/tools/text_review.py  ->  public/text-review/ (noindex; not in the sitemap or the menus).
Each item keeps its place in content.py (`path`), so the changes that come back can be applied exactly."""
import hashlib
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

SRC = Path(__file__).resolve().parents[1]
PUB = SRC.parent / "public"
OUT = PUB / "text-review"
sys.path.insert(0, str(SRC))
import content as C  # noqa: E402

HEB = re.compile(r"[֐-׿]")
SITE = "https://miftah-site.vercel.app"

# the visitor's order; the names are what Merav calls the pages
PAGES = [("index", "עמוד הבית"), ("net-houses", "בתי רשת"), ("banana-net-houses", "בתי רשת לבננות"),
         ("orchard-hail-nets", "רשתות ברד למטעים"), ("how-we-build", "כך בונים (ההדמיה)"), ("turnkey-farms", "חוות מפתח בחו״ל"),
         ("projects", "פרויקטים"), ("about", "אודות"), ("contact", "יצירת קשר"), ("profile", "פרופיל החברה (להדפסה)"),
         ("globe", "הגלובוס"), ("404", "עמוד ״הדף לא נמצא״"), ("privacy", "מדיניות פרטיות"), ("accessibility", "הצהרת נגישות")]
OPTIONAL = {"404", "privacy", "accessibility", "profile"}

TAGS = {"h1": "כותרת ראשית", "h2": "כותרת", "h3": "כותרת משנה", "h4": "כותרת משנה", "p": "פסקה", "li": "פריט ברשימה",
        "a": "קישור", "button": "כפתור", "dt": "שם שורה", "dd": "תוכן שורה", "th": "כותרת בטבלה", "td": "תא בטבלה",
        "figcaption": "כיתוב מתחת לתמונה", "label": "שם של שדה בטופס", "option": "אפשרות לבחירה", "summary": "שאלה (נפתחת בלחיצה)",
        "legend": "כותרת בטופס", "blockquote": "ציטוט", "caption": "כותרת טבלה", "span": "תווית", "small": "הערה קטנה",
        "strong": "הדגשה", "b": "הדגשה", "em": "הדגשה"}
BLOCK = set(TAGS) | {"div", "section", "header", "footer", "nav", "main", "aside", "figure", "form", "ul", "ol", "dl", "table", "tr"}
VOID = {"img", "br", "hr", "input", "meta", "link", "source", "wbr", "col", "area", "base", "embed", "param", "track"}


def norm(s):
    return re.sub(r"\s+", " ", s.replace("⁦", "").replace("⁩", "").replace(" ", " ")).strip()


class Page(HTMLParser):
    """Visible text in blocks (tag, inside header/footer?), plus the texts nobody sees on screen (title, description, alt, aria)."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack, self.blocks, self.hidden, self.skip = [], [], [], 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta" and a.get("name") == "description":
            self.hidden.append(("meta", a.get("content", "")))
        for k in ("alt", "aria-label", "title", "placeholder"):
            if a.get(k):
                self.hidden.append(("placeholder" if k == "placeholder" else "alt" if k == "alt" else "aria", a[k]))
        if tag in VOID:
            return
        if tag in ("script", "style", "noscript", "svg", "template"):
            self.skip += 1
        self.stack.append((tag, a.get("class", "")))
        if tag in BLOCK or tag == "title":
            self.blocks.append([tag, a.get("class", ""), "", any(t in ("header", "footer") for t, _ in self.stack[:-1])])

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        while self.stack:
            t, _ = self.stack.pop()
            if t in ("script", "style", "noscript", "svg", "template"):
                self.skip -= 1
            if t == tag:
                break
        if tag in BLOCK or tag == "title":
            self.blocks.append(["_", "", "", False])  # text after a block closes starts a new run

    def handle_data(self, d):
        if self.skip or not self.blocks:
            return
        self.blocks[-1][2] += d


def where(slug):
    f = PUB / ("globe/index.html" if slug == "globe" else f"he/{slug}.html")
    p = Page(); p.feed(f.read_text(encoding="utf-8"))
    runs = [(t, c, norm(x), hf) for t, c, x, hf in p.blocks if norm(x)]
    return runs, [(k, norm(v)) for k, v in p.hidden]


def label(tag, cls):
    if "btn" in cls:
        return "כפתור"
    if tag == "title":
        return "כותרת בלשונית הדפדפן ובגוגל"
    return TAGS.get(tag, "טקסט")


def walk(obj, path):
    """Every Hebrew string in content.py, with how to find it again."""
    if isinstance(obj, str):
        if HEB.search(obj):
            yield path, obj
    elif isinstance(obj, dict):
        for k, v in obj.items():
            yield from walk(v, f"{path}[{k!r}]")
    elif isinstance(obj, (list, tuple)):
        for i, v in enumerate(obj):
            yield from walk(v, f"{path}[{i}]")


def english_for(path):
    """The English twin of a (English, Hebrew) pair, shown small for reference."""
    m = re.match(r"(.*)\[1\]$", path)
    if not m:
        return ""
    try:
        v = eval("C." + m.group(1))  # noqa: S307 - our own content module
    except Exception:
        return ""
    return v[0] if isinstance(v, tuple) and len(v) == 2 and isinstance(v[0], str) and not HEB.search(v[0]) else ""


COND = {"FORM_MSG", "FORM", "FORM_BRIEF_KEYS", "FORM_OFFLINE", "GLOBE", "SIM"}  # shown only in some states (a form error, the globe's hint)
USE = "".join((SRC / f).read_text(encoding="utf-8") for f in ("assets/site.js", "assets/build-sim.js"))


def keys(path):
    return [k for k in re.findall(r"\['([a-z_0-9]+)'\]", path)][:1]


IDS = SRC / "data/text-review-ids.json"    # content.py path -> id, so an owner's saved progress and the ids in her emails stay valid
BASE = SRC / "data/text-review-base.json"  # id -> the text the owners first saw, to show what changed since
REVIEWS = SRC.parent / "docs/reviews"       # the owners' emails, kept as sent
HELD = {  # changes she asked for that wait for a decision (ledger 7b, 7f)
}
# requests that reached Hanoch and were handled another way (a small fix to the wording, or a reason to keep the text): the editor
# files her saved request away with the answer, so it does not wait in her list (11 Nov 2026)
CLOSED = {
    67: "הלשונית בבחירת הגידול נקראת עכשיו ״מטעים״, והדובדבנים בתוכה. ״תפוחים״ שנשאר כאן הוא שם הפרויקט ברמת הגולן בעמוד הפרויקטים.",
    277: "עלה, עם פסיק לפני ״ואז״.",
    297: "נראה שזו תקלה בהדמיה ולא בטקסט: התמונה עברה לפרק הבא (סתיו) כשהכרטיס של ״פורק ברד״ עוד היה על המסך. תיקנו את התזמון: עכשיו התמונה מתחלפת רק כשהכרטיס הבא מגיע לאמצע המסך. הטקסט של הפרק נשאר.",
    299: "נראה שזו תקלה בהדמיה ולא בטקסט: התמונה עברה לפרק הבא כשהכרטיס הזה עוד היה על המסך. תיקנו את התזמון, והטקסט על פורק הברד נשאר. הנוסח שכתבת (״להיפרס באביב״) נמצא בפרק הבא, ״סתיו״.",
    300: "נראה שזו תקלה בהדמיה ולא בטקסט: התמונה התחלפה מוקדם מדי. תיקנו את התזמון, והכרטיס ״סתיו״ נשאר. ״כתובת אחת״ הוא הפרק האחרון.",
    320: "נראה שההחלפה של ״לשטח״ ב״השטח״ (בשביל ״תכנון השטח״) נגעה גם כאן. השארנו ״לשטח״, שזו המשמעות כאן.",
    325: "נראה שההחלפה של ״לשטח״ ב״השטח״ (בשביל ״תכנון השטח״) נגעה גם כאן. השארנו ״לשטח״, שזו המשמעות כאן.",
    423: "עלה כשאלה אחת יחד עם #432: ״האם מדובר בפרויקט חדש או במטע קיים?״, עם שתי תשובות לבחירה. השדה כאן היום הוא שאלת המדינה.",
    447: "עלה ככותרת של שדה הגידול: ״מה סוג הגידול המבוקש?״. כאן נשאר הטקסט הקטן שמתחת לשדה.",
    313: "עלה. הכותרת הזו זהה עכשיו לכותרת הראשית של העמוד (״חוות חקלאיות עד מפתח״), ולכן בעורך שתיהן מופיעות כטקסט אחד.",
}
REPLY = {
    1: "שם החברה מופיע עם הסלוגן בשתי השפות, באותו גופן ובאותו משקל.",
    3: "הסלוגן בלי מקף. בכותרת בעמוד הבית שם החברה למעלה, והסלוגן מתחתיו בדיוק באותו רוחב, מה־מ׳ של ״מיפתח״ ועד ה־ת׳ של ״בית״.",
    23: "מדיניות הפרטיות מסבירה מה קורה לפרטים שמשאירים בטופס: מה נאסף (רק מה שמולא), לשם מה (כדי לחזור לפונה), מי רואה (ההנהלה והמשרד; לא מוכרים ולא מעבירים), כמה זמן שומרים, ואיך מבקשים לעיין או למחוק. זו דרישה של חוק הגנת הפרטיות. כדאי לעבור עליה ולוודא שהיא נכונה אצלכם.",
    32: "הבהרנו את הסרטון: פחות הצללה למעלה ובאמצע. בתחתית, מתחת לכותרת, ההצללה נשארה כדי שהכותרת תהיה קריאה.",
    33: "אפשר, אבל רק בסרטון שנפתח בלחיצה: דפדפנים לא מאפשרים צליל בסרטון רקע שמתחיל לבד. צריך קטע מוזיקה עם רישיון שימוש. יש לכם קטע שאתם אוהבים?",
    38: "שוברי הרוח עברו לחלק משלהם למטה בעמוד בתי הרשת: ״שוברי רוח במטע״.",
    40: "השלב ״תחזוקה״ ירד מרשימת השלבים של חוות המפתח, ובראש הרשימה נוסף שלב ״איתור״.",
    47: "אין לנו עדיין צילום אמיתי של המפעל. צילום או סרטון קצר משם יחזק מאוד את השורה הזו.",
    49: "ישראל נוספה לרשימה.",
    86: "שורת ״מבנה״ בלשונית ״מטעים״ מכילה עכשיו את מה שכתבת: מערכות תמיכה והדליה לגידולים השונים. קיר פירותי.",
    97: "נוספה שורת ״עונה״ מתחת ל״מבנה ותמיכה״.",
    282: "עמודים עגולים על בסיס בטון מרובע כבר מופיעים בתמונה של הפרק הזה. אם צריך לראות את חתיכת הברזל שעליה יושב העמוד, נעשה תקריב.",
    283: "בתמונה של פרק הכבלים העובד בסל ההרמה לובש עכשיו רתמת בטיחות מחוברת.",
    284: "בתמונה של פרק הכבלים העובד בסל ההרמה לובש עכשיו רתמת בטיחות מחוברת.",
    287: "תמונת הפרק הזה צוירה מחדש: הרשת נפרסת ברצועות לאורך השורות, רצועה אחרי רצועה, וכיוון המשיכה הוא לאורך התפרים.",
    288: "תמונת הפרק הזה צוירה מחדש: הרשת נפרסת ברצועות לאורך השורות, וכיוון המשיכה הוא לאורך התפרים.",
    295: "תמונת הברד צוירה מחדש: רצועות רשת ארוכות לכל אורך המבנה, עם עמק בין רצועה לרצועה, בלי קוביות.",
    301: "תמונת הסתיו צוירה מחדש: כל רצועה מגולגלת על הכבל שלה כמו נקניקיה, לכל אורך השורה.",
    341: "על הגלובוס כבר יש נקודות לספרד, פורטוגל, מקסיקו, הודו, הונדורס, גאורגיה ובלארוס. ״אפריקה״ חסרה כי לא ידוע לנו באיזו מדינה. באיזו מדינה באפריקה עבדתם?",
    342: "כדי להוסיף קיבוצים ויישובים צריך רשימה: שם המקום, מה נבנה שם ובאיזו שנה, ואישור של הלקוח לפרסם את השם. אפשר להוסיף תמונה לכל פרויקט.",
    359: "אפשר להוסיף קישור או ציטוט, ברגע שהלקוח מאשר בכתב.",
    361: "מעולה. כשיהיו אישורים, נוסיף את השמות.",
    363: "מעולה. כשיגיע אישור בכתב, נוסיף את השם ותמונה של הפרויקט.",
    364: "מעולה. כשיגיעו אישורים בכתב, נוסיף המלצות ותמונות.",
    366: "מעולה. כשיגיעו אישורים בכתב, נוסיף המלצות ותמונות.",
    374: "שלחי שמות, תפקידים ותמונות של שלושת בעלי התפקידים, ונוסיף אותם.",
    475: "נוסף שלב ״אישור ויציאה לדרך״: אישור הצעת המחיר, סגירת לוחות זמנים ויציאה לתחילת הפרויקט.",
    486: "זו פנייה לחברות שאולי ירצו לעבוד איתכם: חברות טכנולוגיה לחקלאות (״אגרו־טק״), חברות שמנהלות חוות, וספקים. אם זה לא מתאים לכם, נוריד את הקטע.",
    575: "ישראל נוספה לרשימת המדינות.",
}
REPLY.update(CLOSED)
# answers to her round of 15 Nov 2026 (docs/reviews/merav-2026-11-15.txt), shown in that round
ROUND_REPLY = {
    3: "הסלוגן מיושר עכשיו בדיוק: מתחיל מתחת ל־מ׳ של ״מיפתח״ ומסתיים מתחת ל־ם׳ של ״פרויקטים״, בכל גודל מסך.",
    167: "תמונות ההדמיה צוירו מחדש: עמודי ההיקף בנטייה קלה החוצה ועל בטונים, העמודים הפנימיים ישר באדמה, והעוגנים קבורים ורק האוזן שלהם בולטת עם כבל העיגון.",
    256: "השורה התחתונה (מתחת להדליה) ירדה. נשארה שורת ״גידולים״ אחת.",
    681: "השלבים מוצגים עכשיו כתהליך: 4 שלבים ממוספרים עם חץ ביניהם, והפריטים בתוך כל שלב.",
    56: "באנגלית השלב הראשון נקרא Feasibility study.",
    78: "הפסיק ירד: ״בית רשת לאבוקדו פורטוגל״.",
    257: "השורה הזו ירדה, כמו שביקשת. רשימת הגידולים נמצאת בשורה ״גידולים״ העליונה.",
    276: "בתמונה של השלב הזה הכבלים בגלילים קטנים של כבל פלדה כסוף.",
    279: "בלי חוטים: רק מקלות סימון. אחד מחזיק מכשיר מדידה והשני תוקע את המקלות.",
    284: "העוגנים קבורים ורק האוזן המתכתית והכבל נראים; עמודי ההיקף נוטים מעט החוצה, עמוד אחד בכל נקודה; הסל של במת ההרמה מתחת לגובה הכבלים.",
    287: "הרשת נפרסת לאורך השורות עד הקצה, חלק מהמבנה בפריסה מלאה וחלק בפריסה חלקית, בלי גלילים סגורים.",
    290: "רשת הקיר צמודה לכבלי העיגון, עמודי ההיקף נוטים החוצה, ובלי דלת.",
    295: "נוספו אביזרי פריקת הברד בקו המפגש בין הרצועות, והמבנה תוקן כמו בשאר השלבים.",
    298: "הרשת נפתחת לשני הצדדים בקו המפגש, והברד יורד דרך הפתח אל המעבר שבין שורות העצים.",
    301: "הרשת מתקפלת רק לאורך השורות, בצרור מתוח ומהודק לכל אורך השורה.",
    585: "המבנה תוקן כמו בשאר השלבים, והשניים שלוחצים ידיים עומדים במרכז התמונה, כך שהכרטיס עם המלל לא מסתיר אותם, והסמל על החולצה נראה.",
    319: "באנגלית כתוב: A one-stop shop, under one roof!",
    320: "הפריטים מופיעים אחד אחרי השני, ממוספרים לפי הסדר.",
    314: "עלה, עם ״(במקרה הצורך)״ במקום ״(במקרה בצורך)״.",
}
# A new round starts clean (Hanoch, 12 Nov 2026): the link shows the site as it is, with nothing waiting and no answers from
# the earlier rounds (those stay in docs/reviews and the ledger). Changing ROUND starts another clean round.
# What is still open and only the owners can give (Hanoch, 18 Nov 2026): the editor shows it as the tab "מה נשאר", one simple field
# per item, and her answers go into the email she sends from the editor. Photos cannot be uploaded from the editor yet: she marks
# that she sent them (WhatsApp or email) and says which.
TODO = [
    {"k": "places", "t": "שמות ישובים ברשימת הפרויקטים בישראל", "why": "את השמות האלה לא הצלחנו לזהות. לאיזה ישוב או מקום הכוונה?",
     "f": [{"k": n, "l": n} for n in ("עמק", "צבר", "קמה", "יצור", "חוות מתיתיהו", "חוות פיכמן", "מו״פ צפון")]},
    {"k": "greece", "t": "הפרויקט ביוון", "why": "יוון מופיעה ברשימת המדינות ובגלובוס בתור ״פרויקט חקלאי״. מה בדיוק נעשה שם?",
     "f": [{"k": "what", "l": "מה עשיתם ביוון (סוג המבנה או הפרויקט, ואם אפשר האזור)", "y": "area"}]},
    {"k": "photos", "t": "צילומים אמיתיים במקום הדמיות", "why": "שלחי לחנוך בוואטסאפ או במייל, וסמני כאן מה שלחת.",
     "f": [{"k": "avocado", "l": "צילום מהפרויקט בפורטוגל (אבוקדו)", "y": "check"},
           {"k": "plant", "l": "צילום או סרטון מהמפעל", "y": "check"}, {"k": "more", "l": "הערות על הצילומים", "y": "area"}]},
    {"k": "clients", "t": "לקוחות שאישרו להופיע באתר", "why": "ביקשת להוסיף שמות, המלצות ותמונות מלקוחות. רק אחרי אישור בכתב מהם.",
     "f": [{"k": "list", "l": "מי אישר, ולמה (שם / המלצה / תמונות). למשל: ברעם, מצובה, חניתה, יחיעם, גשר הזיו, כברי, בית העמק, אלרום, רמת מגשימים", "y": "area"}]},
    {"k": "music", "t": "מוזיקת רקע לסרטון", "why": "אפשר רק בסרטון שנפתח בלחיצה, ורק עם קטע שיש עליו רישיון שימוש.",
     "f": [{"k": "m", "l": "קישור לקטע, או ״לא צריך״"}]},
    {"k": "group", "t": "השם הרשמי של השותפות", "why": "באתר כתוב ״קבוצת מיפתח - גרין״. זה השם הנכון? (כדאי לבדוק עם יפתח)",
     "f": [{"k": "name", "l": "השם הנכון"}]},
    {"k": "legal", "t": "פרטים לעמודי הפרטיות והנגישות", "why": "החוק מבקש לציין מי אחראי. בלי זה העמודים לא שלמים.",
     "f": [{"k": "company", "l": "השם הרשמי של החברה ומספר ח.פ."}, {"k": "a11y", "l": "רכז/ת נגישות: שם, טלפון ומייל"}, {"k": "mail", "l": "מייל לפניות בנושא פרטיות"}]},
]

NEWS = [  # what changed since her last round (18-23 Nov 2026), page by page, for the "מה חדש" tab
    {"p": "index", "t": "עמוד הבית", "i": [
        "הכותרת הראשית עברה לפינה התחתונה, וחקלאות שיש לה בית בגובה הכפתורים (״ח״ מתחת ל״מ״, ״ת״ בקו של ״ם״).",
        "בחלק ״איזה בית רשת מתאים לגידול שלכם?״: תמונה קטנה בכל כפתור, צילומים אמיתיים למטעים ולקיווי, ״נקטרינה ועוד״ בגידולים אחרים, והשורה מתחת לכותרת ירדה.",
        "כרטיס ״חוות שלמות בעולם״ קיבל הדמיה של חווה שלמה ממבט על.",
        "כרטיס ״בתי רשת ופרויקטים חקלאיים״: טקסט קצר יותר.",
        "התיקונים שלך מ-23.11 (ניתוח פיננסי וכלכלי, ולתנאי הסביבה)."]},
    {"p": "net-houses", "t": "בתי רשת", "i": [
        "״החלקים של המבנה״: הדמיה מציאותית של בית רשת עם 6 מספרים שתואמים לרשימה, במקום השרטוט.",
        "הנוסח החדש שלך: כבלי שוליים מעגנים ליסוד בטון, ההדליה והתמיכה מוקמות יחד עם המבנה, פתרונות הצללה לאזורי תפעול, ״ספרו לנו על התוכניות שלכם״."]},
    {"p": "how-we-build", "t": "כך בונים (ההדמיה)", "i": [
        "כל 11 השקופיות תוקנו לפי ההערות והצילומים של חנוך: עמודים על בטון, עיגון עם עין ומהדקי 8, הרשת מעל הכבלים, שורות לאורך, לוגו קטן בחולצה.",
        "הכיתוב תמיד בצד אחד ולא מסתיר את התמונה. בטלפון רואים את התמונה המלאה.",
        "״מהשטח״: שלוש תמונות אמיתיות חדשות, ותמונת הכלניות עם עמודים ורשת ישרים."]},
    {"p": "turnkey-farms", "t": "חוות חקלאיות עד מפתח", "i": [
        "הדמיית החווה השלמה ממבט על היא עכשיו הרקע של הכותרת, ובמקומה בעמוד מופיע הסרטון של Atlantrees בפורטוגל (גם בעמוד פרויקטים).",
        "ירדו: ״איפה״, ״מה נשאר אצלכם״, ״הטעות הנפוצה ביותר״ ו״בתי רשת בפורטוגל״. ״חוות חקלאיות עד מפתח״ עומד לבד, במרכז. כותרת הסרטון: ״חווה חקלאית ובתי רשת לגידול אבוקדו בפורטוגל״.",
        "הכפתור למעלה: ״פרופיל החברה״.",
        "״מגוון השירותים שלנו״: חמישה שלבים בראשי פרקים, עם ״ביצוע״ בסוף, ופסקת פתיחה קצרה."]},
    {"p": "projects", "t": "פרויקטים", "i": [
        "חלק חדש: בתי רשת למטע אבוקדו בפורטוגל עם Atlantrees, עם הסרטון שלהם וקישור לאתר שלהם.",
        "גלריה חדשה: 84 תמונות לפי נושאים, סינון בלחיצה, ותצוגה גדולה עם חיצים. נוספו תמונות מהדרייב ושלוש תמונות קיווי.",
        "ישובים: פנימיית מנוף במקום יד נתן, רבדים במקום מעלה החמישה, נוספו צופר ופארן.",
        "ירד החלק ״איך אנחנו עובדים בחו״ל״."]},
    {"p": "globe", "t": "הגלובוס", "i": ["הישובים בישראל: נקודות קטנות, ושמות שלא עולים זה על זה."]},
    {"p": "about", "t": "אודות", "i": ["״ההנהלה שלנו״: יפתח, מרב, נועם הספל, נעם פפר ומירי אליאס, עם הטקסטים ששלחת. חברה משפחתית מאז 2003."]},
    {"p": "index", "t": "בכל האתר", "i": [
        "תפריט חדש בטלפון: שעה, האם המשרד פתוח, כפתורי יצירת קשר, ותמונה לכל עמוד.",
        "רקע עדין יותר בכל העמודים.",
        "בתחתית: הלוגו בעברית, וחקלאות שיש לה בית ממורכז מתחתיו."]},
]
ROUND = "2026-12-06"  # handover round (Hanoch, 6 Dec 2026): the editor starts clean on the site as it is now; before: "2026-11-18"


def reviews(since=None):
    """{id: {"new": text or None, "note": text or None}} from the owners' emails, oldest first (a later email wins).
    since: only emails of this round on (file name dated on or after it), so a new round sees only its own emails."""
    out = {}
    for f in sorted(REVIEWS.glob("*.txt")) if REVIEWS.exists() else []:
        d = re.search(r"(\d{4}-\d{2}-\d{2})", f.name)
        if since and (not d or d.group(1) < since):
            continue
        cur, key = None, None
        for line in f.read_text(encoding="utf-8").splitlines():
            m = re.match(r"\[#(\d+)\]", line)
            if m:
                cur = out.setdefault(int(m.group(1)), {"new": None, "note": None}); key = None; continue
            if cur is None or line.startswith("====") or line.startswith("(נוצר"):
                cur = None if line.startswith("====") or line.startswith("(נוצר") else cur; continue
            if line.startswith("היום: "):
                key = None
            elif line.startswith("חדש: "):
                key = "new"; cur["new"] = line[5:]
            elif line.startswith("הערה: "):
                key = "note"; cur["note"] = line[6:]
            elif key and line.strip():
                cur[key] += " " + line.strip()
    return out


# English texts in the editor (Hanoch, 6 Dec 2026: Merav edits in whichever language she likes). Each English text is its own
# item, numbered EN_BASE + the number of its Hebrew twin, so the Hebrew numbers never move; "he" holds the text as the page shows it.
EN_BASE = 10000


def english_items(items):
    out, seen = [], set()
    for it in items:
        en = it.get("en") or ""
        if norm(en) and en not in seen and en != it["he"]:
            seen.add(en)
            out.append(dict(it, id=EN_BASE + it["id"], he=en, en=it["he"], lang="en", label=it["label"] + " (באנגלית)",
                            v=hashlib.sha1(en.encode()).hexdigest()[:6], ph=sorted(set(re.findall(r"\{[a-z_]+\}", en)))))
            for k in ("m", "sent", "note", "held", "reply", "nw", "was", "closed"):
                out[-1].pop(k, None)
    return out


def flags(items):
    ids = json.loads(IDS.read_text(encoding="utf-8")) if IDS.exists() else {}
    if not ids and (OUT / "data.js").exists():  # first run: take the ids of the page the owners already use
        old = json.loads((OUT / "data.js").read_text(encoding="utf-8")[len("window.TEXTS = "):].rstrip().rstrip(";"))
        for it in old["items"]:
            for p in it["paths"]:
                ids[p] = it["id"]
        BASE.write_text(json.dumps({it["id"]: it["he"] for it in old["items"]}, ensure_ascii=False, indent=0), encoding="utf-8")
    base = {int(k): v for k, v in json.loads(BASE.read_text(encoding="utf-8")).items()} if BASE.exists() else {}
    # A text keeps its number when the site around it changes (a tab removed, a step added), so an owner's saved work and
    # the numbers in her emails stay on the right text. 1: the same wording as in the last build keeps its number.
    # 2: a reworded text takes the free number whose old wording, or the wording an owner asked for, is most like it.
    # 3: else the number of its place in content.py, if free. 4: else a new number, never one used before.
    import difflib
    prev = {}
    if (OUT / "data.js").exists():
        prev = {it["id"]: it["he"] for it in json.loads((OUT / "data.js").read_text(encoding="utf-8")[len("window.TEXTS = "):].rstrip().rstrip(";"))["items"] if it["id"] < EN_BASE}
    hist_f = SRC / "data/text-review-history.json"
    ever = {i for i in set(ids.values()) | set(prev) | ({int(k) for k in json.loads(hist_f.read_text(encoding="utf-8"))} if hist_f.exists() else set()) if i < EN_BASE}
    nxt = max(list(ever) + [0]) + 1
    asked = {i: r["new"] for i, r in reviews().items() if r.get("new")}
    by_text = {}
    for i, h in sorted(prev.items()):
        by_text.setdefault(h, i)
    taken = set()
    for it in items:
        it.pop("id", None)  # the running count from main() is not a number yet
    for it in items:
        i = by_text.get(it["he"])
        if i is not None and i not in taken:
            it["id"] = i; taken.add(i)
    free = [i for i in prev if i not in taken]
    cands = []
    for it in items:
        if "id" in it:
            continue
        here = {ids.get(p) for p in it["paths"]}
        for i in free:
            r = max(difflib.SequenceMatcher(None, it["he"], prev[i]).ratio(), difflib.SequenceMatcher(None, it["he"], asked.get(i, "")).ratio() if i in asked else 0)
            r += .15 if i in here else 0
            if r >= .5:
                cands.append((r, -i, id(it), it, i))
    for r, _, _, it, i in sorted(cands, key=lambda x: (-x[0], x[1])):
        if "id" not in it and i not in taken:
            it["id"] = i; taken.add(i)
    for it in sorted(items, key=lambda x: min([ids.get(p, 10 ** 9) for p in x["paths"]])):
        if "id" in it:
            continue
        c = sorted(ids[p] for p in it["paths"] if p in ids and ids[p] not in taken and ids[p] not in prev)  # a number whose text was removed is never given to another text
        if c:
            it["id"] = c[0]
        else:
            it["id"] = nxt; nxt += 1
        taken.add(it["id"])
    for it in items:
        for p in it["paths"]:
            ids[p] = it["id"]
    IDS.write_text(json.dumps(ids, ensure_ascii=False, indent=0, sort_keys=True), encoding="utf-8")
    rv = reviews(since=ROUND) if ROUND else reviews()  # in a round: only that round's emails (Merav, 12 Nov 2026)
    for it in items:
        i = it["id"]; it["v"] = hashlib.sha1(it["he"].encode()).hexdigest()[:6]
        r = rv.get(i)
        if r and r["new"] and i not in HELD and i not in CLOSED:
            it["m"] = 1              # she wrote this text; it is on the site
        if i in CLOSED:
            it["closed"] = 1         # handled another way; the answer says how
        if r and r["new"]:
            it["sent"] = r["new"]    # what she sent, so the same change is not sent twice
        if r and r["note"]:
            it["note"] = r["note"]   # her note, already sent
        if ROUND:
            if i in CLOSED and i in rv:
                it["reply"] = CLOSED[i]  # this round's request, handled with a small fix: she sees how
            if i in ROUND_REPLY and i in rv:
                it["reply"] = ROUND_REPLY[i]
            continue                 # a clean round: no waiting, answers or "changed since" marks from earlier rounds
        if i in HELD:
            it["held"] = HELD[i]
        if i in REPLY:
            it["reply"] = REPLY[i]
        if i not in base:
            it["nw"] = 1             # a text that did not exist when she started
        elif base[i] != it["he"] and not it.get("m"):
            it["was"] = base[i]      # changed after her answers: she should approve it


def main():
    seen = {}
    for name in [n for n in vars(C) if n.isupper()]:
        for path, s in walk(getattr(C, name), name):
            seen.setdefault(s, []).append(path)
    found = {slug: where(slug) for slug, _ in PAGES}
    items, n = [], 0
    for s, paths in seen.items():
        ns = norm(s)
        if len(ns) < 2:
            continue
        hits = []  # (page order, position in page, label, in header/footer, page, kind)
        bare = norm(re.sub(r"\{[a-z_]+\}", " ", s))
        for exact in (True, False):
            for pi, (slug, _) in enumerate(PAGES):
                runs, hidden = found[slug]
                for ri, (tag, cls, txt, hf) in enumerate(runs):
                    ok = (ns == txt) if exact else ((len(ns) > 12 and ns in txt) or ("{" in s and len(bare) > 8 and bare[:30] in txt))
                    if ok:
                        hits.append((pi, ri, label(tag, cls), hf, slug, "g" if tag == "title" else "v")); break
                else:
                    if exact:
                        for k, v in hidden:
                            if ns == v or (len(ns) > 12 and ns in v):
                                hits.append((pi, 0, {"meta": "תיאור הדף בתוצאות גוגל", "alt": "תיאור תמונה לעיוורים (לא מוצג על המסך)",
                                                     "aria": "תווית לקוראי מסך (לא מוצגת)", "placeholder": "טקסט עזר בתוך שדה"}[k], False, slug,
                                             "g" if k == "meta" else "h")); break
            if hits:
                break
        if not hits and paths[0].split("[")[0] not in COND and not any(re.search(r"\[['\"]" + re.escape(k) + r"['\"]\]", USE) for k in keys(paths[0])):
            continue  # old copy that no page shows any more
        nonhf = [h for h in hits if not h[3]]
        if len({h[4] for h in hits}) >= 5 or (hits and not nonhf):
            group, pos, lab, page, kind = "site", min(h[1] for h in hits), hits[0][2], hits[0][4], hits[0][5]
        elif nonhf:
            pi, pos, lab, _, page, kind = min(nonhf); group = PAGES[pi][0]
        else:
            group, pos, lab, page, kind = "more", 0, "הודעה שמופיעה רק במצב מסוים", "", "v"
        n += 1
        items.append({"id": n, "g": group, "pos": pos, "label": lab, "page": page, "he": s, "en": english_for(paths[0]),
                      "paths": paths, "count": len({h[4] for h in hits}), "kind": kind,
                      "ph": sorted(set(re.findall(r"\{[a-z_]+\}", s)))})
    flags(items)
    items += english_items(items)
    groups = [("upd", "מה התעדכן בעקבות התשובות שלך", False), ("site", "בכל האתר: תפריט, תחתית ופס יצירת קשר", False)] + [(s, nm, s in OPTIONAL) for s, nm in PAGES] + \
             [("more", "הודעות ותוויות שמופיעות רק במצבים מסוימים (טופס, שגיאות)", True)]
    order = {g: i for i, (g, _, _) in enumerate(groups)}
    items.sort(key=lambda it: (order[it["g"]], "vgh".index(it["kind"]), it["pos"], it["id"]))
    used = {it["g"] for it in items} | ({"upd"} if any(it.get("was") or it.get("nw") for it in items) else set())
    general = ""
    for f in sorted(REVIEWS.glob("*.txt")) if REVIEWS.exists() else []:
        m = re.search(r"הערה כללית:\n(.*?)\n\n", f.read_text(encoding="utf-8"), re.S)
        if m:
            general = m.group(1).strip()
    import datetime
    vals = {"{phone}": C.SITE["phone_display"][1], "{y}": str(datetime.date.today().year)}  # what the automatic parts show, so search finds them
    # every earlier wording of every text (id -> version hash -> text), so a change made on an older version is never lost
    hist_f = SRC / "data/text-review-history.json"
    hist = json.loads(hist_f.read_text(encoding="utf-8")) if hist_f.exists() else {}
    for it in items:
        hist.setdefault(str(it["id"]), {}).setdefault(it["v"], {"he": it["he"], "label": it["label"], "g": it["g"]})
    hist_f.write_text(json.dumps(hist, ensure_ascii=False, indent=0, sort_keys=True), encoding="utf-8")
    cur_v = {str(it["id"]): it["v"] for it in items}
    old = {k: {v: x for v, x in vs.items() if v != cur_v.get(k)} for k, vs in hist.items()}
    old = {k: vs for k, vs in old.items() if vs}
    got = {} if ROUND else {str(i): [r.get("new"), r.get("note")] for i, r in reviews().items()}  # what reached Hanoch from the owners' emails, also for texts no longer on the site
    if ROUND:
        general = ""
    data = {"round": ROUND, "todo": TODO, "news": NEWS, "site": SITE, "sentGeneral": general, "vals": vals, "hist": old, "got": got, "groups": [{"id": g, "name": nm, "optional": opt, "url": (f"{SITE}/he/{g}.html" if g not in ("site", "more", "globe", "index") else
                                      f"{SITE}/globe/" if g == "globe" else f"{SITE}/he/")} for g, nm, opt in groups if g in used],
            "items": items}
    OUT.mkdir(exist_ok=True)
    js = "window.TEXTS = " + json.dumps(data, ensure_ascii=False) + ";\n"
    (OUT / "data.js").write_text(js, encoding="utf-8")
    app = (SRC / "text-review/app.js").read_text(encoding="utf-8")
    (OUT / "app.js").write_text(app, encoding="utf-8")
    v = hashlib.sha1((js + app).encode()).hexdigest()[:8]
    logo = re.search(r'<svg class="logo logo--compact".*?</svg>', (PUB / "index.html").read_text(encoding="utf-8"), re.S).group(0)  # the English footer still carries the compact logo
    logo = logo.replace('class="logo logo--compact"', 'class="logo"').replace('role="img"', 'role="img" focusable="false"')
    page = (SRC / "text-review/index.html").read_text(encoding="utf-8").replace("{LOGO}", logo).replace("{V}", v)
    (OUT / "index.html").write_text(page, encoding="utf-8")
    # the live editor (/site-editor/): the same texts, edited on the pages themselves
    ed_out = PUB / "site-editor"; ed_out.mkdir(exist_ok=True)
    ed = (SRC / "site-editor/editor.js").read_text(encoding="utf-8")
    (ed_out / "editor.js").write_text(ed, encoding="utf-8")
    ve = hashlib.sha1((js + ed).encode()).hexdigest()[:8]
    (ed_out / "index.html").write_text((SRC / "site-editor/index.html").read_text(encoding="utf-8").replace("{LOGO}", logo).replace("{V}", ve), encoding="utf-8")
    by = {}
    for it in items:
        by[it["g"]] = by.get(it["g"], 0) + 1
    print(len(items), "texts;", by)


if __name__ == "__main__":
    main()
