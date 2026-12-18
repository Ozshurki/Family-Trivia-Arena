namespace FamilyTrivia.Core.Enums;

/// <summary>
/// Supported game modes matching PostgreSQL enum <c>public.game_mode_type</c>.
/// </summary>
public enum GameModeType
{
    Territories,
    Bomb,
    Monsters,
    MapRace,
    Memory,
    Scavenger
}

/// <summary>
/// Room lifecycle states matching PostgreSQL enum <c>public.room_status</c>.
/// </summary>
public enum RoomStatus
{
    Lobby,
    Active,
    Duel,
    ChampionDuel,
    Finished
}

/// <summary>
/// Player age groups matching PostgreSQL enum <c>public.age_group_type</c>.
/// </summary>
public enum AgeGroupType
{
    Kids,
    Teens,
    Adults
}

/// <summary>
/// Question presentation types matching PostgreSQL enum <c>public.question_type</c>.
/// </summary>
public enum QuestionType
{
    Text,
    Emoji,
    Action
}
