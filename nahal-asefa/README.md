# שאלון הגעה לאסיפה הכללית, 27.12.2026

- השאלון: https://hanochgo7-gif.github.io/desktop-tutorial/nahal-asefa/
- התשובות: https://hanochgo7-gif.github.io/desktop-tutorial/nahal-asefa/results/ . נכנסים עם קוד גישה, שנמסר רק לחזקי ולחנוך ולא נשמר במאגר.

התשובות נשמרות בטבלה `asefa_rsvp` בפרויקט Supabase `hg-forms`.
- מבקר יכול רק לשלוח, דרך הפונקציה `asefa_submit`.
- קריאה אפשרית רק דרך `asefa_results(קוד)`, שבודקת את הקוד מול גיבוב (hash) שלו.
- הרשמה חוזרת מאותו טלפון מעדכנת את התשובה הקודמת ולא יוצרת כפילות.
