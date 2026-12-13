# Family Trivia Arena — Project Roadmap & User Stories

> **מקרא סטטוסים לסוכנים:**
> - `[ ]` פתוח לעבודה
> - `[~]` בביצוע כרגע (ע"י סוכן פעיל)
> - `[x]` הושלם ואומת

---

## EPIC 1: תשתית Monorepo, מסד נתונים ואבטחה (Supabase)

### Feature 1.1: אתחול Monorepo ותיעוד ארכיטקטורה
- [x] **US-1.1: הקמת מבנה Monorepo ועדכון מסמך ההקשר**
  - **Depends on:** `-`
  - **Tasks:**
    - [x] יצירת תיקיות השורש: `/backend`, `/frontend`, `/supabase/migrations`, `/supabase/seed`.
    - [x] יצירת קובץ ERD (`docs/erd.md`) עם דיאגרמת `Mermaid erDiagram` לכל הישויות והקשרים.
    - [x] עדכון `project_context.html`: הוספת `action` ל-`questions.type` ותיעוד החלטות Best Practice (Anonymous Auth, Column-Level Security, `PeriodicTimer` בצד השרת, Hybrid Realtime ב-`map_race`, והתאמת Mobile-First PWA).
  - **Done when:** מבנה התיקיות קיים, `docs/erd.md` ו-`project_context.html` מעודכנים.

### Feature 1.2: סכמת מסד נתונים, RLS ונתוני דוגמה
- [x] **US-1.2: יצירת סכמת הטבלאות, Enums, אינדקסים ו-Realtime Publication**
  - **Depends on:** `US-1.1`
  - **Tasks:**
    - [x] כתיבת `supabase/migrations/0001_initial_schema.sql` ליצירת Enums (`game_mode_type`, `room_status`, `age_group_type`, `question_type`).
    - [x] יצירת הטבלאות `rooms` (כולל `settings_payload`, `state_payload`), `teams`, `players`, `questions`, `round_turns` (כולל `winner_player_id`) ואינדקסים.
    - [x] הפעלת `supabase_realtime` publication על הטבלאות הרלוונטיות (`rooms`, `teams`, `players`).
  - **Done when:** קובץ המיגרציה תקין סינטקטית ומכיל את כל 5 הטבלאות, ה-Enums והאינדקסים.

- [x] **US-1.3: הגדרת מדיניות RLS וחסימת `correct_answer` מגישת לקוח**
  - **Depends on:** `US-1.2`
  - **Tasks:**
    - [x] כתיבת `supabase/migrations/0002_rls_policies.sql` להפעלת RLS על כל הטבלאות עבור `authenticated` (Supabase Anonymous Auth).
    - [x] הגדרת חסימה ברמת העמודה (`REVOKE`/`GRANT SELECT`) כך שעמודת `questions.correct_answer` תהיה נגישה ל-Service Role בלבד ולא ל-`anon`/`authenticated`.
  - **Done when:** RLS פעיל על כל הטבלאות ו-`correct_answer` חסומה לחלוטין מצד הלקוח.

- [x] **US-1.4: יצירת קובץ Seed SQL עם 30 שאלות בעברית**
  - **Depends on:** `US-1.2`
  - **Tasks:**
    - [x] כתיבת `supabase/seed/0001_seed_questions.sql` עם 30 שאלות לדוגמה בעברית המחולקות ל-`kids` (טקסט + אימוג'י), `teens`, ו-`adults` (כולל משימות `action` ל-`TickingBombStrategy`).
  - **Done when:** קובץ ה-Seed מכיל 30 שאלות מאוזנות ותקינות סינטקטית.

---

## EPIC 2: מנוע משחק צד שרת (.NET 9 & SOLID)

### Feature 2.1: שלד שכבות, ממשקים ושירותי ליבה
- [x] **US-2.1: הקמת פתרון .NET 9 בשכבות (`Core`, `Infrastructure`, `Api`, `Tests`) וממשקי ליבה**
  - **Depends on:** `US-1.1`
  - **Tasks:**
    - [x] יצירת Solution ו-4 פרויקטים: `FamilyTrivia.Core`, `FamilyTrivia.Infrastructure`, `FamilyTrivia.Api`, `FamilyTrivia.Tests`.
    - [x] מימוש ישויות הליבה וממשקי SOLID/ISP: `IGameModeStrategy`, `IDuelTriggerable`, `ITimeSensitive`, `IRealtimePositionSyncable`, `IChampionDuelable`, `IRoomRepository`, `IQuestionRepository`, `IRealtimeSync`.
  - **Done when:** `dotnet build` עובר בהצלחה ללא שגיאות.

- [x] **US-2.2: מימוש שירותי SRP, תשתית Supabase, טיימרים ו-`GameOrchestrator`**
  - **Depends on:** `US-1.3`, `US-2.1`
  - **Tasks:**
    - [x] מימוש שירותי SRP: `RoomManager`, `QuestionDispatcher`, `AnswerEvaluator`, `AbilityEvaluator`, `StateBroadcaster` ו-`GameOrchestrator` (ללא `if/switch` על `game_mode`).
    - [x] מימוש `Infrastructure` מול Supabase (Service Role) ו-`BackgroundService` (`PeriodicTimer`) לניהול טיימרים בצד השרת.
    - [x] חשיפת Controllers/Endpoints ב-`Api` וכתיבת Unit Tests ל-`GameOrchestrator` עם Mocks.
  - **Done when:** `dotnet test` עובר עבור `GameOrchestrator` ושירותי הליבה.

### Feature 2.2: מימוש אסטרטגיות מצבי המשחק
- [x] **US-2.3: מימוש `TerritoriesStrategy` + Unit Tests**
  - **Depends on:** `US-2.2`
  - **Tasks:**
    - [x] מימוש לוגיקת מפת משבצות, מגן זמני (Tile Shield) לאחר דו-קרב, משבצות בונוס והזנקת דו-קרב 1v1 אוטומטית.
    - [x] כתיבת Unit Tests מלאים עם Mocks.
  - **Done when:** כל בדיקות ה-Unit של `TerritoriesStrategy` עוברות.

- [x] **US-2.4: מימוש `TickingBombStrategy` + Unit Tests**
  - **Depends on:** `US-2.2`
  - **Tasks:**
    - [x] מימוש טיימר פצצה (`ITimeSensitive`), העברת פצצה ברצף תשובות, משימות `action` ודו-קרב בזק (ראשון ל-3) לגניבת שניות.
    - [x] כתיבת Unit Tests מלאים עם Mocks.
  - **Done when:** כל בדיקות ה-Unit של `TickingBombStrategy` עוברות.

- [x] **US-2.5: מימוש `MonsterBattleStrategy` + Unit Tests**
  - **Depends on:** `US-2.2`
  - **Tasks:**
    - [x] מימוש בחירת שיקוי (התקפה/מגן/ריפוי), מד חיים, יכולות מפלצות ודו-קרב זיכרון/זריזות להכפלת נזק.
    - [x] כתיבת Unit Tests מלאים עם Mocks.
  - **Done when:** כל בדיקות ה-Unit של `MonsterBattleStrategy` עוברות.

- [x] **US-2.6: מימוש `MapRaceStrategy` (2v2 Action Arena) + Unit Tests**
  - **Depends on:** `US-2.2`
  - **Tasks:**
    - [x] מימוש מרוץ 2v2, טיימרים לנקודות, `Final Showdown`, יכולות חיזוק ונגד ממוקדות (`Freeze`, `Slow`, `Reverse Controls`, `Glue Trap`, `Swap`), `Rescue Touch`, `Double Lock`, `enable_age_capture_challenges`, ו-`Champion Intra-Team Duel`.
    - [x] כתיבת Unit Tests מלאים ל-`MapRaceStrategy` ול-`AbilityEvaluator`.
  - **Done when:** כל בדיקות ה-Unit של `MapRaceStrategy` עוברות.

---

## EPIC 3: קליינט Mobile-First PWA בעברית (Angular 21 + Tailwind)

### Feature 3.1: תשתית Angular 21, RTL, PWA ו-Realtime
- [x] **US-3.1: הקמת אפליקציית Angular 21 (Zoneless + Signals) עם Tailwind, RTL ו-PWA**
  - **Depends on:** `US-1.1`
  - **Tasks:**
    - [x] הקמת פרויקט Angular 21 (Zoneless + Signals + Standalone Components) עם Tailwind CSS.
    - [x] הגדרת `dir="rtl"`, פונט `Rubik`/`Assistant`, תמיכת PWA (Manifest + Service Worker) והתאמות Mobile-First (`100dvh`, `touch-action: manipulation`, כפתורים `>= 56px`).
  - **Done when:** `ng build` עובר ודף הבית נטען ב-RTL מותאם מובייל.

- [x] **US-3.2: שירותי Supabase Auth (Anonymous), Realtime ואודיו**
  - **Depends on:** `US-1.3`, `US-3.1`
  - **Tasks:**
    - [x] מימוש Supabase Anonymous Auth לכניסה מהירה.
    - [x] בניית `SupabaseRealtimeService` לתמיכה ב-`Postgres Changes` וב-`Realtime Broadcast`.
    - [x] בניית שירות אודיו (`Web Audio API` לאפקטים + `Web Speech API` להקראת שאלות בעברית ושחרור נעילת מובייל).
  - **Done when:** חיבור Realtime ושחרור אודיו במובייל עובדים תקין.

### Feature 3.2: מסכי כניסה, לובי וכרטיס שאלה
- [x] **US-3.3: מסך כניסה מהירה (`Quick Join`) ומסך לובי חי (`Live Lobby`)**
  - **Depends on:** `US-2.2`, `US-3.2`
  - **Tasks:**
    - [x] בניית מסך כניסה מהירה (קוד חדר 4 ספרות, כינוי, אווטאר, קבוצת גיל).
    - [x] בניית מסך לובי חי (שיבוץ קבוצות, בחירת מצב משחק ל-Host, ומתג `enable_age_capture_challenges` במצב `map_race`).
  - **Done when:** שחקנים יכולים ליצור/להצטרף לחדר במובייל ולהתחיל משחק.

- [x] **US-3.4: בניית `QuestionCardComponent` מותאם ילדים**
  - **Depends on:** `US-3.2`
  - **Tasks:**
    - [x] מימוש כרטיס שאלה עם כפתורים גדולים (`>= 56px`), תמיכה ב-`text`/`emoji`/`action`, אפקטים קוליים והקראה קולית אוטומטית לילדים.
  - **Done when:** הקומפוננטה מציגה שאלות, מקריאה בעברית ושולחת תשובה לשרת.

---

## EPIC 4: מסכי המשחקים, זירות דו-קרב וליטוש (E2E)

### Feature 4.1: זירות המשחקים במובייל
- [x] **US-4.1: מימוש `TerritoriesBoardComponent` + מסך דו-קרב חי**
  - **Depends on:** `US-2.3`, `US-3.3`, `US-3.4`
  - **Tasks:**
    - [x] מפת משבצות רספונסיבית למובייל, חיווי מגן/בונוס, ומעבר חלק לזירת דו-קרב 1v1.
  - **Done when:** משחק `territories` מלא רץ מקצה לקצה במובייל.

- [x] **US-4.2: מימוש `TickingBombComponent` + דו-קרב בזק**
  - **Depends on:** `US-2.4`, `US-3.3`, `US-3.4`
  - **Tasks:**
    - [x] אנימציית פתיל בוער מסונכרנת לטיימר שרת, משימות פעולה משפחתיות ומסך דו-קרב בזק (ראשון ל-3).
  - **Done when:** משחק `bomb` מלא רץ מקצה לקצה במובייל.

- [x] **US-4.3: מימוש `MonsterArenaComponent` + דו-קרב זיכרון/זריזות**
  - **Depends on:** `US-2.5`, `US-3.3`, `US-3.4`
  - **Tasks:**
    - [x] אנימציית מפלצות, בחירת שיקוי (התקפה/מגן/ריפוי), מד חיים ומיני-משחק דו-קרב מכפיל נזק.
  - **Done when:** משחק `monsters` מלא רץ מקצה לקצה במובייל.

- [x] **US-4.4: מימוש `MapRaceArenaComponent` (2v2 במובייל) + `Champion Intra-Team Duel`**
  - **Depends on:** `US-2.6`, `US-3.3`, `US-3.4`
  - **Tasks:**
    - [x] מפת 2v2 אינטראקטיבית עם בקרי אגודל למובייל, בחירת יריב בלחיצה להפעלת יכולות, חיווי `Rescue Touch` ו-`Double Lock`, אתגרי גיל אופציונליים וזירת `Champion Intra-Team Duel`.
  - **Done when:** משחק `map_race` מלא רץ מקצה לקצה עם 4 שחקנים במובייל.

### Feature 4.2: בדיקות קצה-לקצה וליטוש
- [x] **US-4.5: בדיקות E2E מרובות מכשירים וליטוש UX**
  - **Depends on:** `US-4.1`, `US-4.2`, `US-4.3`, `US-4.4`
  - **Tasks:**
    - [x] הרצת תרחישי E2E מלאים במובייל לכל 4 מצבי המשחק כולל ניתוק/חיבור מחדש ובדיקת RLS.
  - **Done when:** כל 4 המצבים עוברים בדיקת E2E מלאה ללא שגיאות.
