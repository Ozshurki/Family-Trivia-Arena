using System.Text.Json;
using FamilyTrivia.Core.DTOs;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Models;
using FamilyTrivia.Core.Services;
using FamilyTrivia.Core.Strategies;
using FamilyTrivia.Tests.TestDoubles;

namespace FamilyTrivia.Tests.Strategies;

public sealed class MapRaceStrategyTests
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private sealed class TestTimeProvider : TimeProvider
    {
        private DateTimeOffset _utcNow;

        public TestTimeProvider(DateTimeOffset initialUtcNow)
        {
            _utcNow = initialUtcNow;
        }

        public override DateTimeOffset GetUtcNow() => _utcNow;

        public void Advance(TimeSpan delta) => _utcNow = _utcNow.Add(delta);
    }

    private static (
        Room Room,
        Team TeamA,
        Team TeamB,
        Player A1,
        Player A2,
        Player B1,
        Player B2,
        Question Question) Create2v2Room(bool enableAgeCaptureChallenges = false)
    {
        var roomId = Guid.NewGuid();
        var teamA = new Team { Id = Guid.NewGuid(), RoomId = roomId, Name = "כחולים", Color = "#38bdf8" };
        var teamB = new Team { Id = Guid.NewGuid(), RoomId = roomId, Name = "אדומים", Color = "#f43f5e" };

        var a1 = new Player { Id = Guid.NewGuid(), RoomId = roomId, TeamId = teamA.Id, Nickname = "אופק", AgeGroup = AgeGroupType.Kids, IsHost = true };
        var a2 = new Player { Id = Guid.NewGuid(), RoomId = roomId, TeamId = teamA.Id, Nickname = "תמר", AgeGroup = AgeGroupType.Teens };
        var b1 = new Player { Id = Guid.NewGuid(), RoomId = roomId, TeamId = teamB.Id, Nickname = "גיא", AgeGroup = AgeGroupType.Adults };
        var b2 = new Player { Id = Guid.NewGuid(), RoomId = roomId, TeamId = teamB.Id, Nickname = "רונה", AgeGroup = AgeGroupType.Kids };

        var room = new Room
        {
            Id = roomId,
            Code = "2244",
            GameMode = GameModeType.MapRace,
            Status = RoomStatus.Active,
            SettingsPayload = JsonSerializer.Serialize(new RoomSettings(enableAgeCaptureChallenges), JsonOptions),
            Teams = new List<Team> { teamA, teamB },
            Players = new List<Player> { a1, a2, b1, b2 }
        };

        var question = new Question
        {
            Id = Guid.NewGuid(),
            AgeGroup = AgeGroupType.Kids,
            Type = QuestionType.Emoji,
            Prompt = "מה זה 🦁?",
            Options = new[] { "אריה", "נמר", "דוב", "זאב" },
            CorrectAnswer = "אריה"
        };

        return (room, teamA, teamB, a1, a2, b1, b2, question);
    }

    [Fact]
    public async Task InitializeStateAsync_Creates2v2PlayersPointsAndInactiveFinalShowdown()
    {
        var (room, teamA, teamB, _, _, _, _, _) = Create2v2Room();
        var now = new DateTimeOffset(2026, 12, 13, 15, 0, 0, TimeSpan.Zero);
        var strategy = new MapRaceStrategy(new TestTimeProvider(now));

        var json = await strategy.InitializeStateAsync(room);
        var state = JsonSerializer.Deserialize<MapRaceStrategy.MapRaceState>(json, JsonOptions)!;

        Assert.Equal(4, state.Players.Count);
        Assert.Equal(3, state.Points.Count(p => p.OwnerTeamId == teamA.Id));
        Assert.Equal(3, state.Points.Count(p => p.OwnerTeamId == teamB.Id));
        Assert.Single(state.Points, p => p.IsDoubleLock && p.OwnerTeamId == teamA.Id);
        Assert.Single(state.Points, p => p.IsFinalShowdown && !p.IsActive);
        Assert.False(state.FinalShowdownUnlocked);
    }

    [Fact]
    public async Task InitializeStateAsync_WhenNot2v2_ThrowsInvalidOperationException()
    {
        var (room, _, _, _, _, _, b2, _) = Create2v2Room();
        room.Players.Remove(b2);
        var strategy = new MapRaceStrategy();

        await Assert.ThrowsAsync<InvalidOperationException>(() => strategy.InitializeStateAsync(room));
    }

    [Fact]
    public async Task ProcessPositionUpdateAsync_CapturesStandardPointAndExtendsRemainingTimers()
    {
        var (room, teamA, _, a1, _, _, _, _) = Create2v2Room();
        var now = new DateTimeOffset(2026, 12, 13, 15, 0, 0, TimeSpan.Zero);
        var strategy = new MapRaceStrategy(new TestTimeProvider(now));
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var result = await strategy.ProcessPositionUpdateAsync(
            room,
            new PlayerPosition(a1.Id, 25, 20, now));

        Assert.True(result.Accepted);
        Assert.Equal("point_captured", result.BroadcastEvent);
        Assert.Equal(MapRaceStrategy.PointCaptureScore, teamA.Score);

        var state = JsonSerializer.Deserialize<MapRaceStrategy.MapRaceState>(result.UpdatedStatePayload, JsonOptions)!;
        Assert.True(state.Points.Single(p => p.Id == "t0_p1").IsCaptured);

        var remainingPoint = state.Points.Single(p => p.Id == "t0_p2");
        Assert.Equal(
            now.AddSeconds(MapRaceStrategy.InitialPointDurationSeconds + MapRaceStrategy.CaptureBonusSeconds),
            remainingPoint.ExpiresAtUtc);
    }

    [Fact]
    public async Task ProcessPositionUpdateAsync_DoubleLock_RequiresBothTeammates()
    {
        var (room, _, _, a1, a2, _, _, _) = Create2v2Room();
        var now = new DateTimeOffset(2026, 12, 13, 15, 0, 0, TimeSpan.Zero);
        var strategy = new MapRaceStrategy(new TestTimeProvider(now));
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var firstPlayer = await strategy.ProcessPositionUpdateAsync(room, new PlayerPosition(a1.Id, 42, 50, now));
        room.StatePayload = firstPlayer.UpdatedStatePayload;
        Assert.Equal("position_updated", firstPlayer.BroadcastEvent);

        var secondPlayer = await strategy.ProcessPositionUpdateAsync(room, new PlayerPosition(a2.Id, 43, 50, now));
        Assert.Equal("double_lock_point_captured", secondPlayer.BroadcastEvent);
    }

    [Fact]
    public async Task ProcessPositionUpdateAsync_FinalShowdown_TriggersChampionDuelAndResolvesWinner()
    {
        var (room, teamA, _, a1, a2, _, _, _) = Create2v2Room();
        var now = new DateTimeOffset(2026, 12, 13, 15, 0, 0, TimeSpan.Zero);
        var strategy = new MapRaceStrategy(new TestTimeProvider(now));
        room.StatePayload = await strategy.InitializeStateAsync(room);

        // Capture t0_p1, t0_p2, and t0_lock.
        var r1 = await strategy.ProcessPositionUpdateAsync(room, new PlayerPosition(a1.Id, 25, 20, now));
        room.StatePayload = r1.UpdatedStatePayload;

        var r2 = await strategy.ProcessPositionUpdateAsync(room, new PlayerPosition(a1.Id, 35, 80, now));
        room.StatePayload = r2.UpdatedStatePayload;

        var r3a = await strategy.ProcessPositionUpdateAsync(room, new PlayerPosition(a1.Id, 42, 50, now));
        room.StatePayload = r3a.UpdatedStatePayload;
        var r3b = await strategy.ProcessPositionUpdateAsync(room, new PlayerPosition(a2.Id, 42, 50, now));
        room.StatePayload = r3b.UpdatedStatePayload;

        Assert.Equal("final_showdown_unlocked", r3b.BroadcastEvent);

        var captureFinal = await strategy.ProcessPositionUpdateAsync(room, new PlayerPosition(a1.Id, 50, 50, now));
        Assert.Equal(RoomStatus.ChampionDuel, captureFinal.NextStatus);
        Assert.Equal(teamA.Id, captureFinal.WinnerTeamId);

        room.Status = captureFinal.NextStatus;
        room.StatePayload = captureFinal.UpdatedStatePayload;

        var championResult = await strategy.ResolveChampionDuelAsync(room, a2);
        Assert.Equal(RoomStatus.Finished, championResult.NextStatus);
        Assert.Equal(teamA.Id, championResult.WinnerTeamId);
        Assert.Equal(a2.Id, championResult.WinnerPlayerId);
    }

    [Fact]
    public async Task ProcessAbilityAsync_FreezeBlocksMovement_AndRescueTouchUnfreezesTeammate()
    {
        var (room, _, _, a1, a2, b1, _, _) = Create2v2Room();
        var now = new DateTimeOffset(2026, 12, 13, 15, 0, 0, TimeSpan.Zero);
        var strategy = new MapRaceStrategy(new TestTimeProvider(now));
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var freeze = await strategy.ProcessAbilityAsync(room, new AbilityAction(b1.Id, a1.Id, "Freeze"));
        Assert.True(freeze.Accepted);
        Assert.Equal("ability_freeze", freeze.BroadcastEvent);
        room.StatePayload = freeze.UpdatedStatePayload;

        // Frozen player cannot move.
        var blockedMove = await strategy.ProcessPositionUpdateAsync(room, new PlayerPosition(a1.Id, 25, 20, now.AddSeconds(1)));
        Assert.False(blockedMove.Accepted);
        Assert.Equal("movement_blocked_frozen", blockedMove.BroadcastEvent);

        // Teammate a2 moves to a1's position (12, 35) to perform Rescue Touch.
        var rescue = await strategy.ProcessPositionUpdateAsync(room, new PlayerPosition(a2.Id, 13, 35, now.AddSeconds(2)));
        Assert.True(rescue.Accepted);
        Assert.Equal("rescue_touch_unfroze_teammate", rescue.BroadcastEvent);
        room.StatePayload = rescue.UpdatedStatePayload;

        // Now a1 can move again.
        var resumedMove = await strategy.ProcessPositionUpdateAsync(room, new PlayerPosition(a1.Id, 20, 35, now.AddSeconds(3)));
        Assert.True(resumedMove.Accepted);
    }

    [Fact]
    public async Task ProcessAbilityAsync_ShieldBlocksTargetedDebuff_AndConsumesShield()
    {
        var (room, _, _, a1, _, b1, _, _) = Create2v2Room();
        var now = new DateTimeOffset(2026, 12, 13, 15, 0, 0, TimeSpan.Zero);
        var strategy = new MapRaceStrategy(new TestTimeProvider(now));
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var shield = await strategy.ProcessAbilityAsync(room, new AbilityAction(a1.Id, null, "Shield"));
        room.StatePayload = shield.UpdatedStatePayload;

        var blockedSlow = await strategy.ProcessAbilityAsync(room, new AbilityAction(b1.Id, a1.Id, "Slow"));
        Assert.True(blockedSlow.Accepted);
        Assert.Equal("ability_blocked_by_shield", blockedSlow.BroadcastEvent);

        var state = JsonSerializer.Deserialize<MapRaceStrategy.MapRaceState>(blockedSlow.UpdatedStatePayload, JsonOptions)!;
        var a1State = state.Players.Single(p => p.PlayerId == a1.Id);
        Assert.Null(a1State.ShieldUntilUtc);
        Assert.Null(a1State.SlowedUntilUtc);
    }

    [Fact]
    public async Task ProcessAbilityAsync_ReverseControlsSwapAndGlueTrap_WorkAsExpected()
    {
        var (room, _, _, a1, _, b1, b2, _) = Create2v2Room();
        var now = new DateTimeOffset(2026, 12, 13, 15, 0, 0, TimeSpan.Zero);
        var timeProvider = new TestTimeProvider(now);
        var strategy = new MapRaceStrategy(timeProvider);
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var reverse = await strategy.ProcessAbilityAsync(room, new AbilityAction(a1.Id, b1.Id, "ReverseControls"));
        Assert.Equal("ability_reverse_controls", reverse.BroadcastEvent);
        room.StatePayload = reverse.UpdatedStatePayload;

        var trap = await strategy.ProcessAbilityAsync(room, new AbilityAction(b2.Id, null, "GlueTrap", TargetX: 30, TargetY: 30));
        Assert.Equal("ability_glue_trap_placed", trap.BroadcastEvent);
        room.StatePayload = trap.UpdatedStatePayload;

        // a1 steps onto the enemy GlueTrap at (30, 30) and gets slowed.
        var stepped = await strategy.ProcessPositionUpdateAsync(room, new PlayerPosition(a1.Id, 30, 30, now.AddSeconds(1)));
        Assert.Equal("glue_trap_triggered", stepped.BroadcastEvent);
        room.StatePayload = stepped.UpdatedStatePayload;

        timeProvider.Advance(TimeSpan.FromSeconds(MapRaceStrategy.AbilityCooldownSeconds + 1));
        var swap = await strategy.ProcessAbilityAsync(room, new AbilityAction(a1.Id, b1.Id, "Swap"));
        Assert.Equal("ability_swap", swap.BroadcastEvent);

        var state = JsonSerializer.Deserialize<MapRaceStrategy.MapRaceState>(swap.UpdatedStatePayload, JsonOptions)!;
        var a1State = state.Players.Single(p => p.PlayerId == a1.Id);
        var b1State = state.Players.Single(p => p.PlayerId == b1.Id);
        Assert.Equal(88, a1State.X);
        Assert.Equal(30, b1State.X);
    }

    [Fact]
    public async Task OnTimerTickAsync_ExpiredPointRelocatesToNewCoordinates()
    {
        var (room, _, _, _, _, _, _, _) = Create2v2Room();
        var now = new DateTimeOffset(2026, 12, 13, 15, 0, 0, TimeSpan.Zero);
        var strategy = new MapRaceStrategy(new TestTimeProvider(now));
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var tick = await strategy.OnTimerTickAsync(room, now.AddSeconds(MapRaceStrategy.InitialPointDurationSeconds + 1));

        Assert.True(tick.Accepted);
        Assert.Equal("target_point_relocated", tick.BroadcastEvent);

        var state = JsonSerializer.Deserialize<MapRaceStrategy.MapRaceState>(tick.UpdatedStatePayload, JsonOptions)!;
        Assert.All(state.Points.Where(p => !p.IsFinalShowdown), p => Assert.Equal(1, p.RelocationCount));
    }

    [Fact]
    public async Task ProcessPositionUpdateAsync_WithAgeCaptureChallengesEnabled_RequiresCorrectAnswer()
    {
        var (room, teamA, _, a1, _, _, _, question) = Create2v2Room(enableAgeCaptureChallenges: true);
        var now = new DateTimeOffset(2026, 12, 13, 15, 0, 0, TimeSpan.Zero);
        var strategy = new MapRaceStrategy(new TestTimeProvider(now));
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var arrive = await strategy.ProcessPositionUpdateAsync(room, new PlayerPosition(a1.Id, 25, 20, now));
        Assert.Equal("age_capture_challenge_required", arrive.BroadcastEvent);
        Assert.Equal(0, teamA.Score);
        room.StatePayload = arrive.UpdatedStatePayload;

        var answer = await strategy.ProcessAnswerAsync(room, a1, question, true, question.CorrectAnswer);
        Assert.Equal(RoomStatus.Active, answer.NextStatus);
        Assert.Equal(MapRaceStrategy.PointCaptureScore, teamA.Score);

        var state = JsonSerializer.Deserialize<MapRaceStrategy.MapRaceState>(answer.UpdatedStatePayload, JsonOptions)!;
        Assert.True(state.Points.Single(p => p.Id == "t0_p1").IsCaptured);
    }

    [Fact]
    public async Task AbilityEvaluator_ThrowsKeyNotFound_ForUnknownSourceOrTargetPlayer()
    {
        var (room, _, _, a1, _, _, _, _) = Create2v2Room();
        var strategy = new MapRaceStrategy();
        room.StatePayload = await strategy.InitializeStateAsync(room);
        var evaluator = new AbilityEvaluator();

        await Assert.ThrowsAsync<KeyNotFoundException>(() =>
            evaluator.EvaluatePositionAsync(strategy, room, new PlayerPosition(Guid.NewGuid(), 10, 10, DateTimeOffset.UtcNow)));

        await Assert.ThrowsAsync<KeyNotFoundException>(() =>
            evaluator.EvaluateAbilityAsync(strategy, room, new AbilityAction(a1.Id, Guid.NewGuid(), "Freeze")));
    }

    [Fact]
    public async Task GameOrchestrator_MapRaceFlow_IntegratesPositionAbilityTimerAndChampionDuel()
    {
        var (room, teamA, _, a1, a2, b1, _, question) = Create2v2Room();
        room.Status = RoomStatus.Lobby;
        var now = new DateTimeOffset(2026, 12, 13, 15, 0, 0, TimeSpan.Zero);
        var timeProvider = new TestTimeProvider(now);

        var roomRepo = new FakeRoomRepository();
        await roomRepo.CreateAsync(room);
        var questionRepo = new FakeQuestionRepository();
        questionRepo.Questions.Add(question);
        var realtime = new FakeRealtimeSync();

        var orchestrator = new GameOrchestrator(
            roomRepo,
            questionRepo,
            new IGameModeStrategy[] { new MapRaceStrategy(timeProvider) },
            new QuestionDispatcher(questionRepo, realtime),
            new AnswerEvaluator(),
            new AbilityEvaluator(),
            new StateBroadcaster(realtime));

        await orchestrator.StartGameAsync(room.Id);

        var abilityResult = await orchestrator.ProcessAbilityAsync(room.Id, new AbilityAction(a1.Id, b1.Id, "Slow"));
        Assert.True(abilityResult.Accepted);

        var moveResult = await orchestrator.ProcessPositionUpdateAsync(room.Id, new PlayerPosition(a1.Id, 25, 20, now));
        Assert.True(moveResult.Accepted);
        Assert.Equal("point_captured", moveResult.BroadcastEvent);

        var championStart = await orchestrator.StartChampionDuelAsync(room.Id, teamA.Id);
        Assert.Equal(RoomStatus.ChampionDuel, championStart.NextStatus);

        var championResolve = await orchestrator.ResolveChampionDuelAsync(room.Id, new ResolveChampionDuelRequest(a2.Id));
        Assert.Equal(RoomStatus.Finished, championResolve.NextStatus);
        Assert.Equal(a2.Id, championResolve.WinnerPlayerId);
    }
}
