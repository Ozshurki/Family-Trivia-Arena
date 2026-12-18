using System.Text.Json;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Strategies;

/// <summary>
/// Implements the Scavenger Hunt game mode: all teams race simultaneously to find
/// household items; first team to reach <see cref="TargetScore"/> wins.
/// </summary>
public sealed class ScavengerStrategy : IGameModeStrategy, IScavengerHuntable
{
    public const int TargetScore = 5;
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private static readonly string[] ItemPrompts =
    [
        "הביאו כפית מהמטבח! 🥄",
        "מצאו משהו בצבע אדום! 🔴",
        "מצאו משהו בצבע כחול! 🔵",
        "הביאו נעל שמאל! 👟",
        "הביאו גרב בודדה! 🧦",
        "מצאו מפתח! 🔑",
        "הביאו שלט רחוק! 📺",
        "מצאו כרית! 🛋️",
        "מצאו משהו עגול! ⚪",
        "הביאו כוס פלסטיק או ספל! 🥤",
        "מצאו ספר או מחברת! 📖",
        "הביאו עט או עיפרון! ✏️",
        "מצאו משקפיים (ראייה או שמש)! 🕶️",
        "הביאו כובע! 🧢",
        "מצאו בקבוק מים! 🧴",
        "הביאו מטבע! 🪙",
        "מצאו פרי אמיתי מהמטבח! 🍎",
        "הביאו מגבת קטנה! 🧻",
        "מצאו משהו רך במיוחד! 🧸",
        "הביאו תיק או ילקוט! 🎒"
    ];

    public GameModeType Mode => GameModeType.Scavenger;

    public Task<string> InitializeStateAsync(Room room, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);

        if (room.Teams.Count < 2)
        {
            throw new InvalidOperationException("Scavenger Hunt mode requires at least 2 teams.");
        }

        var shuffled = ItemPrompts.ToArray();
        Random.Shared.Shuffle(shuffled);
        var queue = shuffled.ToList();

        var state = new ScavengerHuntState
        {
            CurrentRound = 1,
            TargetScore = TargetScore,
            CurrentPrompt = queue[0],
            RemainingPrompts = queue.Skip(1).ToList()
        };

        return Task.FromResult(SerializeState(state));
    }

    public Task<TurnTransitionResult> ProcessAnswerAsync(
        Room room,
        Player player,
        Question question,
        bool isCorrect,
        string? selectedOption,
        CancellationToken cancellationToken = default)
    {
        return Task.FromResult(new TurnTransitionResult(room.Status, room.StatePayload));
    }

    public Task<TurnTransitionResult> ClaimFoundAsync(
        Room room,
        Player player,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);
        ArgumentNullException.ThrowIfNull(player);

        if (room.Status != RoomStatus.Active)
        {
            throw new InvalidOperationException($"Cannot claim item while room status is '{room.Status}'.");
        }

        if (player.TeamId is null)
        {
            throw new InvalidOperationException("Player must belong to a team to claim items.");
        }

        var playerTeam = room.Teams.FirstOrDefault(t => t.Id == player.TeamId.Value)
            ?? throw new KeyNotFoundException($"Team '{player.TeamId}' was not found in room '{room.Id}'.");

        var state = DeserializeState(room.StatePayload);
        playerTeam.Score += 1;
        state.LastClaimedByTeamId = playerTeam.Id;
        state.LastClaimedByNickname = player.Nickname;

        if (playerTeam.Score >= state.TargetScore || state.RemainingPrompts.Count == 0)
        {
            var winner = room.Teams
                .OrderByDescending(t => t.Score)
                .ThenByDescending(t => t.Id == playerTeam.Id)
                .First();

            return Task.FromResult(new TurnTransitionResult(
                RoomStatus.Finished,
                SerializeState(state),
                WinnerTeamId: winner.Id,
                WinnerPlayerId: player.Id));
        }

        state.CurrentRound++;
        state.CurrentPrompt = state.RemainingPrompts[0];
        state.RemainingPrompts.RemoveAt(0);

        return Task.FromResult(new TurnTransitionResult(
            RoomStatus.Active,
            SerializeState(state),
            WinnerTeamId: playerTeam.Id,
            WinnerPlayerId: player.Id));
    }

    private static ScavengerHuntState DeserializeState(string statePayload)
    {
        if (string.IsNullOrWhiteSpace(statePayload) || statePayload == "{}")
        {
            throw new InvalidOperationException("Scavenger Hunt state has not been initialized.");
        }

        return JsonSerializer.Deserialize<ScavengerHuntState>(statePayload, JsonOptions)
            ?? throw new InvalidOperationException("Unable to deserialize Scavenger Hunt state.");
    }

    private static string SerializeState(ScavengerHuntState state) =>
        JsonSerializer.Serialize(state, JsonOptions);

    public sealed class ScavengerHuntState
    {
        public int CurrentRound { get; set; } = 1;
        public int TargetScore { get; set; } = ScavengerStrategy.TargetScore;
        public string CurrentPrompt { get; set; } = string.Empty;
        public List<string> RemainingPrompts { get; set; } = new();
        public Guid? LastClaimedByTeamId { get; set; }
        public string? LastClaimedByNickname { get; set; }
    }
}
