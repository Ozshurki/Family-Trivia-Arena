using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Infrastructure.Options;
using FamilyTrivia.Infrastructure.Supabase;
using Microsoft.Extensions.Options;

namespace FamilyTrivia.Infrastructure.Repositories;

/// <summary>
/// Supabase PostgREST implementation of <see cref="IRoomRepository"/> using Service Role credentials.
/// </summary>
public sealed class SupabaseRoomRepository : IRoomRepository
{
    private readonly HttpClient _httpClient;

    public SupabaseRoomRepository(HttpClient httpClient, IOptions<SupabaseOptions> options)
    {
        _httpClient = httpClient;
        SupabaseHttpHelpers.ConfigureClient(_httpClient, options.Value);
    }

    public async Task<Room?> GetByIdAsync(Guid roomId, CancellationToken cancellationToken = default)
    {
        var rows = await FetchRoomsAsync($"rest/v1/rooms?id=eq.{roomId}&select=*,teams(*),players(*)", cancellationToken);
        return rows.FirstOrDefault();
    }

    public async Task<Room?> GetByCodeAsync(string code, CancellationToken cancellationToken = default)
    {
        var escaped = Uri.EscapeDataString(code);
        var rows = await FetchRoomsAsync($"rest/v1/rooms?code=eq.{escaped}&select=*,teams(*),players(*)", cancellationToken);
        return rows.FirstOrDefault();
    }

    public Task<IReadOnlyList<Room>> GetLobbyRoomsAsync(CancellationToken cancellationToken = default) =>
        FetchRoomsAsync("rest/v1/rooms?status=eq.lobby&order=created_at.desc&select=*,teams(*),players(*)", cancellationToken);

    public Task<IReadOnlyList<Room>> GetActiveRoomsAsync(CancellationToken cancellationToken = default) =>
        FetchRoomsAsync("rest/v1/rooms?status=in.(active,duel,champion_duel)&select=*,teams(*),players(*)", cancellationToken);

    public async Task<Room> CreateAsync(Room room, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/rooms")
        {
            Content = SupabaseHttpHelpers.ToJsonContent(new
            {
                id = room.Id,
                code = room.Code,
                game_mode = room.GameMode.ToDbString(),
                status = room.Status.ToDbString(),
                settings_payload = JsonDocument.Parse(room.SettingsPayload).RootElement,
                state_payload = JsonDocument.Parse(room.StatePayload).RootElement,
                created_at = room.CreatedAt
            })
        };
        request.Headers.Add("Prefer", "return=representation");

        using var response = await _httpClient.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
        return room;
    }

    public async Task UpdateAsync(Room room, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, $"rest/v1/rooms?id=eq.{room.Id}")
        {
            Content = SupabaseHttpHelpers.ToJsonContent(new
            {
                status = room.Status.ToDbString(),
                settings_payload = JsonDocument.Parse(room.SettingsPayload).RootElement,
                state_payload = JsonDocument.Parse(room.StatePayload).RootElement
            })
        };

        using var response = await _httpClient.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
    }

    public async Task<Team> AddTeamAsync(Team team, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/teams")
        {
            Content = SupabaseHttpHelpers.ToJsonContent(new
            {
                id = team.Id,
                room_id = team.RoomId,
                name = team.Name,
                color = team.Color,
                score = team.Score
            })
        };

        using var response = await _httpClient.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
        return team;
    }

    public async Task UpdateTeamScoreAsync(Guid teamId, int score, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, $"rest/v1/teams?id=eq.{teamId}")
        {
            Content = SupabaseHttpHelpers.ToJsonContent(new { score })
        };

        using var response = await _httpClient.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
    }

    public async Task<Player> AddPlayerAsync(Player player, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/players")
        {
            Content = SupabaseHttpHelpers.ToJsonContent(new
            {
                id = player.Id,
                room_id = player.RoomId,
                team_id = player.TeamId,
                auth_user_id = player.AuthUserId,
                nickname = player.Nickname,
                avatar = player.Avatar,
                age_group = player.AgeGroup.ToDbString(),
                is_host = player.IsHost
            })
        };

        using var response = await _httpClient.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
        return player;
    }

    public async Task UpdatePlayerTeamAsync(Guid playerId, Guid? teamId, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, $"rest/v1/players?id=eq.{playerId}")
        {
            Content = SupabaseHttpHelpers.ToJsonContent(new { team_id = teamId })
        };

        using var response = await _httpClient.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
    }

    public async Task AddRoundTurnAsync(RoundTurn turn, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "rest/v1/round_turns")
        {
            Content = SupabaseHttpHelpers.ToJsonContent(new
            {
                id = turn.Id,
                room_id = turn.RoomId,
                question_id = turn.QuestionId,
                is_duel = turn.IsDuel,
                challenger_id = turn.ChallengerId,
                opponent_id = turn.OpponentId,
                winner_team_id = turn.WinnerTeamId,
                winner_player_id = turn.WinnerPlayerId,
                created_at = turn.CreatedAt
            })
        };

        using var response = await _httpClient.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
    }

    public async Task DeleteRoomAsync(Guid roomId, CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"rest/v1/rooms?id=eq.{roomId}");
        using var response = await _httpClient.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
    }

    public async Task<int> DeleteRoomsCreatedBeforeAsync(
        DateTimeOffset cutoffUtc,
        CancellationToken cancellationToken = default)
    {
        var cutoffIso = Uri.EscapeDataString(cutoffUtc.UtcDateTime.ToString("O"));
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"rest/v1/rooms?created_at=lt.{cutoffIso}");
        request.Headers.Add("Prefer", "return=representation");

        using var response = await _httpClient.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();

        var deleted = await response.Content.ReadFromJsonAsync<List<RoomRow>>(
            SupabaseHttpHelpers.JsonOptions,
            cancellationToken);
        return deleted?.Count ?? 0;
    }

    private async Task<IReadOnlyList<Room>> FetchRoomsAsync(string uri, CancellationToken cancellationToken)
    {
        var records = await _httpClient.GetFromJsonAsync<List<RoomRow>>(uri, SupabaseHttpHelpers.JsonOptions, cancellationToken);
        if (records is null || records.Count == 0)
        {
            return Array.Empty<Room>();
        }

        return records.Select(MapRoom).ToList();
    }

    private static Room MapRoom(RoomRow row) => new()
    {
        Id = row.Id,
        Code = row.Code,
        GameMode = SupabaseHttpHelpers.ParseGameMode(row.GameMode),
        Status = SupabaseHttpHelpers.ParseRoomStatus(row.Status),
        SettingsPayload = row.SettingsPayload.GetRawText(),
        StatePayload = row.StatePayload.GetRawText(),
        CreatedAt = row.CreatedAt,
        Teams = row.Teams.Select(t => new Team
        {
            Id = t.Id,
            RoomId = t.RoomId,
            Name = t.Name,
            Color = t.Color,
            Score = t.Score
        }).ToList(),
        Players = row.Players.Select(p => new Player
        {
            Id = p.Id,
            RoomId = p.RoomId,
            TeamId = p.TeamId,
            AuthUserId = p.AuthUserId,
            Nickname = p.Nickname,
            Avatar = p.Avatar,
            AgeGroup = SupabaseHttpHelpers.ParseAgeGroup(p.AgeGroup),
            IsHost = p.IsHost
        }).ToList()
    };

    private sealed class RoomRow
    {
        public Guid Id { get; set; }
        public string Code { get; set; } = string.Empty;
        [JsonPropertyName("game_mode")] public string GameMode { get; set; } = string.Empty;
        public string Status { get; set; } = string.Empty;
        [JsonPropertyName("settings_payload")] public JsonElement SettingsPayload { get; set; }
        [JsonPropertyName("state_payload")] public JsonElement StatePayload { get; set; }
        [JsonPropertyName("created_at")] public DateTimeOffset CreatedAt { get; set; }
        public List<TeamRow> Teams { get; set; } = new();
        public List<PlayerRow> Players { get; set; } = new();
    }

    private sealed class TeamRow
    {
        public Guid Id { get; set; }
        [JsonPropertyName("room_id")] public Guid RoomId { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Color { get; set; } = string.Empty;
        public int Score { get; set; }
    }

    private sealed class PlayerRow
    {
        public Guid Id { get; set; }
        [JsonPropertyName("room_id")] public Guid RoomId { get; set; }
        [JsonPropertyName("team_id")] public Guid? TeamId { get; set; }
        [JsonPropertyName("auth_user_id")] public Guid AuthUserId { get; set; }
        public string Nickname { get; set; } = string.Empty;
        public string Avatar { get; set; } = string.Empty;
        [JsonPropertyName("age_group")] public string AgeGroup { get; set; } = string.Empty;
        [JsonPropertyName("is_host")] public bool IsHost { get; set; }
    }
}
