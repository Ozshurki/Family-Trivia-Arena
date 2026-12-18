using FamilyTrivia.Core.DTOs;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Models;
using FamilyTrivia.Core.Services;
using FamilyTrivia.Tests.TestDoubles;

namespace FamilyTrivia.Tests.Core;

public sealed class CoreServicesTests
{
    private static (
        FakeRoomRepository Rooms,
        FakeQuestionRepository Questions,
        FakeRealtimeSync Sync,
        RoomManager RoomManager,
        GameOrchestrator Orchestrator,
        FakeFullStrategy MapRaceStrategy) CreateSut(params IGameModeStrategy[] extraStrategies)
    {
        var rooms = new FakeRoomRepository();
        var questions = new FakeQuestionRepository();
        var sync = new FakeRealtimeSync();
        var mapRace = new FakeFullStrategy(GameModeType.MapRace);
        var strategies = new IGameModeStrategy[] { mapRace }.Concat(extraStrategies);

        var roomManager = new RoomManager(rooms);
        var orchestrator = new GameOrchestrator(
            rooms,
            questions,
            strategies,
            new QuestionDispatcher(questions, sync),
            new AnswerEvaluator(),
            new AbilityEvaluator(),
            new StateBroadcaster(sync));

        return (rooms, questions, sync, roomManager, orchestrator, mapRace);
    }

    [Fact]
    public async Task RoomManager_CreateAndJoinAndAssignTeam_WorksInLobby()
    {
        var (_, _, _, roomManager, _, _) = CreateSut();

        var created = await roomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.MapRace,
            "דני",
            "lion",
            AgeGroupType.Kids,
            Guid.NewGuid(),
            EnableAgeCaptureChallenges: true));

        Assert.Equal(4, created.Code.Length);
        Assert.Equal(RoomStatus.Lobby, created.Status);

        var joined = await roomManager.JoinRoomAsync(new JoinRoomRequest(
            created.RoomId,
            "נועה",
            "fox",
            AgeGroupType.Teens,
            Guid.NewGuid()));

        var team = await roomManager.CreateTeamAsync(created.RoomId, new CreateTeamRequest("כחולים", "#38bdf8"));
        await roomManager.AssignTeamAsync(created.RoomId, new AssignTeamRequest(joined.PlayerId, team.Id));

        var state = await roomManager.GetRoomStateAsync(created.RoomId);
        Assert.NotNull(state);
        Assert.Equal(2, state.Players.Count);
        Assert.Equal(3, state.Teams.Count);
        Assert.Equal(team.Id, state.Players.First(p => p.Id == joined.PlayerId).TeamId);
    }

    [Fact]
    public async Task RoomManager_GetAvailableRooms_ReturnsOnlyLobbyRoomsWithPlayers()
    {
        var (rooms, _, _, roomManager, _, _) = CreateSut();

        var lobbyRoom = await roomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.Territories,
            "דני",
            "🦁",
            AgeGroupType.Kids,
            Guid.NewGuid()));

        await roomManager.JoinRoomAsync(new JoinRoomRequest(
            lobbyRoom.RoomId,
            "נועה",
            "🦊",
            AgeGroupType.Teens,
            Guid.NewGuid()));

        var activeRoom = await roomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.Bomb,
            "יוסי",
            "🐼",
            AgeGroupType.Adults,
            Guid.NewGuid()));
        rooms.Rooms[activeRoom.RoomId].Status = RoomStatus.Active;

        var available = await roomManager.GetAvailableRoomsAsync();

        var single = Assert.Single(available);
        Assert.Equal(lobbyRoom.RoomId, single.RoomId);
        Assert.Equal(lobbyRoom.Code, single.Code);
        Assert.Equal(2, single.Players.Count);
        Assert.Contains(single.Players, p => p.Nickname == "דני" && p.IsHost);
        Assert.Contains(single.Players, p => p.Nickname == "נועה" && !p.IsHost);
    }

    [Fact]
    public async Task RoomManager_DeleteRoom_AllowsCreatorAndRejectsOthers()
    {
        var (rooms, _, _, roomManager, _, _) = CreateSut();
        var hostAuthId = Guid.NewGuid();
        var otherAuthId = Guid.NewGuid();

        var created = await roomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.Territories,
            "דני",
            "🦁",
            AgeGroupType.Kids,
            hostAuthId));

        await roomManager.JoinRoomAsync(new JoinRoomRequest(
            created.RoomId,
            "נועה",
            "🦊",
            AgeGroupType.Teens,
            otherAuthId));

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            roomManager.DeleteRoomAsync(created.RoomId, otherAuthId));

        Assert.True(rooms.Rooms.ContainsKey(created.RoomId));

        await roomManager.DeleteRoomAsync(created.RoomId, hostAuthId);

        Assert.False(rooms.Rooms.ContainsKey(created.RoomId));
    }

    [Fact]
    public async Task RoomManager_CleanupExpiredRooms_DeletesRoomsBeforeCutoff()
    {
        var (rooms, _, _, roomManager, _, _) = CreateSut();

        var oldRoom = await roomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.Bomb,
            "ישן",
            "🐼",
            AgeGroupType.Adults,
            Guid.NewGuid()));
        rooms.Rooms[oldRoom.RoomId].CreatedAt = DateTimeOffset.UtcNow.AddDays(-1);

        var todayRoom = await roomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.Territories,
            "חדש",
            "🦁",
            AgeGroupType.Kids,
            Guid.NewGuid()));

        var deletedCount = await roomManager.CleanupExpiredRoomsAsync(DateTimeOffset.UtcNow.AddHours(-12));

        Assert.Equal(1, deletedCount);
        Assert.False(rooms.Rooms.ContainsKey(oldRoom.RoomId));
        Assert.True(rooms.Rooms.ContainsKey(todayRoom.RoomId));
    }

    [Fact]
    public async Task QuestionDispatcher_BroadcastsQuestionDtoWithoutCorrectAnswer()
    {
        var (_, questions, sync, _, orchestrator, _) = CreateSut();
        var (rooms, _, _, roomManager, _, _) = CreateSut();
        _ = rooms;
        _ = roomManager;

        var sut = CreateSut();
        var created = await sut.RoomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.MapRace, "אבא", "bear", AgeGroupType.Adults, Guid.NewGuid()));

        sut.Questions.Questions.Add(new Question
        {
            Id = Guid.NewGuid(),
            AgeGroup = AgeGroupType.Adults,
            Type = QuestionType.Text,
            Prompt = "מהי בירת ישראל?",
            Options = new[] { "תל אביב", "ירושלים", "חיפה", "אילת" },
            CorrectAnswer = "ירושלים"
        });

        var dispatched = await sut.Orchestrator.DispatchQuestionAsync(
            created.RoomId,
            new DispatchQuestionRequest(created.HostPlayerId));

        Assert.Equal("מהי בירת ישראל?", dispatched.Prompt);
        Assert.Null(typeof(QuestionDto).GetProperty("CorrectAnswer"));
        Assert.Single(sut.Sync.BroadcastedQuestions);
    }

    [Fact]
    public void AnswerEvaluator_ValidatesServerSideCaseInsensitively()
    {
        var evaluator = new AnswerEvaluator();
        var question = new Question
        {
            Id = Guid.NewGuid(),
            CorrectAnswer = "ירושלים"
        };

        Assert.True(evaluator.Evaluate(question, "  ירושלים "));
        Assert.False(evaluator.Evaluate(question, "תל אביב"));
        Assert.False(evaluator.Evaluate(question, null));
    }

    [Fact]
    public async Task GameOrchestrator_StartSubmitAndChampionDuel_UpdatesStateAndBroadcasts()
    {
        var (rooms, questions, sync, roomManager, orchestrator, strategy) = CreateSut();

        var created = await roomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.MapRace, "מארח", "owl", AgeGroupType.Kids, Guid.NewGuid()));
        var team = await roomManager.CreateTeamAsync(created.RoomId, new CreateTeamRequest("אדומים", "#f43f5e"));
        await roomManager.AssignTeamAsync(created.RoomId, new AssignTeamRequest(created.HostPlayerId, team.Id));

        var question = new Question
        {
            Id = Guid.NewGuid(),
            AgeGroup = AgeGroupType.Kids,
            Type = QuestionType.Emoji,
            Prompt = "🦁",
            Options = new[] { "אריה", "חתול" },
            CorrectAnswer = "אריה"
        };
        questions.Questions.Add(question);

        var startedRoom = await orchestrator.StartGameAsync(created.RoomId);
        Assert.Equal(RoomStatus.Active, startedRoom.Status);

        var answerResponse = await orchestrator.SubmitAnswerAsync(
            created.RoomId,
            new SubmitAnswerRequest(created.HostPlayerId, question.Id, "אריה"));

        Assert.True(answerResponse.IsCorrect);
        Assert.True(strategy.LastEvaluatedCorrectness);
        Assert.Single(rooms.RoundTurns);

        var champStart = await orchestrator.StartChampionDuelAsync(created.RoomId, team.Id);
        Assert.Equal(RoomStatus.ChampionDuel, champStart.NextStatus);

        var champEnd = await orchestrator.ResolveChampionDuelAsync(
            created.RoomId,
            new ResolveChampionDuelRequest(created.HostPlayerId));
        Assert.Equal(RoomStatus.Finished, champEnd.NextStatus);
        Assert.Equal(created.HostPlayerId, champEnd.WinnerPlayerId);
        Assert.Contains(sync.Events, e => e.EventName == "game_started");
        Assert.Contains(sync.Events, e => e.EventName == "turn_transition");
    }

    [Fact]
    public async Task GameOrchestrator_EnforcesIspCapabilitiesAndTimerTicks()
    {
        var basicStrategy = new FakeBasicStrategy(GameModeType.Territories);
        var (rooms, _, sync, roomManager, orchestrator, _) = CreateSut(basicStrategy);

        var mapRoom = await roomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.MapRace, "שחקן", "cat", AgeGroupType.Kids, Guid.NewGuid()));
        await orchestrator.StartGameAsync(mapRoom.RoomId);

        var posResult = await orchestrator.ProcessPositionUpdateAsync(
            mapRoom.RoomId,
            new PlayerPosition(mapRoom.HostPlayerId, 12.5, 45.0, DateTimeOffset.UtcNow));
        Assert.True(posResult.Accepted);

        var abilityResult = await orchestrator.ProcessAbilityAsync(
            mapRoom.RoomId,
            new AbilityAction(mapRoom.HostPlayerId, null, "SpeedBoost"));
        Assert.True(abilityResult.Accepted);

        var tickResult = await orchestrator.ProcessTimerTickAsync(
            rooms.Rooms[mapRoom.RoomId],
            DateTimeOffset.UtcNow);
        Assert.NotNull(tickResult);
        Assert.Contains(sync.Events, e => e.EventName == "timer_tick");

        // Basic strategy without ISP interfaces should return null on timer tick and throw on duel
        var basicRoom = await roomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.Territories, "שחקן2", "dog", AgeGroupType.Kids, Guid.NewGuid()));
        await orchestrator.StartGameAsync(basicRoom.RoomId);

        var basicTick = await orchestrator.ProcessTimerTickAsync(
            rooms.Rooms[basicRoom.RoomId],
            DateTimeOffset.UtcNow);
        Assert.Null(basicTick);

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            orchestrator.ResolveDuelAsync(
                basicRoom.RoomId,
                new ResolveDuelRequest(basicRoom.HostPlayerId, basicRoom.HostPlayerId, basicRoom.HostPlayerId)));
    }
}
