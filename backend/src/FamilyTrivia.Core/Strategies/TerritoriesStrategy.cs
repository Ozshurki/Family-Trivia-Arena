using System.Text.Json;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Strategies;

/// <summary>
/// Implements the Territories game mode: grid capture, bonus tiles, 1v1 duels on contested tiles,
/// and temporary post-duel tile shields.
/// </summary>
public sealed class TerritoriesStrategy : IGameModeStrategy, IDuelTriggerable, ITileTargetable
{
    public const int GridColumns = 4;
    public const int BoardSize = 16;
    public const int StandardTilePoints = 10;
    public const int BonusTilePoints = 20;
    public const int BlockedCaptureFallbackPoints = 5;
    public static readonly TimeSpan DefaultShieldDuration = TimeSpan.FromSeconds(30);
    public static readonly TimeSpan TileCooldownDuration = TimeSpan.FromSeconds(5);

    private static readonly int[] CornerIndices = [0, 15, 3, 12];
    private static readonly HashSet<int> BonusIndices = [5, 6, 9, 10];
    private static readonly int[][] WinningLines =
    [
        // Rows
        [0, 1, 2, 3],
        [4, 5, 6, 7],
        [8, 9, 10, 11],
        [12, 13, 14, 15],
        // Columns
        [0, 4, 8, 12],
        [1, 5, 9, 13],
        [2, 6, 10, 14],
        [3, 7, 11, 15],
        // Diagonals
        [0, 5, 10, 15],
        [3, 6, 9, 12]
    ];
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly TimeProvider _timeProvider;

    public TerritoriesStrategy(TimeProvider? timeProvider = null)
    {
        _timeProvider = timeProvider ?? TimeProvider.System;
    }

    public GameModeType Mode => GameModeType.Territories;

    public Task<string> InitializeStateAsync(Room room, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);

        var teams = room.Teams.ToList();
        if (teams.Count < 2)
        {
            throw new InvalidOperationException("Territories mode requires at least 2 teams.");
        }

        var tiles = Enumerable.Range(0, BoardSize)
            .Select(index => new TerritoryTileState
            {
                Index = index,
                IsBonus = BonusIndices.Contains(index)
            })
            .ToList();

        for (var i = 0; i < teams.Count && i < CornerIndices.Length; i++)
        {
            var tile = tiles[CornerIndices[i]];
            tile.OwnerTeamId = teams[i].Id;
            teams[i].Score = StandardTilePoints;
        }

        var state = new TerritoriesBoardState
        {
            GridColumns = GridColumns,
            Tiles = tiles,
            TurnNumber = 1
        };

        return Task.FromResult(JsonSerializer.Serialize(state, JsonOptions));
    }

    public void SelectTargetTile(Room room, Guid playerId, int tileIndex)
    {
        ArgumentNullException.ThrowIfNull(room);

        if (tileIndex < 0 || tileIndex >= BoardSize)
        {
            throw new ArgumentOutOfRangeException(nameof(tileIndex), $"Tile index must be between 0 and {BoardSize - 1}.");
        }

        var state = DeserializeState(room.StatePayload);
        state.PendingPlayerTargets[playerId] = tileIndex;
        room.StatePayload = SerializeState(state);
    }

    public Task<TurnTransitionResult> ProcessAnswerAsync(
        Room room,
        Player player,
        Question question,
        bool isCorrect,
        string? selectedOption,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);
        ArgumentNullException.ThrowIfNull(player);
        ArgumentNullException.ThrowIfNull(question);

        if (room.Status != RoomStatus.Active)
        {
            throw new InvalidOperationException($"Cannot process answer while room status is '{room.Status}'.");
        }

        if (player.TeamId is null)
        {
            throw new InvalidOperationException("Player must belong to a team to capture territories.");
        }

        var state = DeserializeState(room.StatePayload);
        state.TurnNumber++;
        var now = _timeProvider.GetUtcNow();
        int? targetTileIndex = state.PendingPlayerTargets.Remove(player.Id, out var targeted) ? targeted : null;

        if (!isCorrect)
        {
            if (targetTileIndex.HasValue)
            {
                state.TileCooldowns[BuildCooldownKey(player.TeamId.Value, targetTileIndex.Value)] =
                    now.Add(TileCooldownDuration);
            }

            return Task.FromResult(new TurnTransitionResult(
                RoomStatus.Active,
                SerializeState(state)));
        }

        var playerTeam = room.Teams.FirstOrDefault(t => t.Id == player.TeamId.Value)
            ?? throw new KeyNotFoundException($"Team '{player.TeamId}' was not found in room '{room.Id}'.");

        if (targetTileIndex.HasValue)
        {
            var cooldownKey = BuildCooldownKey(playerTeam.Id, targetTileIndex.Value);
            if (state.TileCooldowns.TryGetValue(cooldownKey, out var cooldownUntil))
            {
                if (cooldownUntil > now)
                {
                    throw new InvalidOperationException("Selected tile is currently on cooldown for this team.");
                }

                state.TileCooldowns.Remove(cooldownKey);
            }

            var explicitTile = state.Tiles[targetTileIndex.Value];
            if (explicitTile.OwnerTeamId is null)
            {
                explicitTile.OwnerTeamId = playerTeam.Id;
                playerTeam.Score += explicitTile.IsBonus ? BonusTilePoints : StandardTilePoints;

                var (nextStatus, winnerId) = EvaluateBoardCompletion(room, state, playerTeam.Id);
                return Task.FromResult(new TurnTransitionResult(
                    nextStatus,
                    SerializeState(state),
                    WinnerTeamId: winnerId));
            }

            if (explicitTile.OwnerTeamId != playerTeam.Id)
            {
                if (explicitTile.ShieldUntilUtc.HasValue && explicitTile.ShieldUntilUtc.Value > now)
                {
                    playerTeam.Score += BlockedCaptureFallbackPoints;
                    return Task.FromResult(new TurnTransitionResult(
                        RoomStatus.Active,
                        SerializeState(state),
                        WinnerTeamId: playerTeam.Id));
                }

                return StartOrResolveContestedCapture(room, state, explicitTile, player, playerTeam, now);
            }
        }

        var neutralTile = SelectNeutralTargetTile(state.Tiles, playerTeam.Id);
        if (neutralTile is not null)
        {
            neutralTile.OwnerTeamId = playerTeam.Id;
            playerTeam.Score += neutralTile.IsBonus ? BonusTilePoints : StandardTilePoints;

            var (nextStatus, winnerId) = EvaluateBoardCompletion(room, state, playerTeam.Id);
            return Task.FromResult(new TurnTransitionResult(
                nextStatus,
                SerializeState(state),
                WinnerTeamId: winnerId));
        }

        var contestedTile = SelectContestedEnemyTile(state.Tiles, playerTeam.Id, now);
        if (contestedTile is null)
        {
            // All enemy tiles currently have an active shield; award small fallback points to keep flow moving.
            playerTeam.Score += BlockedCaptureFallbackPoints;
            return Task.FromResult(new TurnTransitionResult(
                RoomStatus.Active,
                SerializeState(state),
                WinnerTeamId: playerTeam.Id));
        }

        return StartOrResolveContestedCapture(room, state, contestedTile, player, playerTeam, now);
    }

    private static Task<TurnTransitionResult> StartOrResolveContestedCapture(
        Room room,
        TerritoriesBoardState state,
        TerritoryTileState contestedTile,
        Player player,
        Team playerTeam,
        DateTimeOffset now)
    {
        var opponent = room.Players.FirstOrDefault(p => p.TeamId == contestedTile.OwnerTeamId);
        if (opponent is null)
        {
            // Enemy team has no active players to duel; capture directly and apply shield.
            contestedTile.OwnerTeamId = playerTeam.Id;
            contestedTile.ShieldUntilUtc = now.Add(DefaultShieldDuration);
            playerTeam.Score += contestedTile.IsBonus ? BonusTilePoints : StandardTilePoints;

            var (status, winnerId) = EvaluateBoardCompletion(room, state, playerTeam.Id);
            return Task.FromResult(new TurnTransitionResult(
                status,
                SerializeState(state),
                WinnerTeamId: winnerId));
        }

        state.PendingDuelTileIndex = contestedTile.Index;
        state.PendingChallengerId = player.Id;
        state.PendingOpponentId = opponent.Id;

        return Task.FromResult(new TurnTransitionResult(
            RoomStatus.Duel,
            SerializeState(state),
            TriggerDuel: true,
            Duel: new DuelRequest(
                player.Id,
                opponent.Id,
                IsChampionDuel: false,
                Reason: $"duel_tile_{contestedTile.Index}")));
    }

    private static string BuildCooldownKey(Guid teamId, int tileIndex) => $"{teamId}:{tileIndex}";

    public Task<TurnTransitionResult> ResolveDuelAsync(
        Room room,
        Player challenger,
        Player opponent,
        Player winner,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);
        ArgumentNullException.ThrowIfNull(challenger);
        ArgumentNullException.ThrowIfNull(opponent);
        ArgumentNullException.ThrowIfNull(winner);

        if (room.Status != RoomStatus.Duel)
        {
            throw new InvalidOperationException($"Cannot resolve duel while room status is '{room.Status}'.");
        }

        if (winner.Id != challenger.Id && winner.Id != opponent.Id)
        {
            throw new InvalidOperationException("Duel winner must be either the challenger or the opponent.");
        }

        var state = DeserializeState(room.StatePayload);
        if (state.PendingDuelTileIndex is null)
        {
            throw new InvalidOperationException("No pending duel tile exists in the current room state.");
        }

        var tile = state.Tiles.FirstOrDefault(t => t.Index == state.PendingDuelTileIndex.Value)
            ?? throw new InvalidOperationException($"Tile index '{state.PendingDuelTileIndex}' was not found.");

        var now = _timeProvider.GetUtcNow();
        var points = tile.IsBonus ? BonusTilePoints : StandardTilePoints;

        if (winner.Id == challenger.Id && challenger.TeamId is not null)
        {
            tile.OwnerTeamId = challenger.TeamId.Value;
            var challengerTeam = room.Teams.FirstOrDefault(t => t.Id == challenger.TeamId.Value);
            if (challengerTeam is not null)
            {
                challengerTeam.Score += points;
            }
        }
        else if (opponent.TeamId is not null)
        {
            var defenderTeam = room.Teams.FirstOrDefault(t => t.Id == opponent.TeamId.Value);
            if (defenderTeam is not null)
            {
                defenderTeam.Score += points / 2;
            }
        }

        // Apply temporary shield after duel resolution regardless of who won.
        tile.ShieldUntilUtc = now.Add(DefaultShieldDuration);
        state.PendingDuelTileIndex = null;
        state.PendingChallengerId = null;
        state.PendingOpponentId = null;

        var (nextStatus, winnerTeamId) = EvaluateBoardCompletion(room, state, winner.TeamId ?? playerTeamIdFallback(challenger, opponent));

        return Task.FromResult(new TurnTransitionResult(
            nextStatus,
            SerializeState(state),
            WinnerTeamId: winnerTeamId,
            WinnerPlayerId: winner.Id));
    }

    private static TerritoryTileState? SelectNeutralTargetTile(IReadOnlyList<TerritoryTileState> tiles, Guid teamId)
    {
        var ownedIndices = tiles
            .Where(t => t.OwnerTeamId == teamId)
            .Select(t => t.Index)
            .ToHashSet();

        var adjacentNeutral = tiles
            .Where(t => t.OwnerTeamId is null && ownedIndices.Any(owned => AreAdjacent(owned, t.Index)))
            .OrderByDescending(t => t.IsBonus)
            .ThenBy(t => t.Index)
            .FirstOrDefault();

        if (adjacentNeutral is not null)
        {
            return adjacentNeutral;
        }

        return tiles
            .Where(t => t.OwnerTeamId is null)
            .OrderByDescending(t => t.IsBonus)
            .ThenBy(t => t.Index)
            .FirstOrDefault();
    }

    private static TerritoryTileState? SelectContestedEnemyTile(
        IReadOnlyList<TerritoryTileState> tiles,
        Guid teamId,
        DateTimeOffset now)
    {
        var ownedIndices = tiles
            .Where(t => t.OwnerTeamId == teamId)
            .Select(t => t.Index)
            .ToHashSet();

        bool IsUnshieldedEnemy(TerritoryTileState tile) =>
            tile.OwnerTeamId is not null &&
            tile.OwnerTeamId != teamId &&
            (tile.ShieldUntilUtc is null || tile.ShieldUntilUtc <= now);

        var adjacentEnemy = tiles
            .Where(t => IsUnshieldedEnemy(t) && ownedIndices.Any(owned => AreAdjacent(owned, t.Index)))
            .OrderByDescending(t => t.IsBonus)
            .ThenBy(t => t.Index)
            .FirstOrDefault();

        return adjacentEnemy ?? tiles
            .Where(IsUnshieldedEnemy)
            .OrderByDescending(t => t.IsBonus)
            .ThenBy(t => t.Index)
            .FirstOrDefault();
    }

    private static bool AreAdjacent(int firstIndex, int secondIndex)
    {
        var row1 = firstIndex / GridColumns;
        var col1 = firstIndex % GridColumns;
        var row2 = secondIndex / GridColumns;
        var col2 = secondIndex % GridColumns;
        return Math.Abs(row1 - row2) + Math.Abs(col1 - col2) == 1;
    }

    private static (RoomStatus Status, Guid? WinnerTeamId) EvaluateBoardCompletion(
        Room room,
        TerritoriesBoardState state,
        Guid actingTeamId)
    {
        var winningLine = FindWinningLine(state.Tiles, actingTeamId);
        if (winningLine is not null)
        {
            state.WinningLineIndices = winningLine;
            return (RoomStatus.Finished, actingTeamId);
        }

        if (IsBoardCompletelyCaptured(state.Tiles) || AllTilesOwnedBySingleTeam(state.Tiles))
        {
            var winner = ResolveLeadingTeam(room.Teams, state.Tiles, actingTeamId);
            return (RoomStatus.Finished, winner.Id);
        }

        return (RoomStatus.Active, actingTeamId);
    }

    private static int[]? FindWinningLine(IReadOnlyList<TerritoryTileState> tiles, Guid teamId)
    {
        foreach (var line in WinningLines)
        {
            if (line.All(index => tiles[index].OwnerTeamId == teamId))
            {
                return line;
            }
        }
        return null;
    }

    private static Guid playerTeamIdFallback(Player challenger, Player opponent) =>
        challenger.TeamId ?? opponent.TeamId ?? Guid.Empty;

    private static bool IsBoardCompletelyCaptured(IReadOnlyList<TerritoryTileState> tiles) =>
        tiles.All(t => t.OwnerTeamId is not null);

    private static bool AllTilesOwnedBySingleTeam(IReadOnlyList<TerritoryTileState> tiles)
    {
        var owners = tiles
            .Where(t => t.OwnerTeamId is not null)
            .Select(t => t.OwnerTeamId!.Value)
            .Distinct()
            .ToList();

        return owners.Count == 1 && tiles.All(t => t.OwnerTeamId is not null);
    }

    private static Team ResolveLeadingTeam(
        IEnumerable<Team> teams,
        IReadOnlyList<TerritoryTileState> tiles,
        Guid? fallbackTeamId)
    {
        return teams
            .OrderByDescending(t => tiles.Count(tile => tile.OwnerTeamId == t.Id))
            .ThenByDescending(t => t.Score)
            .ThenByDescending(t => t.Id == fallbackTeamId)
            .First();
    }

    private static TerritoriesBoardState DeserializeState(string statePayload)
    {
        if (string.IsNullOrWhiteSpace(statePayload) || statePayload == "{}")
        {
            throw new InvalidOperationException("Territories board state has not been initialized.");
        }

        return JsonSerializer.Deserialize<TerritoriesBoardState>(statePayload, JsonOptions)
            ?? throw new InvalidOperationException("Unable to deserialize Territories board state.");
    }

    private static string SerializeState(TerritoriesBoardState state) =>
        JsonSerializer.Serialize(state, JsonOptions);

    public sealed class TerritoriesBoardState
    {
        public int GridColumns { get; set; } = TerritoriesStrategy.GridColumns;
        public List<TerritoryTileState> Tiles { get; set; } = new();
        public int TurnNumber { get; set; }
        public int? PendingDuelTileIndex { get; set; }
        public Guid? PendingChallengerId { get; set; }
        public Guid? PendingOpponentId { get; set; }
        public Dictionary<string, DateTimeOffset> TileCooldowns { get; set; } = new();
        public Dictionary<Guid, int> PendingPlayerTargets { get; set; } = new();
        public int[]? WinningLineIndices { get; set; }
    }

    public sealed class TerritoryTileState
    {
        public int Index { get; set; }
        public Guid? OwnerTeamId { get; set; }
        public bool IsBonus { get; set; }
        public DateTimeOffset? ShieldUntilUtc { get; set; }
    }
}
