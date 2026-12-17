/**
 * בונה את הסקר "פחד מכישלון וכוונות יזמיות" ב-Google Forms.
 * הוראות: script.google.com ← פרויקט חדש ← להדביק את כל הקוד ← לשמור ← להריץ את createSurvey.
 * בסוף ההרצה הקישורים לטופס מופיעים ביומן הביצוע (Execution log).
 */
function createSurvey() {
  var form = FormApp.create('סקר: עמדות סטודנטים כלפי יזמות');

  form.setDescription(
    'שלום רב,\n\n' +
    'אנו סטודנטים בבית הספר ליזמות באוניברסיטת רייכמן, ועורכים סקר במסגרת הקורס "שיטות מחקר וסטטיסטיקה". ' +
    'הסקר עוסק בעמדות של סטודנטים כלפי יזמות. מילוי הסקר אורך כ-5 דקות.\n\n' +
    'הסקר אנונימי לחלוטין: איננו אוספים שם, מספר תעודת זהות, כתובת דוא"ל או כל פרט מזהה אחר. ' +
    'התשובות ישמשו לצורכי הקורס בלבד ויוצגו רק כנתונים מסוכמים. ' +
    'ההשתתפות היא מרצון, ואפשר להפסיק בכל שלב. אין תשובות נכונות או שגויות.'
  );
  form.setProgressBar(true);
  form.setShowLinkToRespondAgain(false);
  form.setConfirmationMessage('תודה רבה על ההשתתפות! התשובות שלך נשמרו.');
  // אנונימיות: לא אוספים מיילים ולא מחייבים התחברות לחשבון Google
  try { form.setCollectEmail(false); } catch (e) {}
  try { form.setLimitOneResponsePerUser(false); } catch (e) {}
  try { form.setRequireLogin(false); } catch (e) {}

  // ---------- 0. הסכמה ----------
  var consent = form.addMultipleChoiceItem()
    .setTitle('0. אני מאשר/ת שקראתי את ההסבר ומסכים/ה להשתתף בסקר.')
    .setRequired(true);

  // ---------- חלק א: פרטי רקע ----------
  var secA = form.addPageBreakItem().setTitle('חלק א: פרטי רקע');

  consent.setChoices([
    consent.createChoice('כן, אני מסכים/ה להשתתף', secA),
    consent.createChoice('לא, אינני מסכים/ה', FormApp.PageNavigationType.SUBMIT)
  ]);

  form.addMultipleChoiceItem()
    .setTitle('1. מגדר')
    .setChoiceValues(['גבר', 'אישה', 'אחר', 'מעדיף/ה לא לציין'])
    .setRequired(true);

  form.addTextItem()
    .setTitle('2. מה גילך בשנים?')
    .setHelpText('יש להקליד מספר בלבד')
    .setValidation(FormApp.createTextValidation()
      .requireNumberBetween(17, 80)
      .setHelpText('יש להקליד מספר בין 17 ל-80')
      .build())
    .setRequired(true);

  form.addMultipleChoiceItem()
    .setTitle('3. באיזו שנת לימודים לתואר ראשון את/ה?')
    .setChoiceValues(['שנה א', 'שנה ב', 'שנה ג', 'שנה ד ומעלה'])
    .setRequired(true);

  form.addMultipleChoiceItem()
    .setTitle('4. מה תחום הלימודים העיקרי שלך?')
    .setChoiceValues(['יזמות', 'מנהל עסקים', 'כלכלה', 'מדעי המחשב', 'משפטים', 'פסיכולוגיה', 'ממשל ותקשורת'])
    .showOtherOption(true)
    .setRequired(true);

  form.addMultipleChoiceItem()
    .setTitle('5. האם להורה שלך או לבן משפחה קרוב יש או היה עסק עצמאי?')
    .setChoiceValues(['כן', 'לא'])
    .setRequired(true);

  // ---------- חלק ב: פחד מכישלון (PFAI-S) ----------
  form.addPageBreakItem().setTitle('חלק ב: מחשבות על כישלון');

  form.addGridItem()
    .setTitle('לפניך משפטים שמתארים מחשבות שעולות לאנשים כשהם נכשלים. סמנ/י עד כמה את/ה מאמין/ה בכל משפט.')
    .setRows([
      '6. כשאני נכשל/ת, אני דואג/ת ממה שאחרים חושבים עליי.',
      '7. כשאני נכשל/ת, אני חושש/ת שאולי אין לי מספיק כישרון.',
      '8. כשאני נכשל/ת, זה משבש את "התוכנית" שלי לעתיד.',
      '9. כשאני לא מצליח/ה, אנשים מתעניינים בי פחות.',
      '10. כשאני נכשל/ת, אנשים שחשובים לי מתאכזבים.'
    ])
    .setColumns([
      '1 – לא מאמין/ה בכלל',
      '2 – מאמין/ה מעט מהזמן',
      '3 – מאמין/ה כמחצית מהזמן',
      '4 – מאמין/ה רוב הזמן',
      '5 – מאמין/ה כל הזמן'
    ])
    .setRequired(true);

  form.addMultipleChoiceItem()
    .setTitle('11. האם הפחד שהעסק ייכשל היה מונע ממך להקים עסק?')
    .setChoiceValues(['כן', 'לא'])
    .setRequired(true);

  // ---------- חלק ג: כוונות יזמיות (EIQ) ----------
  form.addPageBreakItem().setTitle('חלק ג: יזמות ועתיד מקצועי');

  form.addGridItem()
    .setTitle('סמנ/י עד כמה את/ה מסכים/ה עם כל אחד מהמשפטים הבאים.')
    .setRows([
      '12. אני מוכן/ה לעשות הכול כדי להיות יזם/ית.',
      '13. המטרה המקצועית שלי היא להיות יזם/ית.',
      '14. אעשה כל מאמץ כדי להקים ולנהל עסק משלי.',
      '15. אני נחוש/ה להקים עסק בעתיד.',
      '16. חשבתי ברצינות רבה על הקמת עסק.',
      '17. יש לי כוונה ממשית להקים עסק יום אחד.'
    ])
    .setColumns([
      '1 – מתנגד/ת לחלוטין', '2', '3', '4 – ניטרלי/ת', '5', '6', '7 – מסכים/ה לחלוטין'
    ])
    .setRequired(true);

  // ---------- חלק ד: שאלה פתוחה ----------
  form.addPageBreakItem().setTitle('חלק ד: לסיום');

  form.addParagraphTextItem()
    .setTitle('18. מה הדבר שהכי מרתיע אותך מלהקים עסק משלך?')
    .setRequired(false);

  try { form.setPublished(true); } catch (e) {}
  form.setAcceptingResponses(true);

  Logger.log('קישור למילוי הסקר (להגשה): ' + form.getPublishedUrl());
  Logger.log('קישור לעריכת הטופס: ' + form.getEditUrl());
}
