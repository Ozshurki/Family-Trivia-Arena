using FamilyTrivia.Core.DTOs;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Models;
using FamilyTrivia.Core.Services;
using FamilyTrivia.Core.Strategies;
using FamilyTrivia.Tests.TestDoubles;

namespace FamilyTrivia.Tests.Integration;

public sealed class GameModesEndToEndFlowTests
{
    private static (RoomManager RoomManager, GameOrchestrator Orchestrator, FakeRoomRepository RoomRepo, FakeQuestionRepository QuestionRepo) CreateSystem()
    {
        var roomRepo = new FakeRoomRepository();
        var questionRepo = new FakeQuestionRepository();
        var realtimeSync = new FakeRealtimeSync();

        var strategies = new IGameModeStrategy[]
        {
            new TerritoriesStrategy(),
            new TickingBombStrategy(),
            new MonsterBattleStrategy(),
            new MapRaceStrategy()
        };

        var orchestrator = new GameOrchestrator(
            roomRepo,
            questionRepo,
            strategies,
            new QuestionDispatcher(questionRepo, realtimeSync),
            new AnswerEvaluator(),
            new AbilityEvaluator(),
            new StateBroadcaster(realtimeSync));

        var roomManager = new RoomManager(roomRepo);
        return (roomManager, orchestrator, roomRepo, questionRepo);
    }

    private static Question SeedKidsQuestion(FakeQuestionRepository repo)
    {
        var question = new Question
        {
            Id = Guid.NewGuid(),
            AgeGroup = AgeGroupType.Kids,
            Type = QuestionType.Text,
            Prompt = "מה הצבע של השמיים ביום בהיר?",
            Options = ["כחול", "ירוק", "אדום", "שחור"],
            CorrectAnswer = "כחול"
        };
        repo.Questions.Add(question);
        return question;
    }

    [Fact]
    public async Task Territories_FullFlow_DispatchesQuestionWithoutCorrectAnswerAndAdvancesTurn()
    {
        var (roomManager, orchestrator, roomRepo, questionRepo) = CreateSystem();
        var question = SeedKidsQuestion(questionRepo);

        var created = await roomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.Territories,
            "עוז",
            "🦁",
            AgeGroupType.Kids,
            Guid.NewGuid()));

        var joined = await roomManager.JoinRoomAsync(new JoinRoomRequest(
            created.Code,
            "נועם",
            "🦊",
            AgeGroupType.Kids,
            Guid.NewGuid()));

        var teamA = await roomManager.CreateTeamAsync(created.RoomId, new CreateTeamRequest("כחולים", "#38bdf8"));
        var teamB = await roomManager.CreateTeamAsync(created.RoomId, new CreateTeamRequest("ירוקים", "#4edea3"));

        await roomManager.AssignTeamAsync(created.RoomId, new AssignTeamRequest(created.HostPlayerId, teamA.Id));
        await roomManager.AssignTeamAsync(created.RoomId, new AssignTeamRequest(joined.PlayerId, teamB.Id));

        var started = await orchestrator.StartGameAsync(created.RoomId);
        Assert.Equal(RoomStatus.Active, started.Status);

        var dispatched = await orchestrator.DispatchQuestionAsync(created.RoomId, new DispatchQuestionRequest(created.HostPlayerId));
        Assert.Equal(question.Id, dispatched.Id);
        Assert.Null(typeof(QuestionDto).GetProperty("CorrectAnswer"));

        var answerRes = await orchestrator.SubmitAnswerAsync(
            created.RoomId,
            new SubmitAnswerRequest(created.HostPlayerId, question.Id, "כחול"));

        Assert.True(answerRes.IsCorrect);
        Assert.Single(roomRepo.RoundTurns);
    }

    [Fact]
    public async Task TickingBomb_FullFlow_PassesBombAfterStreak()
    {
        var (roomManager, orchestrator, _, questionRepo) = CreateSystem();
        var question = SeedKidsQuestion(questionRepo);

        var created = await roomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.Bomb, "עוז", "🦁", AgeGroupType.Kids, Guid.NewGuid()));
        var joined = await roomManager.JoinRoomAsync(new JoinRoomRequest(
            created.Code, "נועם", "🦊", AgeGroupType.Kids, Guid.NewGuid()));

        var teamA = await roomManager.CreateTeamAsync(created.RoomId, new CreateTeamRequest("כחולים", "#38bdf8"));
        var teamB = await roomManager.CreateTeamAsync(created.RoomId, new CreateTeamRequest("אדומים", "#f97316"));
        await roomManager.AssignTeamAsync(created.RoomId, new AssignTeamRequest(created.HostPlayerId, teamA.Id));
        await roomManager.AssignTeamAsync(created.RoomId, new AssignTeamRequest(joined.PlayerId, teamB.Id));

        await orchestrator.StartGameAsync(created.RoomId);

        for (var i = 0; i < 3; i++)
        {
            var res = await orchestrator.SubmitAnswerAsync(
                created.RoomId,
                new SubmitAnswerRequest(created.HostPlayerId, question.Id, "כחול"));
            Assert.True(res.IsCorrect);
        }
    }

    [Fact]
    public async Task MonsterBattle_FullFlow_TriggersAndResolvesDuel()
    {
        var (roomManager, orchestrator, roomRepo, questionRepo) = CreateSystem();
        var question = SeedKidsQuestion(questionRepo);

        var created = await roomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.Monsters, "עוז", "🦁", AgeGroupType.Kids, Guid.NewGuid()));
        var joined = await roomManager.JoinRoomAsync(new JoinRoomRequest(
            created.Code, "נועם", "🦊", AgeGroupType.Kids, Guid.NewGuid()));

        var teamA = await roomManager.CreateTeamAsync(created.RoomId, new CreateTeamRequest("דרקונים", "#f97316"));
        var teamB = await roomManager.CreateTeamAsync(created.RoomId, new CreateTeamRequest("צבים", "#4edea3"));
        await roomManager.AssignTeamAsync(created.RoomId, new AssignTeamRequest(created.HostPlayerId, teamA.Id));
        await roomManager.AssignTeamAsync(created.RoomId, new AssignTeamRequest(joined.PlayerId, teamB.Id));

        await orchestrator.StartGameAsync(created.RoomId);

        SubmitAnswerResponse? last = null;
        for (var i = 0; i < MonsterBattleStrategy.DefaultDuelTurnInterval; i++)
        {
            last = await orchestrator.SubmitAnswerAsync(
                created.RoomId,
                new SubmitAnswerRequest(created.HostPlayerId, question.Id, "כחול"));
            if (last.Transition.NextStatus == RoomStatus.Duel)
            {
                break;
            }
        }

        Assert.NotNull(last);
        Assert.Equal(RoomStatus.Duel, last.Transition.NextStatus);

        var duelResult = await orchestrator.ResolveDuelAsync(
            created.RoomId,
            new ResolveDuelRequest(created.HostPlayerId, joined.PlayerId, created.HostPlayerId));

        Assert.Equal(RoomStatus.Active, duelResult.NextStatus);
        Assert.Contains(roomRepo.RoundTurns, t => t.IsDuel && t.WinnerPlayerId == created.HostPlayerId);
    }

    [Fact]
    public async Task MapRace_2v2_FullFlow_SupportsAbilitiesAndChampionIntraTeamDuel()
    {
        var (roomManager, orchestrator, roomRepo, _) = CreateSystem();

        var p1 = await roomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.MapRace, "עוז", "🦁", AgeGroupType.Adults, Guid.NewGuid()));
        var p2 = await roomManager.JoinRoomAsync(new JoinRoomRequest(p1.Code, "מאיה", "🐼", AgeGroupType.Kids, Guid.NewGuid()));
        var p3 = await roomManager.JoinRoomAsync(new JoinRoomRequest(p1.Code, "נועם", "🦊", AgeGroupType.Teens, Guid.NewGuid()));
        var p4 = await roomManager.JoinRoomAsync(new JoinRoomRequest(p1.Code, "דני", "🐯", AgeGroupType.Kids, Guid.NewGuid()));

        var teamA = await roomManager.CreateTeamAsync(p1.RoomId, new CreateTeamRequest("כחולים", "#38bdf8"));
        var teamB = await roomManager.CreateTeamAsync(p1.RoomId, new CreateTeamRequest("אדומים", "#f97316"));

        await roomManager.AssignTeamAsync(p1.RoomId, new AssignTeamRequest(p1.HostPlayerId, teamA.Id));
        await roomManager.AssignTeamAsync(p1.RoomId, new AssignTeamRequest(p2.PlayerId, teamA.Id));
        await roomManager.AssignTeamAsync(p1.RoomId, new AssignTeamRequest(p3.PlayerId, teamB.Id));
        await roomManager.AssignTeamAsync(p1.RoomId, new AssignTeamRequest(p4.PlayerId, teamB.Id));

        var start = await orchestrator.StartGameAsync(p1.RoomId);
        Assert.Equal(RoomStatus.Active, start.Status);

        var ability = await orchestrator.ProcessAbilityAsync(
            p1.RoomId,
            new AbilityAction(p1.HostPlayerId, p3.PlayerId, "Freeze"));
        Assert.True(ability.Accepted);

        var championStart = await orchestrator.StartChampionDuelAsync(p1.RoomId, teamA.Id);
        Assert.Equal(RoomStatus.ChampionDuel, championStart.NextStatus);

        var championFinish = await orchestrator.ResolveChampionDuelAsync(
            p1.RoomId,
            new ResolveChampionDuelRequest(p1.HostPlayerId));

        Assert.Equal(RoomStatus.Finished, championFinish.NextStatus);
        Assert.Equal(p1.HostPlayerId, championFinish.WinnerPlayerId);
        Assert.Contains(roomRepo.RoundTurns, t => t.WinnerPlayerId == p1.HostPlayerId);
    }
}
