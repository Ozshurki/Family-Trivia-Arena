# Family Trivia Arena — Project Context (Agent & Developer Reference)

> מסמך הקשר עדכני לפרויקט. מומלץ לקרוא קובץ זה יחד עם `GEMINI.md` ו-`docs/erd.md` בתחילת כל משימה.

## 1. סטאק טכנולוגי
- **Backend:** `.NET 9` (`ASP.NET Core Web API`, C#, ארכיטקטורת OOP & SOLID — Strategy Pattern + ISP).
  - Solution: `backend/FamilyTrivia.slnx`
  - API Port (Development): `http://localhost:5159`
  - Secrets: מנוהלים מקומית דרך `dotnet user-secrets` (`Supabase:Url`, `Supabase:ServiceRoleKey`).
- **Database & Realtime:** `Supabase` (PostgreSQL, Anonymous Auth, RLS + Column-Level Security על `questions.correct_answer`, `Postgres Changes` על `rooms`/`teams`/`players`, ו-`Realtime Broadcast` לתנועה מהירה במפת `map_race`).
- **Frontend:** `Angular 21` (Zoneless Change Detection, Signals, Standalone Components), `Tailwind CSS`, PWA, ממשק עברית מלאה (`dir="rtl"`), Mobile-First (`100dvh`, כפתורי מגע `>= 56px`).

---

## 2. מצבי המשחק הפעילים (`GameModeType`)
1. **`territories` — כיבוש הטריטוריות (`TerritoriesStrategy` + `TerritoriesBoardComponent`):**
   - לוח `4×4` בסגנון איקס־עיגול: בחירת משבצת ידנית ומשחק מקבילי של הקבוצות.
   - ניצחון מיידי בהשלמת **4 ברצף** (שורה, עמודה או אלכסון), או לפי רוב משבצות/ניקוד אם כל הלוח התמלא.
   - טעות בשאלה סוגרת את השאלה ונועלת את המשבצת לאותה קבוצה ל-**5 שניות** (`TileCooldowns`).
   - תקיפת משבצת יריב (ללא מגן) פותחת **דו-קרב חי 1v1** (`LiveDuelComponent`).
2. **`bomb` — הפצצה המתקתקת (`TickingBombStrategy` + `TickingBombComponent`):**
   - לכל קבוצה 3 לבבות. רצף של 3 תשובות נכונות מעביר את הפצצה ליריבה.
   - שליפת שאלות אוטומטית כשהפצצה אצל הקבוצה.
   - בכל העברה הטיימר מתאפס לזמן מלא מואץ (`20s -> 18s -> ... -> 10s`) למניעת משיכת זמן.
3. **`memory` — משחק הזיכרון (`MemoryStrategy` + `MemoryBoardComponent`):**
   - בחירת גודל לוח למארח (`4×4` = 16 קלפים, `4×6` = 24 קלפים, `6×6` = 36 קלפים).
   - ערבוב אקראי חדש בכל משחק. כל שחקן בקבוצה יכול לחשוף זוגות (`POST /api/rooms/{roomId}/game/memory/pair`).
   - בסיום חשיפת כל הזוגות, הקבוצה עם הכי הרבה זוגות מנצחת.
4. **`scavenger` — מרוץ החפצים (`ScavengerStrategy` + `ScavengerHuntComponent`):**
   - כל הקבוצות מתחרות במקביל למצוא חפצים אמיתיים בבית (`POST /api/rooms/{roomId}/game/scavenger/claim`).
   - הקבוצה הראשונה שמגיעה ל-5 חפצים מנצחת.
5. **`map_race` — מרוץ המפה 2v2 (`MapRaceStrategy` + `MapRaceArenaComponent`):**
   - מרוץ פעולה דו-ממדי בזמן אמת (2 קבוצות של 2 שחקנים), יכולות חיזוק ונגד ממוקדות (`Freeze`, `Slow`, `ReverseControls`, `GlueTrap`, `Swap`), `Rescue Touch`, `Double Lock`, אתגרי גיל אופציונליים, ו-`Champion Intra-Team Duel`.

*(הערה: `MonsterBattleStrategy` נשמר ב-Backend אך הוסר מתפריט הבחירה ב-Frontend לבקשת המשתמש).*

---

## 3. חוויית סיום משחק (Post-Game Loop)
בסיום כל משחק (`GameResultBannerComponent`), מוצגת אנימציית ניצחון/הפסד מובחנת ו-3 אופציות למארח (`POST /api/rooms/{roomId}/game/restart`):
1. **משחק חוזר** (אותו משחק ואותן קבוצות, איפוס ניקוד).
2. **משחק אחר עם אותן קבוצות** (בחירת מצב משחק חדש ומעבר מיידי).
3. **קבוצות חדשות ומשחק חדש** (איפוס שיבוצים וחזרה ללובי).

---

## 4. הרצה מקומית (Development)
- **Backend:** מתוך `backend/src/FamilyTrivia.Api` להריץ `dotnet run` (פורט `5159`).
- **Frontend:** מתוך `frontend` להריץ `npm.cmd start` (פורט `4200`).
- **בדיקות:**
  - Frontend: `cd frontend; npm.cmd test -- --watch=false`
  - Backend: `dotnet test backend/FamilyTrivia.slnx` (כאשר ה-API אינו רץ ברקע).
