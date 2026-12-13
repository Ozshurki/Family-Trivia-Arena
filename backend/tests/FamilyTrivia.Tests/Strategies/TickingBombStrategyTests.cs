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

public sealed class TickingBombStrategyTests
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

    private static (Room Room, Team TeamA, Team TeamB, Player PlayerA, Player PlayerB, Question TextQuestion, Question ActionQuestion) CreateTestRoom()
    {
        var roomId = Guid.NewGuid();
        var teamA = new Team { Id = Guid.NewGuid(), RoomId = roomId, Name = "כחולים", Color = "#38bdf8" };
        var teamB = new Team { Id = Guid.NewGuid(), RoomId = roomId, Name = "אדומים", Color = "#f43f5e" };
        var playerA = new Player
        {
            Id = Guid.NewGuid(),
            RoomId = roomId,
            TeamId = teamA.Id,
            Nickname = "דני",
            AgeGroup = AgeGroupType.Kids,
            IsHost = true
        };
        var playerB = new Player
        {
            Id = Guid.NewGuid(),
            RoomId = roomId,
            TeamId = teamB.Id,
            Nickname = "מאיה",
            AgeGroup = AgeGroupType.Teens
        };

        var room = new Room
        {
            Id = roomId,
            Code = "7788",
            GameMode = GameModeType.Bomb,
            Status = RoomStatus.Active,
            Teams = new List<Team> { teamA, teamB },
            Players = new List<Player> { playerA, playerB }
        };

        var textQuestion = new Question
        {
            Id = Guid.NewGuid(),
            AgeGroup = AgeGroupType.Kids,
            Type = QuestionType.Text,
            Prompt = "מה צבע השמיים ביום בהיר?",
            Options = new[] { "כחול", "ירוק", "סגול", "שחור" },
            CorrectAnswer = "כחול"
        };

        var actionQuestion = new Question
        {
            Id = Guid.NewGuid(),
            AgeGroup = AgeGroupType.Kids,
            Type = QuestionType.Action,
            Prompt = "חכה כמו צפרדע תוך 5 שניות!",
            Options = new[] { "בוצע", "לא בוצע" },
            CorrectAnswer = "בוצע"
        };

        return (room, teamA, teamB, playerA, playerB, textQuestion, actionQuestion);
    }

    [Fact]
    public async Task InitializeStateAsync_SetsInitialHolderLivesAndExpiry()
    {
        var (room, teamA, teamB, _, _, _, _) = CreateTestRoom();
        var now = new DateTimeOffset(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);
        var strategy = new TickingBombStrategy(new TestTimeProvider(now));

        var json = await strategy.InitializeStateAsync(room);
        var state = JsonSerializer.Deserialize<TickingBombStrategy.TickingBombState>(json, JsonOptions)!;

        Assert.Equal(teamA.Id, state.HolderTeamId);
        Assert.Equal(1, state.RoundNumber);
        Assert.Equal(0, state.CurrentStreak);
        Assert.Equal(TickingBombStrategy.StreakToPassBomb, state.StreakTarget);
        Assert.Equal(now.AddSeconds(TickingBombStrategy.InitialRoundDurationSeconds), state.ExpiresAtUtc);
        Assert.Equal(2, state.Teams.Count);
        Assert.All(state.Teams, t => Assert.Equal(TickingBombStrategy.InitialLivesPerTeam, t.Lives));
        Assert.Contains(state.Teams, t => t.TeamId == teamB.Id);
    }

    [Fact]
    public async Task ProcessAnswerAsync_WrongAnswer_ResetsStreakAndKeepsHolder()
    {
        var (room, teamA, _, playerA, _, textQuestion, _) = CreateTestRoom();
        var timeProvider = new TestTimeProvider(new DateTimeOffset(2026, 12, 13, 12, 0, 0, TimeSpan.Zero));
        var strategy = new TickingBombStrategy(timeProvider);
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var first = await strategy.ProcessAnswerAsync(room, playerA, textQuestion, isCorrect: true, "כחול");
        room.StatePayload = first.UpdatedStatePayload;

        var wrong = await strategy.ProcessAnswerAsync(room, playerA, textQuestion, isCorrect: false, "ירוק");
        var state = JsonSerializer.Deserialize<TickingBombStrategy.TickingBombState>(wrong.UpdatedStatePayload, JsonOptions)!;

        Assert.Equal(RoomStatus.Active, wrong.NextStatus);
        Assert.Equal(teamA.Id, state.HolderTeamId);
        Assert.Equal(0, state.CurrentStreak);
        Assert.Equal("wrong_answer_streak_reset", state.LastEvent);
    }

    [Fact]
    public async Task ProcessAnswerAsync_ThreeCorrectAnswers_PassesBombToNextTeam()
    {
        var (room, teamA, teamB, playerA, _, textQuestion, _) = CreateTestRoom();
        var timeProvider = new TestTimeProvider(new DateTimeOffset(2026, 12, 13, 12, 0, 0, TimeSpan.Zero));
        var strategy = new TickingBombStrategy(timeProvider);
        room.StatePayload = await strategy.InitializeStateAsync(room);

        for (var i = 0; i < 2; i++)
        {
            var step = await strategy.ProcessAnswerAsync(room, playerA, textQuestion, isCorrect: true, "כחול");
            room.StatePayload = step.UpdatedStatePayload;
        }

        var passResult = await strategy.ProcessAnswerAsync(room, playerA, textQuestion, isCorrect: true, "כחול");
        var state = JsonSerializer.Deserialize<TickingBombStrategy.TickingBombState>(passResult.UpdatedStatePayload, JsonOptions)!;

        Assert.Equal(RoomStatus.Active, passResult.NextStatus);
        Assert.False(passResult.TriggerDuel);
        Assert.Equal(teamB.Id, state.HolderTeamId);
        Assert.Equal(0, state.CurrentStreak);
        Assert.Equal(1, state.PassesInRound);
        Assert.Equal(3 * TickingBombStrategy.StandardAnswerPoints, teamA.Score);
    }

    [Fact]
    public async Task ProcessAnswerAsync_ActionQuestion_GrantsDoubleStreakAndBonusPoints()
    {
        var (room, teamA, teamB, playerA, _, textQuestion, actionQuestion) = CreateTestRoom();
        var timeProvider = new TestTimeProvider(new DateTimeOffset(2026, 12, 13, 12, 0, 0, TimeSpan.Zero));
        var strategy = new TickingBombStrategy(timeProvider);
        room.StatePayload = await strategy.InitializeStateAsync(room);

        // 1 action question (+2 streak) + 1 standard question (+1 streak) => passes bomb
        var actionStep = await strategy.ProcessAnswerAsync(room, playerA, actionQuestion, isCorrect: true, "בוצע");
        var afterAction = JsonSerializer.Deserialize<TickingBombStrategy.TickingBombState>(actionStep.UpdatedStatePayload, JsonOptions)!;
        Assert.Equal(TickingBombStrategy.ActionTaskStreakBonus, afterAction.CurrentStreak);
        Assert.Equal(TickingBombStrategy.ActionAnswerPoints, teamA.Score);

        room.StatePayload = actionStep.UpdatedStatePayload;
        var secondStep = await strategy.ProcessAnswerAsync(room, playerA, textQuestion, isCorrect: true, "כחול");
        var afterSecond = JsonSerializer.Deserialize<TickingBombStrategy.TickingBombState>(secondStep.UpdatedStatePayload, JsonOptions)!;

        Assert.Equal(teamB.Id, afterSecond.HolderTeamId);
        Assert.Equal(TickingBombStrategy.ActionAnswerPoints + TickingBombStrategy.StandardAnswerPoints, teamA.Score);
    }

    [Fact]
    public async Task ProcessAnswerAsync_FullRoundOfPasses_TriggersFlashDuel()
    {
        var (room, _, _, playerA, playerB, textQuestion, actionQuestion) = CreateTestRoom();
        var timeProvider = new TestTimeProvider(new DateTimeOffset(2026, 12, 13, 12, 0, 0, TimeSpan.Zero));
        var strategy = new TickingBombStrategy(timeProvider);
        room.StatePayload = await strategy.InitializeStateAsync(room);

        // Team A passes bomb to Team B
        room.StatePayload = (await strategy.ProcessAnswerAsync(room, playerA, actionQuestion, isCorrect: true, "בוצע")).UpdatedStatePayload;
        room.StatePayload = (await strategy.ProcessAnswerAsync(room, playerA, textQuestion, isCorrect: true, "כחול")).UpdatedStatePayload;

        // Team B completes its pass => full round completed => flash duel triggered
        room.StatePayload = (await strategy.ProcessAnswerAsync(room, playerB, actionQuestion, isCorrect: true, "בוצע")).UpdatedStatePayload;
        var duelTrigger = await strategy.ProcessAnswerAsync(room, playerB, textQuestion, isCorrect: true, "כחול");

        Assert.Equal(RoomStatus.Duel, duelTrigger.NextStatus);
        Assert.True(duelTrigger.TriggerDuel);
        Assert.NotNull(duelTrigger.Duel);
        Assert.Equal(playerB.Id, duelTrigger.Duel!.ChallengerId);
        Assert.Equal(playerA.Id, duelTrigger.Duel.OpponentId);
        Assert.False(duelTrigger.Duel.IsChampionDuel);
    }

    [Fact]
    public async Task OnTimerTickAsync_BeforeExpiry_ReturnsAcceptedFalse()
    {
        var (room, _, _, _, _, _, _) = CreateTestRoom();
        var start = new DateTimeOffset(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);
        var strategy = new TickingBombStrategy(new TestTimeProvider(start));
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var tick = await strategy.OnTimerTickAsync(room, start.AddSeconds(10));

        Assert.False(tick.Accepted);
        Assert.Equal(RoomStatus.Active, tick.NextStatus);
    }

    [Fact]
    public async Task OnTimerTickAsync_WhenExpired_ExplodesBombReducesLivesAndStartsNextRound()
    {
        var (room, teamA, teamB, _, _, _, _) = CreateTestRoom();
        var start = new DateTimeOffset(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);
        var strategy = new TickingBombStrategy(new TestTimeProvider(start));
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var tick = await strategy.OnTimerTickAsync(room, start.AddSeconds(TickingBombStrategy.InitialRoundDurationSeconds));
        var state = JsonSerializer.Deserialize<TickingBombStrategy.TickingBombState>(tick.UpdatedStatePayload, JsonOptions)!;

        Assert.True(tick.Accepted);
        Assert.Equal(RoomStatus.Active, tick.NextStatus);
        Assert.Equal("bomb_exploded_next_round", tick.BroadcastEvent);
        Assert.Equal(2, state.RoundNumber);
        Assert.Equal(teamB.Id, state.HolderTeamId);
        Assert.Equal(TickingBombStrategy.InitialLivesPerTeam - 1, state.Teams.First(t => t.TeamId == teamA.Id).Lives);
        Assert.Equal(TickingBombStrategy.InitialLivesPerTeam, state.Teams.First(t => t.TeamId == teamB.Id).Lives);
    }

    [Fact]
    public async Task OnTimerTickAsync_WhenHolderLosesLastLife_FinishesGameWithSurvivingWinner()
    {
        var (room, teamA, teamB, _, _, _, _) = CreateTestRoom();
        var start = new DateTimeOffset(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);
        var strategy = new TickingBombStrategy(new TestTimeProvider(start));
        var initialState = JsonSerializer.Deserialize<TickingBombStrategy.TickingBombState>(
            await strategy.InitializeStateAsync(room), JsonOptions)!;

        initialState.Teams.First(t => t.TeamId == teamA.Id).Lives = 1;
        room.StatePayload = JsonSerializer.Serialize(initialState, JsonOptions);

        var tick = await strategy.OnTimerTickAsync(room, initialState.ExpiresAtUtc);

        Assert.True(tick.Accepted);
        Assert.Equal(RoomStatus.Finished, tick.NextStatus);
        Assert.Equal(teamB.Id, tick.WinnerTeamId);
        Assert.Equal("bomb_exploded_last_team_standing", tick.BroadcastEvent);
    }

    [Fact]
    public async Task ResolveDuelAsync_TransfersSecondsFromLoserToWinnerAndResumesActive()
    {
        var (room, teamA, teamB, playerA, playerB, _, _) = CreateTestRoom();
        var now = new DateTimeOffset(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);
        var strategy = new TickingBombStrategy(new TestTimeProvider(now));
        var initialState = JsonSerializer.Deserialize<TickingBombStrategy.TickingBombState>(
            await strategy.InitializeStateAsync(room), JsonOptions)!;

        // Bomb is held by Team A; Team A loses the flash duel to Team B
        initialState.HolderTeamId = teamA.Id;
        room.StatePayload = JsonSerializer.Serialize(initialState, JsonOptions);
        room.Status = RoomStatus.Duel;

        var result = await strategy.ResolveDuelAsync(room, playerB, playerA, playerB);
        var updatedState = JsonSerializer.Deserialize<TickingBombStrategy.TickingBombState>(result.UpdatedStatePayload, JsonOptions)!;

        Assert.Equal(RoomStatus.Active, result.NextStatus);
        Assert.Equal(teamB.Id, result.WinnerTeamId);
        Assert.Equal(playerB.Id, result.WinnerPlayerId);
        Assert.Equal(TickingBombStrategy.DuelStealSeconds, updatedState.Teams.First(t => t.TeamId == teamB.Id).BonusSeconds);
        // Team A (current holder) had its remaining time reduced immediately by DuelStealSeconds
        Assert.Equal(
            now.AddSeconds(TickingBombStrategy.InitialRoundDurationSeconds - TickingBombStrategy.DuelStealSeconds),
            updatedState.ExpiresAtUtc);
    }

    [Fact]
    public async Task Orchestrator_TickingBomb_TimerAndDuelFlow_WorksViaInterfaces()
    {
        var (room, _, _, playerA, playerB, textQuestion, actionQuestion) = CreateTestRoom();
        room.Status = RoomStatus.Lobby;

        var start = new DateTimeOffset(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);
        var timeProvider = new TestTimeProvider(start);
        var strategy = new TickingBombStrategy(timeProvider);

        var roomRepo = new FakeRoomRepository();
        await roomRepo.CreateAsync(room);
        var questionRepo = new FakeQuestionRepository();
        questionRepo.Questions.AddRange(new[] { textQuestion, actionQuestion });
        var realtime = new FakeRealtimeSync();

        var orchestrator = new GameOrchestrator(
            roomRepo,
            questionRepo,
            new IGameModeStrategy[] { strategy },
            new QuestionDispatcher(questionRepo, realtime),
            new AnswerEvaluator(),
            new AbilityEvaluator(),
            new StateBroadcaster(realtime));

        await orchestrator.StartGameAsync(room.Id);
        Assert.Equal(RoomStatus.Active, room.Status);

        // Team A passes bomb to Team B
        await orchestrator.SubmitAnswerAsync(room.Id, new SubmitAnswerRequest(playerA.Id, actionQuestion.Id, "בוצע"));
        await orchestrator.SubmitAnswerAsync(room.Id, new SubmitAnswerRequest(playerA.Id, textQuestion.Id, "כחול"));

        // Team B passes bomb back => triggers duel via orchestrator
        await orchestrator.SubmitAnswerAsync(room.Id, new SubmitAnswerRequest(playerB.Id, actionQuestion.Id, "בוצע"));
        var duelResponse = await orchestrator.SubmitAnswerAsync(room.Id, new SubmitAnswerRequest(playerB.Id, textQuestion.Id, "כחול"));
        Assert.True(duelResponse.Transition.TriggerDuel);
        Assert.Equal(RoomStatus.Duel, room.Status);

        // Resolve flash duel via IDuelTriggerable
        var duelResolved = await orchestrator.ResolveDuelAsync(
            room.Id,
            new ResolveDuelRequest(playerB.Id, playerA.Id, playerB.Id));
        Assert.Equal(RoomStatus.Active, duelResolved.NextStatus);

        // Advance past timer expiry => ITimeSensitive tick explodes bomb
        var tickResult = await orchestrator.ProcessTimerTickAsync(
            room,
            start.AddSeconds(TickingBombStrategy.InitialRoundDurationSeconds + 1));

        Assert.NotNull(tickResult);
        Assert.True(tickResult!.Accepted);
        Assert.Equal("bomb_exploded_next_round", tickResult.BroadcastEvent);
    }
}
