import { redirect } from "next/navigation";
import { isConfigured } from "@/lib/env";

export const metadata = { title: "הגדרה ראשונית" };
export const dynamic = "force-dynamic";

export default function SetupPage() {
  if (isConfigured()) redirect("/");
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 px-6 py-16">
      <p className="text-sm tracking-[0.32em] font-semibold" dir="ltr">VAULT</p>
      <h1 className="font-display text-3xl font-medium">חיבור למסד הנתונים חסר</h1>
      <p className="text-muted-foreground">
        המערכת עוד לא מחוברת ל-Supabase, ולכן אי אפשר להתחבר או לשמור נתונים. אין כאן נתוני דמה: כל מספר במערכת מגיע מהנתונים שלכם.
      </p>
      <ol className="surface list-decimal space-y-3 p-6 ps-10 text-sm leading-relaxed">
        <li>יוצרים פרויקט ב-Supabase ומריצים את קבצי ה-SQL שבתיקייה <code dir="ltr">supabase/migrations</code> לפי הסדר.</li>
        <li>מעתיקים את <code dir="ltr">.env.example</code> ל-<code dir="ltr">.env.local</code> וממלאים את כתובת הפרויקט ואת המפתח הציבורי (Publishable).</li>
        <li>ב-Supabase, תחת Authentication → URL Configuration, מוסיפים את כתובת האתר ואת <code dir="ltr">/auth/callback</code> לכתובות המותרות.</li>
        <li>מפעילים מחדש את השרת. ההוראות המלאות בקובץ <code dir="ltr">README.md</code>.</li>
      </ol>
    </main>
  );
}
