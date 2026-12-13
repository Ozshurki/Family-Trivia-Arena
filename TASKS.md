# Family Trivia Arena — Project Roadmap & Tasks

## Milestone 1 תשתית Repo, Supabase ומיגרציות
- [ ] הקמת מבנה תיקיות Monorepo (`backend` עבור .NET 9, `frontend` עבור Angular 21, `supabase` עבור SQL migrations).
- [ ] כתיבת סקריפט SQL ליצירת הטבלאות `rooms`, `teams`, `players`, `questions`, `round_turns` כולל Enums ואינדקסים.
- [ ] הגדרת מדיניות RLS (Row Level Security) וחסימת עמודת `correct_answer` מגישת `anon``authenticated`.
- [ ] יצירת קובץ Seed SQL עם 30 שאלות לדוגמה בעברית המחולקות ל-`kids` (טקסט + אימוג'י), `teens` ו-`adults`.

## Milestone 2 שלד צד שרת (.NET 9) ומנוע SOLID
- [ ] הקמת פרויקט ASP.NET Core Web API (.NET 9) עם שכבות `Core` (Entities, Interfaces, Strategies), `Infrastructure` (Supabase client), ו-`Api` (ControllersEndpoints).
- [ ] מימוש ממשקי הליבה `IGameModeStrategy`, `IDuelTriggerable`, `ITimeSensitive`, `IRoomRepository`, `IQuestionRepository`, `IRealtimeSync`.
- [ ] מימוש שירותי SRP `RoomManager`, `QuestionDispatcher`, `AnswerEvaluator`, `StateBroadcaster` ו-`GameOrchestrator`.
- [ ] מימוש מלא של 3 האסטרטגיות
  - [ ] `TerritoriesStrategy` (מפת משבצות, מגן לאחר דו-קרב, בונוסים).
  - [ ] `TickingBombStrategy` (טיימר, העברת פצצה ברצף תשובות, משימות פעולה, דו-קרב בזק).
  - [ ] `MonsterBattleStrategy` (בחירת שיקוי התקפהמגןריפוי, מד חיים, דו-קרב מכפיל נזק).
- [ ] כתיבת Unit Tests לכל שלוש האסטרטגיות ול-`GameOrchestrator`.

## Milestone 3 קליינט PWA בעברית (Angular 21 + Tailwind)
- [ ] הקמת אפליקציית Angular 21 (Zoneless + Signals) עם הגדרת RTL גלובלית, פונט RubikAssistant ותמיכת PWA (Manifest + Service Worker).
- [ ] בניית `SupabaseRealtimeService` לסנכרון חי של `rooms.state_payload`.
- [ ] בניית מסך כניסה מהירה (קוד חדר בן 4 ספרות, כינוי, אווטאר וקבוצת גיל).
- [ ] בניית מסך לובי חי (שיבוץ קבוצות צבעוניות ובחירת מצב משחק למנהל החדר).
- [ ] בניית `QuestionCardComponent` מותאם ילדים (כפתורים גדולים, אפקטים קוליים ב-Web Audio API והקראה קולית ב-`Web Speech API`).

## Milestone 4 מסכי המשחקים, דו-קרב וליטוש
- [ ] מימוש קומפוננטת `TerritoriesBoardComponent` + מסך דו-קרב חי.
- [ ] מימוש קומפוננטת `TickingBombComponent` (אנימציית פתיל בוער ודו-קרב בזק).
- [ ] מימוש קומפוננטת `MonsterArenaComponent` (אנימציית מפלצות, בחירת שיקויים ודו-קרב זיכרוןזריזות).
- [ ] בדיקות קצה-לקצה (E2E) של זרימת משחק מלאה מרובת מכשירים.