# Family Trivia Arena — Entity Relationship Diagram (ERD)

> מסמך עזר מהיר לסוכנים ולמפתחים. מקור האמת המלא נמצא ב-[project_context.html](../project_context.html).

```mermaid
erDiagram
    rooms ||--o{ teams : "has (2-4 teams, or 2 in map_race)"
    rooms ||--o{ players : "contains"
    rooms ||--o{ round_turns : "tracks"
    teams ||--o{ players : "groups (nullable in lobby)"
    questions ||--o{ round_turns : "used in (nullable for pure action)"
    players ||--o{ round_turns : "challenger_id"
    players ||--o{ round_turns : "opponent_id (nullable)"
    players ||--o{ round_turns : "winner_player_id (Champion Duel)"
    teams ||--o{ round_turns : "winner_team_id (nullable)"

    rooms {
        uuid id PK
        varchar code UK "4-digit room code"
        game_mode_type game_mode "territories | bomb | monsters | map_race"
        room_status status "lobby | active | duel | champion_duel | finished"
        jsonb settings_payload "e.g. enable_age_capture_challenges"
        jsonb state_payload "Live board/bomb/monster/map state + expires_at_utc"
        timestamptz created_at
    }

    teams {
        uuid id PK
        uuid room_id FK
        varchar name
        varchar color
        int score
    }

    players {
        uuid id PK
        uuid room_id FK
        uuid team_id FK "nullable"
        uuid auth_user_id "Supabase Anonymous Auth uid"
        varchar nickname
        varchar avatar
        age_group_type age_group "kids | teens | adults"
        bool is_host
    }

    questions {
        uuid id PK
        age_group_type age_group "kids | teens | adults"
        question_type type "text | emoji | action"
        text prompt
        jsonb options
        varchar correct_answer "RESTRICTED: Service Role only (blocked via Column-Level Security)"
    }

    round_turns {
        uuid id PK
        uuid room_id FK
        uuid question_id FK "nullable"
        bool is_duel
        uuid challenger_id FK
        uuid opponent_id FK "nullable"
        uuid winner_team_id FK "nullable"
        uuid winner_player_id FK "nullable"
        timestamptz created_at
    }
```

## הערות אבטחה וארכיטקטורה (Supabase & .NET 9)
- **Anonymous Auth:** כל שחקן נכנס באמצעות Supabase Anonymous Auth ומקבל `auth.uid()` (תפקיד `authenticated`), ללא צורך באימייל/סיסמה.
- **RLS + Column-Level Security:** RLS מופעל על כל הטבלאות. עמודת `questions.correct_answer` חסומה ברמת העמודה (`REVOKE`/`GRANT SELECT` סלקטיבי) מתפקידי `anon` ו-`authenticated`, ונגישה ל-Service Role של שרת `.NET 9` בלבד.
- **Realtime:**
  - `Postgres Changes` מופעל על `rooms`, `teams`, `players` לסנכרון מצב החדר והלובי.
  - `Realtime Broadcast` משמש לתנועה רציפה מהירה במצב `map_race` (כאשר אימות הפגיעות, הטיימרים והכיבוש מבוצעים ב-`.NET 9` בלבד).
