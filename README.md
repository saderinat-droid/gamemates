# GameMates

אתר שבו מוצאים עם מי לשחק, מדברים בצ'אט ובשיחה קולית, ומחליפים שמות משתמש.

## הפעלה במחשב

צריך Node.js גרסה 18 ומעלה.

```bash
npm install
```

```bash
node server.js
```

ואז פותחים בדפדפן: http://localhost:3000

## הגדרות (משתני סביבה)

| שם | מה זה | חובה? |
|---|---|---|
| `PORT` | הפורט שהאתר רץ עליו (ברירת מחדל 3000) | לא |
| `GOOGLE_CLIENT_ID` | מזהה הלקוח של Google, בשביל הכפתור "המשך עם Google" | לא. בלעדיו הכפתור פשוט לא מוצג |
| `DATABASE_URL` | כתובת מסד נתונים Postgres (למשל מ-Neon, בחינם). אם מוגדר, הנתונים נשמרים שם | באינטרנט כן. במחשב לא |
| `DATA_FILE` | אם אין `DATABASE_URL`: איפה לשמור את קובץ הנתונים (ברירת מחדל `data.json`) | לא |

## איך מקבלים מזהה לקוח של Google

1. נכנסים ל-https://console.cloud.google.com ויוצרים פרויקט חדש.
2. בתפריט: **APIs & Services** ← **OAuth consent screen**. ממלאים שם לאפליקציה (GameMates) ואימייל, ובוחרים **External**.
3. בתפריט: **APIs & Services** ← **Credentials** ← **Create credentials** ← **OAuth client ID**.
4. סוג: **Web application**.
5. תחת **Authorized JavaScript origins** מוסיפים את הכתובת של האתר, למשל `https://gamemates.onrender.com`.
   כדי לבדוק במחשב מוסיפים גם `http://localhost:3000` וגם `http://localhost`.
6. לוחצים **Create** ומעתיקים את ה-**Client ID** (נגמר ב-`apps.googleusercontent.com`).
7. מגדירים אותו כמשתנה הסביבה `GOOGLE_CLIENT_ID` ומפעילים את השרת מחדש.

```bash
GOOGLE_CLIENT_ID=המזהה-שלך.apps.googleusercontent.com node server.js
```

## העלאה לאינטרנט בחינם (Render + Neon)

בתוכנית החינמית של Render אין דיסק קבוע, ולכן הנתונים נשמרים במסד נתונים חינמי ב-Neon.

**Neon (מסד הנתונים):**
1. נכנסים ל-https://neon.tech ונרשמים (אפשר עם GitHub). לא צריך כרטיס אשראי.
2. יוצרים פרויקט חדש.
3. מעתיקים את ה-**Connection string** (מתחיל ב-`postgresql://`).

**Render (האתר):**
1. ב-https://render.com: **New** ← **Blueprint** ← בוחרים את הריפו ← **Connect**.
2. Render ישאל על `DATABASE_URL`: מדביקים את הכתובת מ-Neon.
3. `GOOGLE_CLIENT_ID` אפשר להשאיר ריק.
4. **Apply**. אחרי כמה דקות האתר באוויר בכתובת כמו `https://gamemates.onrender.com`.

בתוכנית החינמית האתר "נרדם" אחרי 15 דקות בלי מבקרים, והכניסה הראשונה אחרי זה לוקחת בערך דקה. הנתונים לא נמחקים.

## מגבלות ידועות

- שיחה קולית היא בין שני אנשים בלבד. ברשתות מוגבלות (בית ספר, עבודה) היא עלולה לא להתחבר בלי שרת TURN.
- אין "שכחתי סיסמה" בהרשמה עם שם משתמש וסיסמה. כניסה עם Google לא צריכה את זה.
- הנתונים נשמרים בקובץ אחד. עם הרבה משתמשים כדאי לעבור למסד נתונים.
