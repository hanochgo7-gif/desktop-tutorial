/* פרק: אתר של מנעולן. העסק בדיוני ("המפתח של השכונה"), והמספר 050-000-0000 לא אמיתי */
window.EP = {
  slug: 'locksmith',
  biz: 'אתר של מנעולן',
  fict: 'עסק בדיוני',
  call: 'חיוג למנעולן',

  // העמוד כמו שהוא היום. האזור והכותרת החדשה כבר בפנים, מוסתרים, והתיקונים חושפים אותם
  site:
    '<div class="site">' +
    '<div class="hd"><span class="brand"><i></i>המפתח של השכונה</span><span class="burger"></span></div>' +
    '<div class="hero"><div class="door"><b></b><u></u><i></i></div></div>' +
    '<div class="body">' +
    '<div class="heads"><h1 class="old">שירותי מנעולנות מקצועיים ואמינים<span class="strike"></span></h1><h1 class="new">ננעלתם בחוץ? מגיעים אליכם.</h1></div>' +
    '<div class="area"><span>מגיעים גם בלילה, לכל השכונות בעיר</span></div>' +
    '<p>מנעולן עם ניסיון וציוד מתקדם, לכל סוגי הדלתות והמנעולים. עבודה נקייה ושירות אדיב.</p>' +
    '<span class="more">קראו עוד</span>' +
    '</div>' +
    '<h2>השירותים שלנו</h2>' +
    '<div class="cards"><div class="card"><i></i>פתיחת דלתות</div><div class="card"><i></i>החלפת צילינדר</div><div class="card"><i></i>שכפול מפתחות</div></div>' +
    '<h2>אודות</h2>' +
    '<div class="about"><p>אנחנו מאמינים בשירות אישי ובעבודה יסודית. כל לקוח מקבל יחס מלא.</p></div>' +
    '<h2>גלריה</h2>' +
    '<div class="gal"><i></i><i></i><i></i><i></i></div>' +
    '<div class="ft"><b>צרו קשר</b>לתיאום עבודה התקשרו:<br><span class="tel">050-000-0000</span></div>' +
    '</div>',

  hook: 'ננעלתם בחוץ בלילה.<br><em>למה לא מתקשרים?</em>',

  // שלוש בעיות. fix: bar (פס חיוג קבוע), area (שורה שנפתחת), head (כותרת מתחלפת)
  steps: [
    { title: 'המספר רק למטה', scroll: 'bottom', target: '.ft', tag: 'מי שעומד מול דלת לא גולל',
      fix: 'bar', fixTarget: '.callbar', fixTag: 'חיוג בלחיצה, תמיד מול העיניים' },
    { title: 'לא כתוב אם מגיעים עכשיו', scroll: 'top', target: '.heads', tag: 'בלילה? לשכונה שלי?',
      fix: 'area', fixTarget: '.area span', fixTag: 'שורה אחת שעונה על זה' },
    { title: 'הכותרת מדברת על המנעולן', scroll: 'top', target: '.old', tag: '"אמינים" כתוב בכל אתר',
      fix: 'head', fixTarget: 'h1.new', fixTag: 'מה שהלקוח מרגיש עכשיו' }
  ],

  compare: { title: 'אותו אתר.<br><em>שלושה תיקונים.</em>', before: 'לפני', after: 'אחרי' },
  end: { title: 'רוצים רנטגן<br><em>לאתר שלכם?</em>', sub: 'שלחו לי את הכתובת בהודעה. אעבור עליו בטלפון, כמו לקוח, ואגיד לכם מה הייתי משנה.' },

  // שמונה שקפים. phone: מצב הטלפון בשקף. mark: סימון על הטלפון
  slides: [
    { kind: 'cover', title: 'ננעלתם בחוץ בלילה.<br><em>למה לא מתקשרים?</em>', sub: 'רנטגן לאתר של מנעולן, ו-<b>3 דברים</b> שעוצרים שיחה.', phone: { scan: 46 } },
    { kind: 'text', title: 'מי נכנס<br><em>לאתר הזה?</em>', sub: 'מישהו שעומד מול דלת נעולה, עם טלפון ביד ואולי סוללה חלשה. הוא לא קורא. הוא שואל רק דבר אחד: <b>מישהו יכול להגיע עכשיו?</b>' },
    { kind: 'phone', n: 1, title: 'המספר נמצא<br>בתחתית העמוד', sub: 'כדי להתקשר צריך לגלול עד הסוף. מי שעומד בחוץ בקור <b>פשוט מחפש מנעולן אחר.</b>', phone: { scroll: 'bottom' }, mark: { sel: '.ft' } },
    { kind: 'phone', n: 1, fix: true, title: 'התיקון:<br><em>פס חיוג קבוע</em>', sub: 'פס בתחתית המסך, בכל מקום בעמוד. לחיצה אחת, <b>והטלפון כבר מחייג.</b>', phone: { scroll: 520, bar: true }, mark: { sel: '.callbar', fix: true } },
    { kind: 'phone', n: 2, title: 'לא כתוב<br>אם מגיעים עכשיו', sub: 'בלילה, הלקוח לא בטוח שמישהו יענה, ולא יודע אם מגיעים לשכונה שלו. שורה אחת <b>מורידה את החשש.</b>', phone: { bar: true, area: true }, mark: { sel: '.area span', fix: true } },
    { kind: 'phone', n: 3, title: 'הכותרת מדברת<br>על המנעולן', sub: '"מקצועיים ואמינים" זה מה שכולם כותבים. הלקוח צריך לקרוא את מה שהוא מרגיש: <b>אני בחוץ, ואני צריך מישהו.</b>', phone: { bar: true, area: true, head: true }, mark: { sel: 'h1.new', fix: true } },
    { kind: 'compare', title: 'אותו אתר.<br><em>שלושה תיקונים.</em>', sub: 'לפעמים לא צריך אתר חדש. צריך לענות על השאלה של הלקוח <b>לפני שהוא שואל אותה.</b>' },
    { kind: 'end', title: 'רוצים רנטגן<br><em>לאתר שלכם?</em>', sub: 'שלחו לי את כתובת האתר בהודעה. אעבור עליו בטלפון, כמו לקוח, ואגיד לכם <b>מה הייתי משנה.</b>' }
  ]
};
