export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="relative grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden border-l bg-sidebar lg:flex lg:flex-col lg:justify-between lg:p-14" aria-hidden>
        <div className="pointer-events-none absolute -bottom-40 -left-40 size-[34rem] rounded-full bg-gain/10 blur-3xl" />
        <p className="text-sm font-semibold tracking-[0.36em]" dir="ltr">VAULT</p>
        <div className="relative max-w-md space-y-5">
          <p className="font-display text-[2.6rem] leading-[1.15] font-medium">התמונה המלאה של ההון שלכם, במקום אחד.</p>
          <p className="text-muted-foreground">הכנסות והוצאות, תקציב, נכסים, התחייבויות ויעדים. חישובים מדויקים עד האגורה, בלי ניחושים ובלי נתונים מומצאים.</p>
        </div>
        <p className="relative text-xs text-muted-foreground">הנתונים מוצפנים בתעבורה ונגישים רק לכם (Row Level Security).</p>
      </section>
      <section className="flex items-center justify-center px-6 py-14">
        <div className="w-full max-w-sm">{children}</div>
      </section>
    </main>
  );
}
