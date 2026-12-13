using System.Text.Json;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Strategies;

/// <summary>
/// Implements the 2v2 Map Race Action Arena mode: server-authoritative position &amp; ability validation
/// (<see cref="IRealtimePositionSyncable"/>), point timers &amp; relocation (<see cref="ITimeSensitive"/>),
/// Rescue Touch, Double Lock, Final Showdown, optional age-adapted capture challenges,
/// and Champion Intra-Team Duel (<see cref="IChampionDuelable"/>).
/// </summary>
public sealed class MapRaceStrategy :
    IGameModeStrategy,
    IRealtimePositionSyncable,
    ITimeSensitive,
    IChampionDuelable
{
    public const double MapMin = 0.0;
    public const double MapMax = 100.0;
    public const double CaptureRadius = 6.0;
    public const double RescueRadius = 6.0;
    public const double TrapTriggerRadius = 5.0;
    public const int InitialPointDurationSeconds = 25;
    public const int CaptureBonusSeconds = 8;
    public const int AbilityCooldownSeconds = 8;
    public const int FreezeDurationSeconds = 5;
    public const int SlowDurationSeconds = 6;
    public const int ReverseControlsDurationSeconds = 6;
    public const int SpeedBoostDurationSeconds = 6;
    public const int ShieldDurationSeconds = 8;
    public const int GlueTrapDurationSeconds = 12;
    public const int PointCaptureScore = 25;
    public const int FinalShowdownScore = 50;

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly TimeProvider _timeProvider;

    public MapRaceStrategy(TimeProvider? timeProvider = null)
    {
        _timeProvider = timeProvider ?? TimeProvider.System;
    }

    public GameModeType Mode => GameModeType.MapRace;

    public Task<string> InitializeStateAsync(Room room, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);

        var teams = room.Teams.ToList();
        if (teams.Count != 2)
        {
            throw new InvalidOperationException("Map Race (2v2) requires exactly 2 teams.");
        }

        var teamPlayers = teams
            .Select(t => room.Players.Where(p => p.TeamId == t.Id).ToList())
            .ToList();

        if (teamPlayers.Any(list => list.Count != 2))
        {
            throw new InvalidOperationException("Map Race (2v2) requires exactly 2 players per team.");
        }

        var now = _timeProvider.GetUtcNow();
        var settings = ParseSettings(room.SettingsPayload);

        var playersState = new List<MapRacePlayerState>();
        for (var t = 0; t < teams.Count; t++)
        {
            var baseX = t == 0 ? 12.0 : 88.0;
            for (var i = 0; i < teamPlayers[t].Count; i++)
            {
                playersState.Add(new MapRacePlayerState
                {
                    PlayerId = teamPlayers[t][i].Id,
                    TeamId = teams[t].Id,
                    X = baseX,
                    Y = i == 0 ? 35.0 : 65.0
                });
            }
        }

        var points = new List<MapRacePointState>
        {
            // Team 0 points (2 standard + 1 Double Lock)
            new() { Id = "t0_p1", OwnerTeamId = teams[0].Id, X = 25, Y = 20, IsActive = true, ExpiresAtUtc = now.AddSeconds(InitialPointDurationSeconds) },
            new() { Id = "t0_p2", OwnerTeamId = teams[0].Id, X = 35, Y = 80, IsActive = true, ExpiresAtUtc = now.AddSeconds(InitialPointDurationSeconds) },
            new() { Id = "t0_lock", OwnerTeamId = teams[0].Id, X = 42, Y = 50, IsDoubleLock = true, IsActive = true, ExpiresAtUtc = now.AddSeconds(InitialPointDurationSeconds) },

            // Team 1 points (2 standard + 1 Double Lock)
            new() { Id = "t1_p1", OwnerTeamId = teams[1].Id, X = 75, Y = 20, IsActive = true, ExpiresAtUtc = now.AddSeconds(InitialPointDurationSeconds) },
            new() { Id = "t1_p2", OwnerTeamId = teams[1].Id, X = 65, Y = 80, IsActive = true, ExpiresAtUtc = now.AddSeconds(InitialPointDurationSeconds) },
            new() { Id = "t1_lock", OwnerTeamId = teams[1].Id, X = 58, Y = 50, IsDoubleLock = true, IsActive = true, ExpiresAtUtc = now.AddSeconds(InitialPointDurationSeconds) },

            // Central Final Showdown point (inactive until one team clears all its points)
            new() { Id = "final_showdown", OwnerTeamId = null, X = 50, Y = 50, IsFinalShowdown = true, IsActive = false }
        };

        var state = new MapRaceState
        {
            EnableAgeCaptureChallenges = settings.EnableAgeCaptureChallenges,
            FinalShowdownUnlocked = false,
            Players = playersState,
            Points = points,
            LastEvent = "map_race_started"
        };

        return Task.FromResult(SerializeState(state));
    }

    public Task<ActionTransitionResult> ProcessPositionUpdateAsync(
        Room room,
        PlayerPosition position,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);
        ArgumentNullException.ThrowIfNull(position);

        if (room.Status != RoomStatus.Active)
        {
            return Task.FromResult(new ActionTransitionResult(
                false,
                room.Status,
                room.StatePayload,
                "position_rejected_room_not_active"));
        }

        var state = DeserializeState(room.StatePayload);
        var playerState = state.Players.FirstOrDefault(p => p.PlayerId == position.PlayerId);
        if (playerState is null)
        {
            return Task.FromResult(new ActionTransitionResult(false, room.Status, room.StatePayload, "player_not_in_map"));
        }

        var now = position.TimestampUtc == default ? _timeProvider.GetUtcNow() : position.TimestampUtc;
        if (playerState.FrozenUntilUtc.HasValue && playerState.FrozenUntilUtc.Value > now)
        {
            return Task.FromResult(new ActionTransitionResult(
                false,
                room.Status,
                room.StatePayload,
                "movement_blocked_frozen"));
        }

        playerState.X = Math.Clamp(position.X, MapMin, MapMax);
        playerState.Y = Math.Clamp(position.Y, MapMin, MapMax);

        string broadcastEvent = "position_updated";

        // 1. Rescue Touch: unfreeze teammate if within RescueRadius.
        var frozenTeammate = state.Players.FirstOrDefault(p =>
            p.TeamId == playerState.TeamId &&
            p.PlayerId != playerState.PlayerId &&
            p.FrozenUntilUtc.HasValue &&
            p.FrozenUntilUtc.Value > now &&
            Distance(playerState.X, playerState.Y, p.X, p.Y) <= RescueRadius);

        if (frozenTeammate is not null)
        {
            frozenTeammate.FrozenUntilUtc = null;
            broadcastEvent = "rescue_touch_unfroze_teammate";
        }

        // 2. Glue Trap check: enemy trap triggers slow unless shielded.
        var triggeredTrap = state.Traps.FirstOrDefault(t =>
            t.OwnerTeamId != playerState.TeamId &&
            t.ExpiresAtUtc > now &&
            Distance(playerState.X, playerState.Y, t.X, t.Y) <= TrapTriggerRadius);

        if (triggeredTrap is not null)
        {
            state.Traps.Remove(triggeredTrap);
            if (HasActiveShield(playerState, now))
            {
                playerState.ShieldUntilUtc = null;
                broadcastEvent = "trap_blocked_by_shield";
            }
            else
            {
                playerState.SlowedUntilUtc = now.AddSeconds(SlowDurationSeconds);
                broadcastEvent = "glue_trap_triggered";
            }
        }

        // 3. Point capture / Double Lock / Final Showdown check.
        var capturablePoint = FindCapturablePoint(state, playerState, now);
        if (capturablePoint is not null)
        {
            if (state.EnableAgeCaptureChallenges && !capturablePoint.ChallengeCompleted)
            {
                capturablePoint.PendingChallengePlayerId = playerState.PlayerId;
                state.LastEvent = "age_capture_challenge_required";
                return Task.FromResult(new ActionTransitionResult(
                    true,
                    RoomStatus.Active,
                    SerializeState(state),
                    "age_capture_challenge_required"));
            }

            var (nextStatus, captureEvent, winnerTeamId) = CompletePointCapture(room, state, capturablePoint, playerState.TeamId, now);
            state.LastEvent = captureEvent;

            return Task.FromResult(new ActionTransitionResult(
                true,
                nextStatus,
                SerializeState(state),
                captureEvent,
                WinnerTeamId: winnerTeamId));
        }

        state.LastEvent = broadcastEvent;
        return Task.FromResult(new ActionTransitionResult(
            true,
            RoomStatus.Active,
            SerializeState(state),
            broadcastEvent));
    }

    public Task<ActionTransitionResult> ProcessAbilityAsync(
        Room room,
        AbilityAction action,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);
        ArgumentNullException.ThrowIfNull(action);

        if (room.Status != RoomStatus.Active)
        {
            return Task.FromResult(new ActionTransitionResult(
                false,
                room.Status,
                room.StatePayload,
                "ability_rejected_room_not_active"));
        }

        var state = DeserializeState(room.StatePayload);
        var source = state.Players.FirstOrDefault(p => p.PlayerId == action.SourcePlayerId);
        if (source is null)
        {
            return Task.FromResult(new ActionTransitionResult(false, room.Status, room.StatePayload, "source_player_not_found"));
        }

        var now = _timeProvider.GetUtcNow();
        if (source.FrozenUntilUtc.HasValue && source.FrozenUntilUtc.Value > now)
        {
            return Task.FromResult(new ActionTransitionResult(false, room.Status, room.StatePayload, "ability_blocked_frozen"));
        }

        if (source.AbilityCooldownUntilUtc.HasValue && source.AbilityCooldownUntilUtc.Value > now)
        {
            return Task.FromResult(new ActionTransitionResult(false, room.Status, room.StatePayload, "ability_on_cooldown"));
        }

        if (!TryParseAbility(action.AbilityType, out var ability))
        {
            return Task.FromResult(new ActionTransitionResult(false, room.Status, room.StatePayload, "unknown_ability"));
        }

        string eventName;
        switch (ability)
        {
            case MapRaceAbilityType.SpeedBoost:
                source.SpeedBoostUntilUtc = now.AddSeconds(SpeedBoostDurationSeconds);
                eventName = "ability_speed_boost";
                break;

            case MapRaceAbilityType.Shield:
                source.ShieldUntilUtc = now.AddSeconds(ShieldDurationSeconds);
                eventName = "ability_shield";
                break;

            case MapRaceAbilityType.GlueTrap:
                var trapX = Math.Clamp(action.TargetX ?? source.X, MapMin, MapMax);
                var trapY = Math.Clamp(action.TargetY ?? source.Y, MapMin, MapMax);
                state.Traps.Add(new MapRaceTrapState
                {
                    Id = Guid.NewGuid().ToString("N"),
                    OwnerTeamId = source.TeamId,
                    X = trapX,
                    Y = trapY,
                    ExpiresAtUtc = now.AddSeconds(GlueTrapDurationSeconds)
                });
                eventName = "ability_glue_trap_placed";
                break;

            default:
                var target = action.TargetPlayerId.HasValue
                    ? state.Players.FirstOrDefault(p => p.PlayerId == action.TargetPlayerId.Value)
                    : null;

                if (target is null || target.TeamId == source.TeamId)
                {
                    return Task.FromResult(new ActionTransitionResult(false, room.Status, room.StatePayload, "invalid_ability_target"));
                }

                if (HasActiveShield(target, now))
                {
                    target.ShieldUntilUtc = null;
                    source.AbilityCooldownUntilUtc = now.AddSeconds(AbilityCooldownSeconds);
                    state.LastEvent = "ability_blocked_by_shield";
                    return Task.FromResult(new ActionTransitionResult(
                        true,
                        RoomStatus.Active,
                        SerializeState(state),
                        "ability_blocked_by_shield"));
                }

                eventName = ApplyTargetedDebuff(source, target, ability, now);
                break;
        }

        source.AbilityCooldownUntilUtc = now.AddSeconds(AbilityCooldownSeconds);
        state.LastEvent = eventName;

        return Task.FromResult(new ActionTransitionResult(
            true,
            RoomStatus.Active,
            SerializeState(state),
            eventName));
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
            throw new InvalidOperationException("Player must belong to a team to complete capture challenges.");
        }

        var state = DeserializeState(room.StatePayload);
        var pendingPoint = state.Points.FirstOrDefault(p => p.PendingChallengePlayerId == player.Id && !p.IsCaptured);
        if (pendingPoint is null)
        {
            return Task.FromResult(new TurnTransitionResult(
                RoomStatus.Active,
                SerializeState(state)));
        }

        if (!isCorrect)
        {
            pendingPoint.PendingChallengePlayerId = null;
            state.LastEvent = "capture_challenge_failed";
            return Task.FromResult(new TurnTransitionResult(
                RoomStatus.Active,
                SerializeState(state)));
        }

        pendingPoint.ChallengeCompleted = true;
        pendingPoint.PendingChallengePlayerId = null;

        var now = _timeProvider.GetUtcNow();
        var (nextStatus, captureEvent, winnerTeamId) = CompletePointCapture(room, state, pendingPoint, player.TeamId.Value, now);
        state.LastEvent = captureEvent;

        return Task.FromResult(new TurnTransitionResult(
            nextStatus,
            SerializeState(state),
            TriggerDuel: nextStatus == RoomStatus.ChampionDuel,
            Duel: nextStatus == RoomStatus.ChampionDuel && state.ChampionDuelChallengerId.HasValue
                ? new DuelRequest(
                    state.ChampionDuelChallengerId.Value,
                    state.ChampionDuelOpponentId,
                    IsChampionDuel: true,
                    Reason: "champion_intra_team_duel")
                : null,
            WinnerTeamId: winnerTeamId));
    }

    public Task<ActionTransitionResult> OnTimerTickAsync(
        Room room,
        DateTimeOffset utcNow,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);

        if (room.Status != RoomStatus.Active)
        {
            return Task.FromResult(new ActionTransitionResult(false, room.Status, room.StatePayload));
        }

        var state = DeserializeState(room.StatePayload);
        var changed = false;

        // Remove expired traps.
        var removedTraps = state.Traps.RemoveAll(t => t.ExpiresAtUtc <= utcNow);
        if (removedTraps > 0)
        {
            changed = true;
        }

        // Relocate expired uncaptured team points to a new map position.
        var relocatedAny = false;
        foreach (var point in state.Points.Where(p =>
                     p.IsActive &&
                     !p.IsCaptured &&
                     !p.IsFinalShowdown &&
                     p.ExpiresAtUtc.HasValue &&
                     p.ExpiresAtUtc.Value <= utcNow))
        {
            point.RelocationCount++;
            point.X = 15.0 + ((point.X + 27.0 * point.RelocationCount) % 70.0);
            point.Y = 15.0 + ((point.Y + 33.0 * point.RelocationCount) % 70.0);
            point.ExpiresAtUtc = utcNow.AddSeconds(InitialPointDurationSeconds);
            point.PendingChallengePlayerId = null;
            relocatedAny = true;
            changed = true;
        }

        if (!changed)
        {
            return Task.FromResult(new ActionTransitionResult(false, room.Status, room.StatePayload));
        }

        var eventName = relocatedAny ? "target_point_relocated" : "expired_traps_cleared";
        state.LastEvent = eventName;

        return Task.FromResult(new ActionTransitionResult(
            true,
            RoomStatus.Active,
            SerializeState(state),
            eventName));
    }

    public Task<TurnTransitionResult> StartChampionDuelAsync(
        Room room,
        Team winningTeam,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);
        ArgumentNullException.ThrowIfNull(winningTeam);

        var teammates = room.Players.Where(p => p.TeamId == winningTeam.Id).ToList();
        if (teammates.Count < 2)
        {
            throw new InvalidOperationException("Champion Intra-Team Duel requires at least 2 players on the winning team.");
        }

        var state = DeserializeState(room.StatePayload);
        state.PendingChampionTeamId = winningTeam.Id;
        state.ChampionDuelChallengerId = teammates[0].Id;
        state.ChampionDuelOpponentId = teammates[1].Id;
        state.LastEvent = "champion_duel_started";

        return Task.FromResult(new TurnTransitionResult(
            RoomStatus.ChampionDuel,
            SerializeState(state),
            TriggerDuel: true,
            Duel: new DuelRequest(
                teammates[0].Id,
                teammates[1].Id,
                IsChampionDuel: true,
                Reason: "champion_intra_team_duel"),
            WinnerTeamId: winningTeam.Id));
    }

    public Task<TurnTransitionResult> ResolveChampionDuelAsync(
        Room room,
        Player winner,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);
        ArgumentNullException.ThrowIfNull(winner);

        if (room.Status != RoomStatus.ChampionDuel)
        {
            throw new InvalidOperationException($"Cannot resolve Champion Duel while room status is '{room.Status}'.");
        }

        var state = DeserializeState(room.StatePayload);
        if (state.PendingChampionTeamId.HasValue && winner.TeamId != state.PendingChampionTeamId.Value)
        {
            throw new InvalidOperationException("Champion Duel winner must belong to the winning team.");
        }

        state.LastEvent = "champion_crowned";
        return Task.FromResult(new TurnTransitionResult(
            RoomStatus.Finished,
            SerializeState(state),
            WinnerTeamId: winner.TeamId ?? state.PendingChampionTeamId,
            WinnerPlayerId: winner.Id));
    }

    private static (RoomStatus NextStatus, string EventName, Guid? WinnerTeamId) CompletePointCapture(
        Room room,
        MapRaceState state,
        MapRacePointState point,
        Guid capturingTeamId,
        DateTimeOffset now)
    {
        point.IsCaptured = true;
        point.IsActive = false;

        var team = room.Teams.FirstOrDefault(t => t.Id == capturingTeamId);
        if (team is not null)
        {
            team.Score += point.IsFinalShowdown ? FinalShowdownScore : PointCaptureScore;
        }

        if (point.IsFinalShowdown)
        {
            var teammates = room.Players.Where(p => p.TeamId == capturingTeamId).ToList();
            state.PendingChampionTeamId = capturingTeamId;
            if (teammates.Count >= 2)
            {
                state.ChampionDuelChallengerId = teammates[0].Id;
                state.ChampionDuelOpponentId = teammates[1].Id;
            }

            return (RoomStatus.ChampionDuel, "final_showdown_captured_champion_duel_started", capturingTeamId);
        }

        // Extend remaining uncaptured team points' timers.
        foreach (var remaining in state.Points.Where(p =>
                     p.OwnerTeamId == capturingTeamId &&
                     p.IsActive &&
                     !p.IsCaptured &&
                     p.ExpiresAtUtc.HasValue))
        {
            remaining.ExpiresAtUtc = remaining.ExpiresAtUtc!.Value.AddSeconds(CaptureBonusSeconds);
        }

        // Unlock Final Showdown once all of the team's points are captured.
        var allTeamPointsCaptured = state.Points
            .Where(p => p.OwnerTeamId == capturingTeamId && !p.IsFinalShowdown)
            .All(p => p.IsCaptured);

        if (allTeamPointsCaptured && !state.FinalShowdownUnlocked)
        {
            state.FinalShowdownUnlocked = true;
            var finalPoint = state.Points.First(p => p.IsFinalShowdown);
            finalPoint.IsActive = true;
            finalPoint.ExpiresAtUtc = now.AddSeconds(InitialPointDurationSeconds);
            return (RoomStatus.Active, "final_showdown_unlocked", capturingTeamId);
        }

        return (RoomStatus.Active, point.IsDoubleLock ? "double_lock_point_captured" : "point_captured", capturingTeamId);
    }

    private static MapRacePointState? FindCapturablePoint(
        MapRaceState state,
        MapRacePlayerState playerState,
        DateTimeOffset now)
    {
        foreach (var point in state.Points.Where(p => p.IsActive && !p.IsCaptured))
        {
            var isEligibleTeam = point.IsFinalShowdown || point.OwnerTeamId == playerState.TeamId;
            if (!isEligibleTeam)
            {
                continue;
            }

            if (point.IsDoubleLock)
            {
                var bothTeammatesOnPoint = state.Players
                    .Where(p => p.TeamId == playerState.TeamId && (!p.FrozenUntilUtc.HasValue || p.FrozenUntilUtc.Value <= now))
                    .Count(p => Distance(p.X, p.Y, point.X, point.Y) <= CaptureRadius) >= 2;

                if (bothTeammatesOnPoint)
                {
                    return point;
                }
            }
            else if (Distance(playerState.X, playerState.Y, point.X, point.Y) <= CaptureRadius)
            {
                return point;
            }
        }

        return null;
    }

    private static string ApplyTargetedDebuff(
        MapRacePlayerState source,
        MapRacePlayerState target,
        MapRaceAbilityType ability,
        DateTimeOffset now)
    {
        switch (ability)
        {
            case MapRaceAbilityType.Freeze:
                target.FrozenUntilUtc = now.AddSeconds(FreezeDurationSeconds);
                return "ability_freeze";

            case MapRaceAbilityType.Slow:
                target.SlowedUntilUtc = now.AddSeconds(SlowDurationSeconds);
                return "ability_slow";

            case MapRaceAbilityType.ReverseControls:
                target.ReversedUntilUtc = now.AddSeconds(ReverseControlsDurationSeconds);
                return "ability_reverse_controls";

            case MapRaceAbilityType.Swap:
                (source.X, target.X) = (target.X, source.X);
                (source.Y, target.Y) = (target.Y, source.Y);
                return "ability_swap";

            default:
                return "ability_applied";
        }
    }

    private static bool TryParseAbility(string? rawAbility, out MapRaceAbilityType ability)
    {
        ability = default;
        if (string.IsNullOrWhiteSpace(rawAbility))
        {
            return false;
        }

        var normalized = rawAbility.Trim().ToLowerInvariant().Replace("_", "").Replace(" ", "");
        switch (normalized)
        {
            case "speedboost":
                ability = MapRaceAbilityType.SpeedBoost;
                return true;
            case "shield":
                ability = MapRaceAbilityType.Shield;
                return true;
            case "freeze":
                ability = MapRaceAbilityType.Freeze;
                return true;
            case "slow":
                ability = MapRaceAbilityType.Slow;
                return true;
            case "reversecontrols":
                ability = MapRaceAbilityType.ReverseControls;
                return true;
            case "gluetrap":
                ability = MapRaceAbilityType.GlueTrap;
                return true;
            case "swap":
                ability = MapRaceAbilityType.Swap;
                return true;
            default:
                return false;
        }
    }

    private static bool HasActiveShield(MapRacePlayerState player, DateTimeOffset now) =>
        player.ShieldUntilUtc.HasValue && player.ShieldUntilUtc.Value > now;

    private static double Distance(double x1, double y1, double x2, double y2) =>
        Math.Sqrt(Math.Pow(x1 - x2, 2) + Math.Pow(y1 - y2, 2));

    private static RoomSettings ParseSettings(string? settingsPayload)
    {
        if (string.IsNullOrWhiteSpace(settingsPayload) || settingsPayload == "{}")
        {
            return new RoomSettings();
        }

        return JsonSerializer.Deserialize<RoomSettings>(settingsPayload, JsonOptions) ?? new RoomSettings();
    }

    private static MapRaceState DeserializeState(string statePayload)
    {
        if (string.IsNullOrWhiteSpace(statePayload) || statePayload == "{}")
        {
            throw new InvalidOperationException("Map Race state has not been initialized.");
        }

        return JsonSerializer.Deserialize<MapRaceState>(statePayload, JsonOptions)
            ?? throw new InvalidOperationException("Unable to deserialize Map Race state.");
    }

    private static string SerializeState(MapRaceState state) =>
        JsonSerializer.Serialize(state, JsonOptions);

    public sealed class MapRaceState
    {
        public bool EnableAgeCaptureChallenges { get; set; }
        public bool FinalShowdownUnlocked { get; set; }
        public Guid? PendingChampionTeamId { get; set; }
        public Guid? ChampionDuelChallengerId { get; set; }
        public Guid? ChampionDuelOpponentId { get; set; }
        public string? LastEvent { get; set; }
        public List<MapRacePlayerState> Players { get; set; } = new();
        public List<MapRacePointState> Points { get; set; } = new();
        public List<MapRaceTrapState> Traps { get; set; } = new();
    }

    public sealed class MapRacePlayerState
    {
        public Guid PlayerId { get; set; }
        public Guid TeamId { get; set; }
        public double X { get; set; }
        public double Y { get; set; }
        public DateTimeOffset? FrozenUntilUtc { get; set; }
        public DateTimeOffset? SlowedUntilUtc { get; set; }
        public DateTimeOffset? ReversedUntilUtc { get; set; }
        public DateTimeOffset? SpeedBoostUntilUtc { get; set; }
        public DateTimeOffset? ShieldUntilUtc { get; set; }
        public DateTimeOffset? AbilityCooldownUntilUtc { get; set; }
    }

    public sealed class MapRacePointState
    {
        public string Id { get; set; } = string.Empty;
        public Guid? OwnerTeamId { get; set; }
        public double X { get; set; }
        public double Y { get; set; }
        public bool IsDoubleLock { get; set; }
        public bool IsFinalShowdown { get; set; }
        public bool IsActive { get; set; }
        public bool IsCaptured { get; set; }
        public bool ChallengeCompleted { get; set; }
        public Guid? PendingChallengePlayerId { get; set; }
        public int RelocationCount { get; set; }
        public DateTimeOffset? ExpiresAtUtc { get; set; }
    }

    public sealed class MapRaceTrapState
    {
        public string Id { get; set; } = string.Empty;
        public Guid OwnerTeamId { get; set; }
        public double X { get; set; }
        public double Y { get; set; }
        public DateTimeOffset ExpiresAtUtc { get; set; }
    }
}

public enum MapRaceAbilityType
{
    SpeedBoost,
    Shield,
    Freeze,
    Slow,
    ReverseControls,
    GlueTrap,
    Swap
}
