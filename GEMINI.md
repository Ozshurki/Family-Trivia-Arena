# Family Trivia Arena — Agent Instructions

## 1. מקור האמת והקשר (Source of Truth)
- בתחילת כל משימה, קרא את `project-context.html` כדי להכיר את סכמת מסד הנתונים, הארכיטקטורה וחוקי המשחק.
- נהל ועדכן את סטטוס ההתקדמות בקובץ `TASKS.md` (סמן `[x]` מיד עם השלמת כל תת-משימה).
- בכל שינוי מבני בסכמה, ב-API או במכניקת משחק, עדכן את הסעיף הרלוונטי ב-`project-context.html`.

## 2. סטאק טכנולוגי נעול
- Backend .NET 9 (ASP.NET Core Web API), C#, ארכיטקטורת OOP & SOLID נקייה.
- Database & Realtime Supabase (PostgreSQL, Auth, Realtime BroadcastPostgres Changes).
- Frontend Angular 21 (Zoneless Change Detection, Signals, Standalone Components), Tailwind CSS, PWA.
- UIUX עברית מלאה (`dir=rtl`), מותאם מובייל וילדים, הקראת שאלות קולית דרך `Web Speech API`.

## 3. עקרונות ארכיטקטורה ואבטחה (חובה)
- SOLID & Strategy Pattern כל מצב משחק ממומש כמחלקה נפרדת תחת `IGameModeStrategy` (`TerritoriesStrategy`, `TickingBombStrategy`, `MonsterBattleStrategy`). אסור להשתמש ב-`switch` או `ifelse` על `game_mode` בתוך `GameOrchestrator`.
- אבטחת מידע (RLS & Server Authority) לעולם אל תחשוף את עמודת `correct_answer` לצד הלקוח. כל בדיקת תשובה, חישוב ניקוד, תזמון טיימר והזנקת דו-קרב מתבצעים אך ורק בצד השרת (`.NET 9`) דרך Supabase Service Role.
- איכות קוד כתוב Unit Tests ללוגיקת האסטרטגיות ב-Backend תוך שימוש ב-Mocks לממשקי `IRoomRepository`, `IQuestionRepository` ו-`IRealtimeSync`.

## 4. תהליך עבודה ושפה
- השב תמיד בעברית.
- Plan Before Code לפני כתיבת קוד לאבן דרך חדשה, הצג תוכנית ביצוע קצרה (קבצים שייווצרויעודכנו) והמתן לאישור, אלא אם התבקשת לממש ישירות.