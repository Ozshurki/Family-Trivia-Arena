using System.Text.Json;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Strategies;

/// <summary>
/// Implements the Ticking Bomb game mode: server-authoritative countdown timer (<see cref="ITimeSensitive"/>),
/// answer-streak bomb passing, <see cref="QuestionType.Action"/> family challenges,
/// and first-to-3 flash duels (<see cref="IDuelTriggerable"/>) to steal seconds.
/// </summary>
public sealed class TickingBombStrategy : IGameModeStrategy, ITimeSensitive, IDuelTriggerable
{
    public const int InitialRoundDurationSeconds = 30;
    public const int InitialPassDurationSeconds = 20;
    public const int PassEscalationStepSeconds = 2;
    public const int MinRoundDurationSeconds = 10;
    public const int MinPassRemainingSeconds = 8;
    public const int StreakToPassBomb = 3;
    public const int ActionTaskStreakBonus = 2;
    public const int StandardAnswerPoints = 10;
    public const int ActionAnswerPoints = 15;
    public const int InitialLivesPerTeam = 3;
    public const int DefaultMaxRounds = 5;
    public const int FlashDuelTargetScore = 3;
    public const int DuelStealSeconds = 5;

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly TimeProvider _timeProvider;

    public TickingBombStrategy(TimeProvider? timeProvider = null)
    {
        _timeProvider = timeProvider ?? TimeProvider.System;
    }

    public GameModeType Mode => GameModeType.Bomb;

    public Task<string> InitializeStateAsync(Room room, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);

        var teams = room.Teams.ToList();
        if (teams.Count < 2)
        {
            throw new InvalidOperationException("Ticking Bomb mode requires at least 2 teams.");
        }

        var now = _timeProvider.GetUtcNow();
        var teamStates = teams
            .Select(t => new BombTeamState
            {
                TeamId = t.Id,
                Lives = InitialLivesPerTeam
            })
            .ToList();

        var state = new TickingBombState
        {
            HolderTeamId = teams[0].Id,
            RoundNumber = 1,
            MaxRounds = DefaultMaxRounds,
            CurrentStreak = 0,
            StreakTarget = StreakToPassBomb,
            PassesInRound = 0,
            FlashDuelTargetScore = FlashDuelTargetScore,
            ExpiresAtUtc = now.AddSeconds(InitialRoundDurationSeconds),
            LastEvent = "bomb_started",
            Teams = teamStates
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
        ArgumentNullException.ThrowIfNull(room);
        ArgumentNullException.ThrowIfNull(player);
        ArgumentNullException.ThrowIfNull(question);

        if (room.Status != RoomStatus.Active)
        {
            throw new InvalidOperationException($"Cannot process answer while room status is '{room.Status}'.");
        }

        if (player.TeamId is null)
        {
            throw new InvalidOperationException("Player must belong to a team to defuse or pass the bomb.");
        }

        var state = DeserializeState(room.StatePayload);
        if (player.TeamId.Value != state.HolderTeamId)
        {
            throw new InvalidOperationException("Only a player from the team currently holding the bomb can answer.");
        }

        if (!isCorrect)
        {
            state.CurrentStreak = 0;
            state.LastEvent = "wrong_answer_streak_reset";
            return Task.FromResult(new TurnTransitionResult(
                RoomStatus.Active,
                SerializeState(state)));
        }

        var playerTeam = room.Teams.FirstOrDefault(t => t.Id == player.TeamId.Value)
            ?? throw new KeyNotFoundException($"Team '{player.TeamId}' was not found in room '{room.Id}'.");

        var isBonusChallenge = question.Type is QuestionType.Action or QuestionType.Emoji;
        playerTeam.Score += isBonusChallenge ? ActionAnswerPoints : StandardAnswerPoints;
        state.CurrentStreak += isBonusChallenge ? ActionTaskStreakBonus : 1;

        if (state.CurrentStreak < state.StreakTarget)
        {
            state.LastEvent = isBonusChallenge ? "action_challenge_completed" : "correct_answer_streak_progress";
            return Task.FromResult(new TurnTransitionResult(
                RoomStatus.Active,
                SerializeState(state)));
        }

        // Streak reached target: pass the bomb and reset to an escalating full pass timer.
        var now = _timeProvider.GetUtcNow();
        var nextHolderTeamId = SelectNextActiveTeamId(state, state.HolderTeamId);
        state.HolderTeamId = nextHolderTeamId;
        state.CurrentStreak = 0;
        state.PassesInRound++;

        var passDurationSeconds = Math.Max(
            MinRoundDurationSeconds,
            InitialPassDurationSeconds - (state.PassesInRound - 1) * PassEscalationStepSeconds);
        state.ExpiresAtUtc = now.AddSeconds(passDurationSeconds);

        var activeTeamCount = state.Teams.Count(t => !t.IsEliminated);
        if (state.PassesInRound >= activeTeamCount)
        {
            var opponent = FindDuelOpponent(room, player.Id, nextHolderTeamId);
            if (opponent is not null)
            {
                state.LastEvent = "flash_duel_triggered";
                return Task.FromResult(new TurnTransitionResult(
                    RoomStatus.Duel,
                    SerializeState(state),
                    TriggerDuel: true,
                    Duel: new DuelRequest(
                        ChallengerId: player.Id,
                        OpponentId: opponent.Id,
                        IsChampionDuel: false,
                        Reason: $"flash_duel_first_to_{FlashDuelTargetScore}")));
            }
        }

        state.LastEvent = "bomb_passed";
        return Task.FromResult(new TurnTransitionResult(
            RoomStatus.Active,
            SerializeState(state)));
    }

    public Task<ActionTransitionResult> OnTimerTickAsync(
        Room room,
        DateTimeOffset utcNow,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);

        if (room.Status != RoomStatus.Active)
        {
            return Task.FromResult(new ActionTransitionResult(
                Accepted: false,
                NextStatus: room.Status,
                UpdatedStatePayload: room.StatePayload));
        }

        if (string.IsNullOrWhiteSpace(room.StatePayload) || room.StatePayload == "{}")
        {
            return Task.FromResult(new ActionTransitionResult(
                Accepted: false,
                NextStatus: room.Status,
                UpdatedStatePayload: room.StatePayload));
        }

        var state = DeserializeState(room.StatePayload);
        if (utcNow < state.ExpiresAtUtc)
        {
            return Task.FromResult(new ActionTransitionResult(
                Accepted: false,
                NextStatus: RoomStatus.Active,
                UpdatedStatePayload: room.StatePayload));
        }

        var holderState = state.Teams.FirstOrDefault(t => t.TeamId == state.HolderTeamId);
        if (holderState is null)
        {
            return Task.FromResult(new ActionTransitionResult(
                Accepted: false,
                NextStatus: room.Status,
                UpdatedStatePayload: room.StatePayload));
        }

        holderState.Lives = Math.Max(0, holderState.Lives - 1);
        if (holderState.Lives == 0)
        {
            holderState.IsEliminated = true;
        }

        var survivingTeams = state.Teams.Where(t => !t.IsEliminated).ToList();
        if (survivingTeams.Count <= 1 || state.RoundNumber >= state.MaxRounds)
        {
            var winner = ResolveWinningTeam(room.Teams, state.Teams);
            state.LastEvent = survivingTeams.Count <= 1
                ? "bomb_exploded_last_team_standing"
                : "bomb_exploded_max_rounds";

            return Task.FromResult(new ActionTransitionResult(
                Accepted: true,
                NextStatus: RoomStatus.Finished,
                UpdatedStatePayload: SerializeState(state),
                BroadcastEvent: state.LastEvent,
                WinnerTeamId: winner.Id));
        }

        state.RoundNumber++;
        state.PassesInRound = 0;
        state.CurrentStreak = 0;
        state.HolderTeamId = SelectNextActiveTeamId(state, state.HolderTeamId);

        var nextHolderState = state.Teams.First(t => t.TeamId == state.HolderTeamId);
        var durationSeconds = Math.Max(
            MinRoundDurationSeconds,
            InitialRoundDurationSeconds + nextHolderState.BonusSeconds);
        nextHolderState.BonusSeconds = 0;

        state.ExpiresAtUtc = utcNow.AddSeconds(durationSeconds);
        state.LastEvent = "bomb_exploded_next_round";

        return Task.FromResult(new ActionTransitionResult(
            Accepted: true,
            NextStatus: RoomStatus.Active,
            UpdatedStatePayload: SerializeState(state),
            BroadcastEvent: state.LastEvent));
    }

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

        var loser = winner.Id == challenger.Id ? opponent : challenger;
        var state = DeserializeState(room.StatePayload);

        if (winner.TeamId.HasValue)
        {
            var winnerTeamState = state.Teams.FirstOrDefault(t => t.TeamId == winner.TeamId.Value);
            if (winnerTeamState is not null)
            {
                winnerTeamState.BonusSeconds += DuelStealSeconds;
            }
        }

        if (loser.TeamId.HasValue)
        {
            var loserTeamState = state.Teams.FirstOrDefault(t => t.TeamId == loser.TeamId.Value);
            if (loserTeamState is not null)
            {
                loserTeamState.BonusSeconds -= DuelStealSeconds;
            }
        }

        var now = _timeProvider.GetUtcNow();
        var holderTeamState = state.Teams.FirstOrDefault(t => t.TeamId == state.HolderTeamId);
        var adjustedRemaining = Math.Max(
            MinRoundDurationSeconds,
            InitialRoundDurationSeconds + (holderTeamState?.BonusSeconds ?? 0));
        if (holderTeamState is not null)
        {
            holderTeamState.BonusSeconds = 0;
        }

        state.ExpiresAtUtc = now.AddSeconds(adjustedRemaining);
        state.PassesInRound = 0;
        state.CurrentStreak = 0;
        state.LastEvent = "flash_duel_resolved";

        return Task.FromResult(new TurnTransitionResult(
            RoomStatus.Active,
            SerializeState(state),
            WinnerTeamId: winner.TeamId,
            WinnerPlayerId: winner.Id));
    }

    private static Guid SelectNextActiveTeamId(TickingBombState state, Guid currentTeamId)
    {
        var activeTeams = state.Teams.Where(t => !t.IsEliminated).ToList();
        if (activeTeams.Count == 0)
        {
            return currentTeamId;
        }

        var currentIndex = activeTeams.FindIndex(t => t.TeamId == currentTeamId);
        if (currentIndex < 0)
        {
            return activeTeams[0].TeamId;
        }

        return activeTeams[(currentIndex + 1) % activeTeams.Count].TeamId;
    }

    private static Player? FindDuelOpponent(Room room, Guid challengerId, Guid preferredTeamId)
    {
        var preferred = room.Players.FirstOrDefault(p => p.TeamId == preferredTeamId && p.Id != challengerId);
        if (preferred is not null)
        {
            return preferred;
        }

        var challengerTeamId = room.Players.FirstOrDefault(p => p.Id == challengerId)?.TeamId;
        return room.Players.FirstOrDefault(p => p.Id != challengerId && p.TeamId != challengerTeamId);
    }

    private static Team ResolveWinningTeam(IEnumerable<Team> teams, IReadOnlyCollection<BombTeamState> teamStates)
    {
        var stateLookup = teamStates.ToDictionary(t => t.TeamId);
        return teams
            .OrderByDescending(t => stateLookup.TryGetValue(t.Id, out var s) ? s.Lives : 0)
            .ThenByDescending(t => t.Score)
            .First();
    }

    private static TickingBombState DeserializeState(string statePayload)
    {
        if (string.IsNullOrWhiteSpace(statePayload))
        {
            throw new InvalidOperationException("Ticking Bomb state payload is empty.");
        }

        return JsonSerializer.Deserialize<TickingBombState>(statePayload, JsonOptions)
            ?? throw new InvalidOperationException("Failed to deserialize Ticking Bomb state payload.");
    }

    private static string SerializeState(TickingBombState state) =>
        JsonSerializer.Serialize(state, JsonOptions);

    public sealed class TickingBombState
    {
        public Guid HolderTeamId { get; set; }
        public int RoundNumber { get; set; }
        public int MaxRounds { get; set; }
        public int CurrentStreak { get; set; }
        public int StreakTarget { get; set; }
        public int PassesInRound { get; set; }
        public int FlashDuelTargetScore { get; set; }
        public DateTimeOffset ExpiresAtUtc { get; set; }
        public string LastEvent { get; set; } = string.Empty;
        public List<BombTeamState> Teams { get; set; } = new();
    }

    public sealed class BombTeamState
    {
        public Guid TeamId { get; set; }
        public int Lives { get; set; }
        public int BonusSeconds { get; set; }
        public bool IsEliminated { get; set; }
    }
}
