using System.Text.Json;
using FamilyTrivia.Core.DTOs;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Strategies;

/// <summary>
/// Implements the Memory Arena game mode: configurable grid sizes (16/24/36),
/// randomized card pairs per match, parallel team play, and winner by most matched pairs.
/// </summary>
public sealed class MemoryStrategy : IGameModeStrategy, IMemoryMatchable
{
    public const int DefaultGridSize = 24;
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private static readonly string[] SymbolPool =
    [
        "🦁", "🦊", "🐼", "🐯", "🐸", "🐙",
        "🦋", "🐝", "🐬", "🦄", "🦖", "🐧",
        "🍓", "🍉", "🍕", "🚀", "⚽", "🎸",
        "🌈", "⭐", "🔥", "💎", "👑", "🎈"
    ];

    public GameModeType Mode => GameModeType.Memory;

    public Task<string> InitializeStateAsync(Room room, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);

        if (room.Teams.Count < 2)
        {
            throw new InvalidOperationException("Memory mode requires at least 2 teams.");
        }

        var settings = ParseSettings(room.SettingsPayload);
        var gridSize = NormalizeGridSize(settings.MemoryGridSize);
        var columns = gridSize == 36 ? 6 : 4;
        var pairCount = gridSize / 2;

        var pool = SymbolPool.ToArray();
        Random.Shared.Shuffle(pool);
        var chosenSymbols = pool.Take(pairCount).ToArray();

        var deck = chosenSymbols
            .SelectMany(symbol => new[] { symbol, symbol })
            .ToArray();
        Random.Shared.Shuffle(deck);

        var cards = deck
            .Select((symbol, index) => new MemoryCardState
            {
                Index = index,
                Symbol = symbol,
                IsMatched = false,
                MatchedByTeamId = null
            })
            .ToList();

        var state = new MemoryBoardState
        {
            GridSize = gridSize,
            GridColumns = columns,
            TotalPairs = pairCount,
            MatchedPairs = 0,
            Cards = cards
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

    public Task<MemoryFlipPairResponse> FlipPairAsync(
        Room room,
        Player player,
        int firstIndex,
        int secondIndex,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);
        ArgumentNullException.ThrowIfNull(player);

        if (room.Status != RoomStatus.Active)
        {
            throw new InvalidOperationException($"Cannot flip cards while room status is '{room.Status}'.");
        }

        if (player.TeamId is null)
        {
            throw new InvalidOperationException("Player must belong to a team to play Memory.");
        }

        var state = DeserializeState(room.StatePayload);
        if (firstIndex == secondIndex ||
            firstIndex < 0 || firstIndex >= state.Cards.Count ||
            secondIndex < 0 || secondIndex >= state.Cards.Count)
        {
            throw new ArgumentOutOfRangeException(nameof(firstIndex), "Invalid card indices selected.");
        }

        var firstCard = state.Cards[firstIndex];
        var secondCard = state.Cards[secondIndex];

        if (firstCard.IsMatched || secondCard.IsMatched)
        {
            return Task.FromResult(new MemoryFlipPairResponse(
                Matched: false,
                new TurnTransitionResult(RoomStatus.Active, SerializeState(state))));
        }

        var playerTeam = room.Teams.FirstOrDefault(t => t.Id == player.TeamId.Value)
            ?? throw new KeyNotFoundException($"Team '{player.TeamId}' was not found in room '{room.Id}'.");

        var isMatch = string.Equals(firstCard.Symbol, secondCard.Symbol, StringComparison.Ordinal);
        if (!isMatch)
        {
            return Task.FromResult(new MemoryFlipPairResponse(
                Matched: false,
                new TurnTransitionResult(RoomStatus.Active, SerializeState(state))));
        }

        firstCard.IsMatched = true;
        firstCard.MatchedByTeamId = playerTeam.Id;
        secondCard.IsMatched = true;
        secondCard.MatchedByTeamId = playerTeam.Id;
        state.MatchedPairs++;
        playerTeam.Score += 1;

        var allMatched = state.Cards.All(c => c.IsMatched);
        if (allMatched)
        {
            var winner = room.Teams
                .OrderByDescending(t => t.Score)
                .ThenByDescending(t => t.Id == playerTeam.Id)
                .First();

            return Task.FromResult(new MemoryFlipPairResponse(
                Matched: true,
                new TurnTransitionResult(
                    RoomStatus.Finished,
                    SerializeState(state),
                    WinnerTeamId: winner.Id)));
        }

        return Task.FromResult(new MemoryFlipPairResponse(
            Matched: true,
            new TurnTransitionResult(
                RoomStatus.Active,
                SerializeState(state),
                WinnerTeamId: playerTeam.Id)));
    }

    public static int NormalizeGridSize(int size) => size switch
    {
        16 => 16,
        36 => 36,
        _ => DefaultGridSize
    };

    private static RoomSettings ParseSettings(string? settingsPayload)
    {
        if (string.IsNullOrWhiteSpace(settingsPayload) || settingsPayload == "{}")
        {
            return new RoomSettings();
        }

        return JsonSerializer.Deserialize<RoomSettings>(settingsPayload, JsonOptions) ?? new RoomSettings();
    }

    private static MemoryBoardState DeserializeState(string statePayload)
    {
        if (string.IsNullOrWhiteSpace(statePayload) || statePayload == "{}")
        {
            throw new InvalidOperationException("Memory board state has not been initialized.");
        }

        return JsonSerializer.Deserialize<MemoryBoardState>(statePayload, JsonOptions)
            ?? throw new InvalidOperationException("Unable to deserialize Memory board state.");
    }

    private static string SerializeState(MemoryBoardState state) =>
        JsonSerializer.Serialize(state, JsonOptions);

    public sealed class MemoryBoardState
    {
        public int GridSize { get; set; } = DefaultGridSize;
        public int GridColumns { get; set; } = 4;
        public int TotalPairs { get; set; }
        public int MatchedPairs { get; set; }
        public List<MemoryCardState> Cards { get; set; } = new();
    }

    public sealed class MemoryCardState
    {
        public int Index { get; set; }
        public string Symbol { get; set; } = string.Empty;
        public bool IsMatched { get; set; }
        public Guid? MatchedByTeamId { get; set; }
    }
}
