# GameMates

אתר שבו מוצאים עם מי לשחק, מדברים בצ'אט ובשיחה קולית, ומחליפים שמות משתמש.

## הפעלה במחשב

צריך Node.js גרסה 18 ומעלה. אין צורך להתקין שום דבר נוסף.

```bash
node server.js
```

ואז פותחים בדפדפן: http://localhost:3000

## הגדרות (משתני סביבה)

| שם | מה זה | חובה? |
|---|---|---|
| `PORT` | הפורט שהאתר רץ עליו (ברירת מחדל 3000) | לא |
| `GOOGLE_CLIENT_ID` | מזהה הלקוח של Google, בשביל הכפתור "המשך עם Google" | לא. בלעדיו הכפתור פשוט לא מוצג |
| `DATA_FILE` | איפה לשמור את קובץ הנתונים (ברירת מחדל `data.json` בתיקייה) | לא |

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

## העלאה לאינטרנט (Render)

בריפו יש קובץ `render.yaml` שמגדיר הכול אוטומטית.

1. מעלים את התיקייה הזו ל-GitHub.
2. נכנסים ל-https://render.com ומתחברים עם GitHub.
3. **New** ← **Blueprint** ← בוחרים את הריפו ← **Apply**.
4. Render ישאל על `GOOGLE_CLIENT_ID`. אפשר להשאיר ריק ולהוסיף אחר כך.
5. אחרי כמה דקות האתר באוויר בכתובת כמו `https://gamemates.onrender.com`.

הקובץ מגדיר דיסק קבוע (`/data`) כדי שהמשתמשים וההודעות לא יימחקו כשהשרת מופעל מחדש. דיסק קבוע דורש תוכנית בתשלום (Starter, בערך 7 דולר לחודש).
Render נותן כתובת https אוטומטית, וזה מה שצריך כדי שהמיקרופון (שיחה קולית) יעבוד.

## מגבלות ידועות

- שיחה קולית היא בין שני אנשים בלבד. ברשתות מוגבלות (בית ספר, עבודה) היא עלולה לא להתחבר בלי שרת TURN.
- אין "שכחתי סיסמה" בהרשמה עם שם משתמש וסיסמה. כניסה עם Google לא צריכה את זה.
- הנתונים נשמרים בקובץ אחד. עם הרבה משתמשים כדאי לעבור למסד נתונים.
