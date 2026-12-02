"use client";
import { useState, useTransition } from "react";
import { Check, Copy, KeyRound, MessageSquareText, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { createIngestToken, revokeIngestToken } from "@/app/actions/ingest";
import { parseCardSms } from "@/lib/finance/sms";
import { formatMoney } from "@/lib/finance/money";
import { Field, NativeSelect, handleResult } from "./form-bits";

export interface TokenRow { id: string; label: string | null; accountName: string; createdAt: string; lastUsedAt: string | null }

function CopyBox({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex gap-2">
        <code dir="ltr" className="min-w-0 flex-1 truncate rounded-md border bg-muted px-3 py-2 text-xs">{value}</code>
        <Button type="button" size="sm" variant="secondary" onClick={async () => {
          try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); } catch { toast.error("ההעתקה נכשלה. סמנו את הטקסט והעתיקו ידנית."); }
        }}>{done ? <Check className="size-4" /> : <Copy className="size-4" />}העתקה</Button>
      </div>
    </div>
  );
}

export function SmsPanel({ endpoint, accounts, tokens, today }: { endpoint: string; accounts: { id: string; name: string }[]; tokens: TokenRow[]; today: string }) {
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [token, setToken] = useState<string | null>(null);
  const [sample, setSample] = useState("");
  const [pending, start] = useTransition();
  const fmt = new Intl.DateTimeFormat("he-IL", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Jerusalem" });
  const preview = sample.trim() ? parseCardSms(sample, today) : null;

  if (!accounts.length) {
    return <p className="text-sm text-muted-foreground">צריך קודם חשבון בשקלים לכרטיס האשראי. צרו חשבון מסוג ״כרטיס אשראי״ במסך החשבונות, ואז חזרו לכאן.</p>;
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        כל תשלום בארנק של האייפון (Apple Pay) נרשם אוטומטית כהוצאה, עם הסכום ושם בית העסק. הקטגוריה נלמדת מהפעם הקודמת שבה סיווגתם את אותו בית עסק.
        אפשר גם לחבר SMS מחברת האשראי. עסקה ששלחו פעמיים נרשמת פעם אחת.
      </p>

      <section className="space-y-3 rounded-xl border p-4">
        <h3 className="flex items-center gap-2 text-sm font-medium"><KeyRound className="size-4 text-gain" />שלב 1: יצירת קוד אישי</h3>
        {!token ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field label="לאיזה חשבון לרשום את העסקאות" className="flex-1" htmlFor="sms-acc">
              <NativeSelect id="sms-acc" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </NativeSelect>
            </Field>
            <Button disabled={pending || !accountId} onClick={() => start(async () => {
              const res = await createIngestToken({ accountId, label: "אייפון" });
              if (handleResult(res) && res.ok && res.data) setToken(res.data.token);
            })}>יצירת קוד</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm">הקוד מוצג פעם אחת בלבד. העתיקו אותו עכשיו לקיצור הדרך. מי שמחזיק בקוד יכול לרשום הוצאות בחשבון שלכם, אז אל תשתפו אותו.</p>
            <CopyBox label="כתובת" value={endpoint} />
            <CopyBox label="קוד אישי" value={token} />
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-xl border p-4">
        <h3 className="flex items-center gap-2 text-sm font-medium"><MessageSquareText className="size-4 text-gain" />שלב 2: אוטומציה באייפון לתשלומים בארנק (Apple Pay)</h3>
        <ol className="list-decimal space-y-2 ps-5 text-sm leading-relaxed">
          <li>באפליקציה <b>קיצורים</b>: לשונית <b>אוטומציה</b>, ואז <b>+</b>.</li>
          <li>בוחרים <b>עסקה</b> (עם סמל הארנק). מסמנים את הכרטיסים שלכם, ובוחרים <b>הפעל מיד</b>.</li>
          <li>מוסיפים פעולה <b>קבל תוכן של כתובת URL</b> ומדביקים את ה<b>כתובת</b> משלב 1.</li>
          <li>לוחצים על החץ שליד הפעולה: <b>שיטה</b> = POST, <b>גוף הבקשה</b> = JSON. מוסיפים שלושה שדות <b>טקסט</b>:
            <ul className="mt-1 list-disc ps-5">
              <li>מפתח <code dir="ltr">token</code>: מדביקים את הקוד האישי משלב 1.</li>
              <li>מפתח <code dir="ltr">amount</code>: לוחצים בתיבה ובוחרים את המשתנה <b>קלט קיצור דרך</b>, לוחצים עליו שוב ובוחרים <b>סכום</b>.</li>
              <li>מפתח <code dir="ltr">merchant</code>: שוב <b>קלט קיצור דרך</b>, ובוחרים <b>סוחר</b> (או <b>בית עסק</b>).</li>
            </ul>
          </li>
          <li>מוסיפים פעולה <b>הצג התראה</b> עם <b>תוכן של כתובת URL</b>, ושומרים.</li>
        </ol>
        <p className="text-xs text-muted-foreground">האוטומציה רצה על תשלומים בהצמדת הטלפון או השעון (Apple Pay). רכישות אונליין והעברת כרטיס פיזי לא מפעילות אותה; אותן מוסיפים ידנית.</p>
        <details className="text-sm">
          <summary className="cursor-pointer text-xs text-muted-foreground">מקבלים SMS מחברת האשראי? אפשר גם כך</summary>
          <ol className="mt-2 list-decimal space-y-1 ps-5 text-xs leading-relaxed text-muted-foreground">
            <li>אוטומציה חדשה מסוג <b>הודעה</b>; בשולח בוחרים את חברת האשראי, ובמסנן <b>ההודעה מכילה</b> כותבים <b>בסך</b>; <b>הפעל מיד</b>.</li>
            <li>אותה פעולת <b>קבל תוכן של כתובת URL</b>, עם השדות <code dir="ltr">token</code> ו-<code dir="ltr">text</code> (הערך של text: <b>קלט קיצור דרך</b>, תוכן ההודעה).</li>
          </ol>
        </details>
      </section>

      <section className="space-y-3 rounded-xl border p-4">
        <h3 className="text-sm font-medium">בדיקה: איך המערכת קוראת הודעה</h3>
        <Field label="הדביקו כאן SMS אמיתי מחברת האשראי (שום דבר לא נשמר)" htmlFor="sms-sample">
          <Textarea id="sms-sample" rows={3} value={sample} onChange={(e) => setSample(e.target.value)} placeholder='למשל: בוצעה עסקה בסך 89.90 ש"ח ב-WOLT בכרטיס המסתיים 1234' />
        </Field>
        {preview && (preview.ok ? (
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-muted-foreground">סוג</dt><dd>{preview.kind === "refund" ? "זיכוי" : "הוצאה"}</dd></div>
            <div><dt className="text-xs text-muted-foreground">סכום</dt><dd className="num">{formatMoney(preview.amountMinor, preview.currency)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">בית עסק</dt><dd>{preview.merchant ?? "לא זוהה"}</dd></div>
            <div><dt className="text-xs text-muted-foreground">תאריך</dt><dd className="num">{preview.date.split("-").reverse().join("/")}</dd></div>
          </dl>
        ) : <p className="text-sm text-warn">לא תירשם: {preview.reason}</p>)}
        <p className="text-xs text-muted-foreground">אם משהו לא מזוהה נכון, שלחו לנו את נוסח ההודעה (בלי מספר הכרטיס) ונתאים את הזיהוי.</p>
      </section>

      {tokens.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-medium">קודים פעילים</h3>
          <ul className="divide-y divide-border/70 text-sm">
            {tokens.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2">
                <span className="flex-1">{t.label ?? "קוד"} · {t.accountName}</span>
                <span className="text-xs text-muted-foreground">{t.lastUsedAt ? `שימוש אחרון ${fmt.format(new Date(t.lastUsedAt))}` : `נוצר ${fmt.format(new Date(t.createdAt))}`}</span>
                <Button variant="ghost" size="icon" className="size-8 hover:text-loss" aria-label="ביטול הקוד" disabled={pending}
                  onClick={() => { if (confirm("לבטל את הקוד? האוטומציה שמשתמשת בו תפסיק לרשום.")) start(async () => { handleResult(await revokeIngestToken(t.id)); }); }}><Trash2 className="size-4" /></Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
