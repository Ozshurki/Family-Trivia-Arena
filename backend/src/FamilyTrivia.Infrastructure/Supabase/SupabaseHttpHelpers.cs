using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Infrastructure.Options;

namespace FamilyTrivia.Infrastructure.Supabase;

internal static class SupabaseHttpHelpers
{
    public static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = true
    };

    public static void ConfigureClient(HttpClient client, SupabaseOptions options)
    {
        if (!string.IsNullOrWhiteSpace(options.Url))
        {
            client.BaseAddress = new Uri(options.Url.TrimEnd('/') + "/");
        }

        if (!string.IsNullOrWhiteSpace(options.ServiceRoleKey))
        {
            client.DefaultRequestHeaders.Remove("apikey");
            client.DefaultRequestHeaders.Add("apikey", options.ServiceRoleKey);

            // Supabase sb_secret_* keys are not JWTs and must only be sent via the apikey header.
            if (options.ServiceRoleKey.StartsWith("sb_secret_", StringComparison.Ordinal))
            {
                client.DefaultRequestHeaders.Authorization = null;
            }
            else
            {
                client.DefaultRequestHeaders.Authorization =
                    new AuthenticationHeaderValue("Bearer", options.ServiceRoleKey);
            }
        }
    }

    public static StringContent ToJsonContent(object payload) =>
        new(JsonSerializer.Serialize(payload, JsonOptions), Encoding.UTF8, "application/json");

    public static string ToDbString(this GameModeType mode) => mode switch
    {
        GameModeType.Territories => "territories",
        GameModeType.Bomb => "bomb",
        GameModeType.Monsters => "monsters",
        GameModeType.MapRace => "map_race",
        GameModeType.Memory => "memory",
        GameModeType.Scavenger => "scavenger",
        _ => throw new ArgumentOutOfRangeException(nameof(mode), mode, null)
    };

    public static GameModeType ParseGameMode(string value) => value switch
    {
        "territories" => GameModeType.Territories,
        "bomb" => GameModeType.Bomb,
        "monsters" => GameModeType.Monsters,
        "map_race" => GameModeType.MapRace,
        "memory" => GameModeType.Memory,
        "scavenger" => GameModeType.Scavenger,
        _ => throw new ArgumentOutOfRangeException(nameof(value), value, "Unknown game_mode_type.")
    };

    public static string ToDbString(this RoomStatus status) => status switch
    {
        RoomStatus.Lobby => "lobby",
        RoomStatus.Active => "active",
        RoomStatus.Duel => "duel",
        RoomStatus.ChampionDuel => "champion_duel",
        RoomStatus.Finished => "finished",
        _ => throw new ArgumentOutOfRangeException(nameof(status), status, null)
    };

    public static RoomStatus ParseRoomStatus(string value) => value switch
    {
        "lobby" => RoomStatus.Lobby,
        "active" => RoomStatus.Active,
        "duel" => RoomStatus.Duel,
        "champion_duel" => RoomStatus.ChampionDuel,
        "finished" => RoomStatus.Finished,
        _ => throw new ArgumentOutOfRangeException(nameof(value), value, "Unknown room_status.")
    };

    public static string ToDbString(this AgeGroupType ageGroup) => ageGroup switch
    {
        AgeGroupType.Kids => "kids",
        AgeGroupType.Teens => "teens",
        AgeGroupType.Adults => "adults",
        _ => throw new ArgumentOutOfRangeException(nameof(ageGroup), ageGroup, null)
    };

    public static AgeGroupType ParseAgeGroup(string value) => value switch
    {
        "kids" => AgeGroupType.Kids,
        "teens" => AgeGroupType.Teens,
        "adults" => AgeGroupType.Adults,
        _ => throw new ArgumentOutOfRangeException(nameof(value), value, "Unknown age_group_type.")
    };

    public static string ToDbString(this QuestionType type) => type switch
    {
        QuestionType.Text => "text",
        QuestionType.Emoji => "emoji",
        QuestionType.Action => "action",
        _ => throw new ArgumentOutOfRangeException(nameof(type), type, null)
    };

    public static QuestionType ParseQuestionType(string value) => value switch
    {
        "text" => QuestionType.Text,
        "emoji" => QuestionType.Emoji,
        "action" => QuestionType.Action,
        _ => throw new ArgumentOutOfRangeException(nameof(value), value, "Unknown question_type.")
    };
}
