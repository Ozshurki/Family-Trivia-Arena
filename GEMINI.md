# Family Trivia Arena — Agent Instructions

## 1. מקור האמת והקשר (Source of Truth)
- בתחילת כל משימה, קרא את `project_context.html` ואת `docs/erd.md` כדי להכיר את סכמת מסד הנתונים, הקשרים, הארכיטקטורה וחוקי ארבעת מצבי המשחק.
- נהל ועדכן את סטטוס ההתקדמות בקובץ `TASKS.md` (סמן `[x]` מיד עם השלמת כל תת-משימה).
- בכל שינוי מבני בסכמה, ב-API או במכניקת משחק, עדכן את הסעיף הרלוונטי ב-`project_context.html` וב-`docs/erd.md`.

## 2. סטאק טכנולוגי נעול
- **Backend:** .NET 9 (ASP.NET Core Web API), C#, ארכיטקטורת OOP & SOLID נקייה.
- **Database & Realtime:** Supabase (PostgreSQL, Auth, Realtime Postgres Changes + Realtime Broadcast לתנועה מהירה במפת `map_race`).
- **Frontend:** Angular 21 (Zoneless Change Detection, Signals, Standalone Components), Tailwind CSS, PWA.
- **UI/UX:** עברית מלאה (`dir="rtl"`), מותאם מובייל וילדים, הקראת שאלות קולית דרך `Web Speech API` ואפקטים קוליים דרך `Web Audio API`.

## 3. עקרונות ארכיטקטורה ואבטחה (חובה)
- **SOLID & Strategy Pattern:** כל מצב משחק ממומש כמחלקה נפרדת תחת `IGameModeStrategy` (`TerritoriesStrategy`, `TickingBombStrategy`, `MonsterBattleStrategy`, `MapRaceStrategy`). אסור להשתמש ב-`switch` או `if/else` על `game_mode` בתוך `GameOrchestrator`.
- **ממשקי יכולות (ISP):** השתמש בממשקים צרים (`IDuelTriggerable`, `ITimeSensitive`, `IRealtimePositionSyncable`, `IChampionDuelable`) בהתאם למכניקות של כל אסטרטגיה.
- **אבטחת מידע (RLS & Server Authority):** לעולם אל תחשוף את עמודת `correct_answer` לצד הלקוח. כל בדיקת תשובה, חישוב ניקוד, תזמון טיימר, פגיעת יכולות במפה והזנקת דו-קרב (כולל `Champion Intra-Team Duel`) מתבצעים אך ורק בצד השרת (`.NET 9`).
- **איכות קוד:** כתוב Unit Tests לכל ארבע האסטרטגיות ב-Backend תוך שימוש ב-Mocks לממשקי `IRoomRepository`, `IQuestionRepository` ו-`IRealtimeSync`.

## 4. תהליך עבודה ושפה (User Story Workflow)
- השב תמיד בעברית.
- **Plan Before Code:** לפני כתיבת קוד לאבן דרך או User Story חדש, הצג תוכנית ביצוע קצרה (קבצים שייווצרו/יעודכנו) והמתן לאישור, אלא אם התבקשת לממש ישירות.
- **עבודה מבוססת User Story (`TASKS.md`):**
  1. **פתיחה:** כאשר מתבקשים לעבוד על ה-User Story הבא (או `US-X.Y` ספציפי), אתר ב-`TASKS.md` את ה-Story הראשון שסטטוסו `[ ]` וכל תלויותיו (`Depends on`) מסומנות `[x]`. פתח ענף חדש `feat/US-X.Y` מתוך `main` מעודכן, סמן את ה-Story `[~]` ב-`TASKS.md`, הצג תוכנית ביצוע קצרה (`Plan Before Code`) והמתן לאישור.
  2. **גבולות גזרה:** בצע אך ורק את ה-Tasks של אותו User Story כדי לשמור על Context Window נקי וממוקד.
  3. **סגירה (Handoff):** ודא שקריטריון הסיום (`Done when`) מתקיים (Build/Tests עוברים), סמן `[x]` ב-`TASKS.md`, עדכן את `project_context.html` ו-`docs/erd.md` אם בוצע שינוי סכמה/API, בצע/הצע Commit במבנה `feat(US-X.Y): <תיאור קצר>` על הענף `feat/US-X.Y`, ושאל אם למזג ל-`main` (כדי שהסוכן הבא יצא מ-`main` מעודכן). בנוסף, **המלץ למשתמש לפתוח שיחה חדשה ב-Antigravity ל-Story הבא** וספק לו **פרומפט קצר ומוכן להעתקה** עבור הסוכן החדש (המציין את ה-`US` הבא הפתוח ב-`TASKS.md`).