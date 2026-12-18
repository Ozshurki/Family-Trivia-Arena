# מדריך פריסה בענן בעלות 0 ₪ (Render + Cloudflare Pages + Supabase)

מדריך זה מסביר כיצד להעלות את **Family Trivia Arena** לאוויר בצורה מקצועית, מאובטחת (HTTPS מלא) וללא עלות חודשית, ברגע שתסיים לעבוד על הקוד ותדחוף ל-GitHub.

---

## 1. הכנת מסד הנתונים (Supabase Free Tier)
1. היכנס לפרויקט ה-Supabase שלך (`xfasthzktnwavprepuzh`).
2. ודא שכל קובצי המיגרציה בתיקייה `supabase/migrations/` וקובץ השאלות `supabase/seed/0001_seed_questions.sql` הורצו ב-SQL Editor.
3. תחת **Authentication -> Providers**, ודא ש-**Anonymous Sign-Ins** מופעל.
4. שמור בצד את ה-`service_role` key מתוך **Project Settings -> API** (לשימוש בצד השרת בלבד!).

---

## 2. העלאת השרת (.NET 9) ל-Render (חינם, ללא כרטיס אשראי)
1. הירשם/התחבר ל-[Render](https://render.com) וחבר את חשבון ה-GitHub שלך.
2. לחץ **New -> Web Service** ובחר את הריפו `Family-Trivia-Arena`.
3. הגדר את השדות הבאים:
   - **Root Directory:** `backend`
   - **Runtime:** `Docker` (Render יזהה אוטומטית את `backend/Dockerfile`)
   - **Instance Type:** `Free`
   - **Health Check Path:** `/health`
4. תחת **Environment Variables**, הוסף:
   - `Supabase__Url` = `https://xfasthzktnwavprepuzh.supabase.co`
   - `Supabase__ServiceRoleKey` = `<המפתח הסודי מ-Supabase>`
   - `Cors__AllowedOrigins__0` = `<כתובת הקליינט מ-Cloudflare Pages שתקבל בשלב 3>` (אפשר להוסיף/לעדכן מיד אחרי שלב 3).
5. לחץ **Deploy Web Service**. בסיום תקבל כתובת HTTPS בסגנון:
   `https://family-trivia-api.onrender.com`
   - אפשר לבדוק שהשרת חי ע"י גלישה ל-`https://family-trivia-api.onrender.com/health` (אמור להחזיר `{"status":"healthy"}`).

> **טיפ חשוב:** בתוכנית החינמית של Render, השרת "נרדם" אחרי 15 דקות ללא תנועה ולוקח לו כ-30–50 שניות להתעורר בבקשה הראשונה. מומלץ לפתוח את הדף כחצי דקה לפני שמתחילים לשחק עם המשפחה; במהלך המשחק השרת נשאר ער.

---

## 3. העלאת הקליינט (Angular 21 PWA) ל-Cloudflare Pages (חינם)
1. עדכן בקובץ `frontend/src/environments/environment.ts` את `apiBaseUrl` לכתובת השרת שקיבלת מ-Render בתוספת `/api`:
   ```ts
   apiBaseUrl: 'https://family-trivia-api.onrender.com/api'
   ```
   ודחוף (Push) ל-GitHub.
2. הירשם/התחבר ל-[Cloudflare Dashboard](https://dash.cloudflare.com) -> **Workers & Pages -> Create -> Pages -> Connect to Git**.
3. בחר את הריפו `Family-Trivia-Arena` והגדר:
   - **Root directory:** `frontend`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist/family-trivia-arena/browser`
4. לחץ **Save and Deploy**.
5. תקבל כתובת HTTPS קבועה (למשל `https://family-trivia-arena.pages.dev`).
6. חזור ל-Render ועדכן את משתנה הסביבה `Cors__AllowedOrigins__0` לכתובת הזו (ללא `/` בסוף).

---

## 4. התקנה על הטלפונים של המשפחה (PWA)
שלח את הקישור בקבוצת הוואטסאפ המשפחתית:
- **באייפון (Safari):** לחיצה על כפתור השיתוף -> **הוסף למסך הבית (Add to Home Screen)**.
- **באנדרואיד (Chrome):** לחיצה על תפריט 3 הנקודות -> **התקן אפליקציה (Install app)**.
