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

public sealed class TerritoriesStrategyTests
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

    private static (Room Room, Team TeamA, Team TeamB, Player PlayerA, Player PlayerB, Question Question) CreateTestRoom()
    {
        var roomId = Guid.NewGuid();
        var teamA = new Team { Id = Guid.NewGuid(), RoomId = roomId, Name = "כחולים", Color = "#38bdf8" };
        var teamB = new Team { Id = Guid.NewGuid(), RoomId = roomId, Name = "אדומים", Color = "#f43f5e" };
        var playerA = new Player
        {
            Id = Guid.NewGuid(),
            RoomId = roomId,
            TeamId = teamA.Id,
            Nickname = "נועה",
            AgeGroup = AgeGroupType.Kids,
            IsHost = true
        };
        var playerB = new Player
        {
            Id = Guid.NewGuid(),
            RoomId = roomId,
            TeamId = teamB.Id,
            Nickname = "איתי",
            AgeGroup = AgeGroupType.Teens
        };

        var room = new Room
        {
            Id = roomId,
            Code = "4242",
            GameMode = GameModeType.Territories,
            Status = RoomStatus.Active,
            Teams = new List<Team> { teamA, teamB },
            Players = new List<Player> { playerA, playerB }
        };

        var question = new Question
        {
            Id = Guid.NewGuid(),
            AgeGroup = AgeGroupType.Kids,
            Type = QuestionType.Text,
            Prompt = "כמה זה 2+2?",
            Options = new[] { "3", "4", "5", "6" },
            CorrectAnswer = "4"
        };

        return (room, teamA, teamB, playerA, playerB, question);
    }

    [Fact]
    public async Task InitializeStateAsync_AssignsCornerTilesAndBonusTiles()
    {
        var (room, teamA, teamB, _, _, _) = CreateTestRoom();
        var strategy = new TerritoriesStrategy();

        var json = await strategy.InitializeStateAsync(room);
        var state = JsonSerializer.Deserialize<TerritoriesStrategy.TerritoriesBoardState>(json, JsonOptions)!;

        Assert.Equal(TerritoriesStrategy.BoardSize, state.Tiles.Count);
        Assert.Equal(teamA.Id, state.Tiles[0].OwnerTeamId);
        Assert.Equal(teamB.Id, state.Tiles[15].OwnerTeamId);
        Assert.Equal(TerritoriesStrategy.StandardTilePoints, teamA.Score);
        Assert.Equal(TerritoriesStrategy.StandardTilePoints, teamB.Score);
        Assert.Equal(4, state.Tiles.Count(t => t.IsBonus));
    }

    [Fact]
    public async Task ProcessAnswerAsync_IncorrectAnswer_DoesNotCaptureTile()
    {
        var (room, teamA, _, playerA, _, question) = CreateTestRoom();
        var strategy = new TerritoriesStrategy();
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var result = await strategy.ProcessAnswerAsync(room, playerA, question, isCorrect: false, "3");
        var state = JsonSerializer.Deserialize<TerritoriesStrategy.TerritoriesBoardState>(result.UpdatedStatePayload, JsonOptions)!;

        Assert.Equal(RoomStatus.Active, result.NextStatus);
        Assert.False(result.TriggerDuel);
        Assert.Equal(1, state.Tiles.Count(t => t.OwnerTeamId == teamA.Id));
        Assert.Equal(TerritoriesStrategy.StandardTilePoints, teamA.Score);
        Assert.Equal(2, state.TurnNumber);
    }

    [Fact]
    public async Task ProcessAnswerAsync_CorrectAnswer_CapturesAdjacentAndBonusTiles()
    {
        var (room, teamA, _, playerA, _, question) = CreateTestRoom();
        var strategy = new TerritoriesStrategy();
        room.StatePayload = await strategy.InitializeStateAsync(room);

        // First correct answer captures an adjacent neutral tile (index 1, adjacent to corner 0)
        var first = await strategy.ProcessAnswerAsync(room, playerA, question, isCorrect: true, "4");
        room.StatePayload = first.UpdatedStatePayload;

        Assert.Equal(RoomStatus.Active, first.NextStatus);
        Assert.Equal(TerritoriesStrategy.StandardTilePoints * 2, teamA.Score);

        // Second correct answer from tile 1 prioritizes adjacent bonus tile 5 (20 points)
        var second = await strategy.ProcessAnswerAsync(room, playerA, question, isCorrect: true, "4");
        var state = JsonSerializer.Deserialize<TerritoriesStrategy.TerritoriesBoardState>(second.UpdatedStatePayload, JsonOptions)!;

        Assert.Equal(teamA.Id, state.Tiles[5].OwnerTeamId);
        Assert.Equal(TerritoriesStrategy.StandardTilePoints * 2 + TerritoriesStrategy.BonusTilePoints, teamA.Score);
    }

    [Fact]
    public async Task ProcessAnswerAsync_WhenBoardFull_TriggersDuelOnUnshieldedEnemyTile()
    {
        var (room, teamA, teamB, playerA, playerB, question) = CreateTestRoom();
        var strategy = new TerritoriesStrategy();
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var state = JsonSerializer.Deserialize<TerritoriesStrategy.TerritoriesBoardState>(room.StatePayload, JsonOptions)!;
        foreach (var tile in state.Tiles.Where(t => t.OwnerTeamId is null))
        {
            tile.OwnerTeamId = tile.Index % 2 == 0 ? teamA.Id : teamB.Id;
        }
        room.StatePayload = JsonSerializer.Serialize(state, JsonOptions);

        var result = await strategy.ProcessAnswerAsync(room, playerA, question, isCorrect: true, "4");

        Assert.Equal(RoomStatus.Duel, result.NextStatus);
        Assert.True(result.TriggerDuel);
        Assert.NotNull(result.Duel);
        Assert.Equal(playerA.Id, result.Duel!.ChallengerId);
        Assert.Equal(playerB.Id, result.Duel.OpponentId);
        Assert.False(result.Duel.IsChampionDuel);
    }

    [Fact]
    public async Task ResolveDuelAsync_ChallengerWins_TransfersTileAndAppliesShield()
    {
        var clock = new TestTimeProvider(new DateTimeOffset(2026, 12, 13, 12, 0, 0, TimeSpan.Zero));
        var (room, teamA, teamB, playerA, playerB, question) = CreateTestRoom();
        var strategy = new TerritoriesStrategy(clock);
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var state = JsonSerializer.Deserialize<TerritoriesStrategy.TerritoriesBoardState>(room.StatePayload, JsonOptions)!;
        foreach (var tile in state.Tiles.Where(t => t.OwnerTeamId is null))
        {
            tile.OwnerTeamId = tile.Index == 1 ? teamB.Id : teamA.Id;
        }
        // Ensure tile 5 is owned by TeamA and tile 1 (non-bonus) + tile 15 (non-bonus) are owned by TeamB
        state.Tiles[15].OwnerTeamId = teamB.Id;
        room.StatePayload = JsonSerializer.Serialize(state, JsonOptions);

        var duelTrigger = await strategy.ProcessAnswerAsync(room, playerA, question, isCorrect: true, "4");
        room.Status = duelTrigger.NextStatus;
        room.StatePayload = duelTrigger.UpdatedStatePayload;

        var triggeredState = JsonSerializer.Deserialize<TerritoriesStrategy.TerritoriesBoardState>(room.StatePayload, JsonOptions)!;
        var contestedIndex = triggeredState.PendingDuelTileIndex!.Value;

        var resolved = await strategy.ResolveDuelAsync(room, playerA, playerB, playerA);
        var resolvedState = JsonSerializer.Deserialize<TerritoriesStrategy.TerritoriesBoardState>(resolved.UpdatedStatePayload, JsonOptions)!;

        Assert.Equal(RoomStatus.Active, resolved.NextStatus);
        Assert.Equal(teamA.Id, resolvedState.Tiles[contestedIndex].OwnerTeamId);
        Assert.Equal(clock.GetUtcNow().Add(TerritoriesStrategy.DefaultShieldDuration), resolvedState.Tiles[contestedIndex].ShieldUntilUtc);
        Assert.Null(resolvedState.PendingDuelTileIndex);
    }

    [Fact]
    public async Task ProcessAnswerAsync_SkipsShieldedTilesUntilShieldExpires()
    {
        var clock = new TestTimeProvider(new DateTimeOffset(2026, 12, 13, 12, 0, 0, TimeSpan.Zero));
        var (room, teamA, teamB, playerA, playerB, question) = CreateTestRoom();
        var strategy = new TerritoriesStrategy(clock);
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var state = JsonSerializer.Deserialize<TerritoriesStrategy.TerritoriesBoardState>(room.StatePayload, JsonOptions)!;
        foreach (var tile in state.Tiles)
        {
            if (tile.Index == 15)
            {
                tile.OwnerTeamId = teamB.Id;
                tile.ShieldUntilUtc = clock.GetUtcNow().Add(TerritoriesStrategy.DefaultShieldDuration);
            }
            else
            {
                tile.OwnerTeamId = teamA.Id;
            }
        }
        room.StatePayload = JsonSerializer.Serialize(state, JsonOptions);

        // While all enemy tiles are shielded, no duel is triggered and fallback points are awarded.
        var blockedResult = await strategy.ProcessAnswerAsync(room, playerA, question, isCorrect: true, "4");
        Assert.Equal(RoomStatus.Active, blockedResult.NextStatus);
        Assert.False(blockedResult.TriggerDuel);
        Assert.Equal(TerritoriesStrategy.StandardTilePoints + TerritoriesStrategy.BlockedCaptureFallbackPoints, teamA.Score);

        // Once shield expires, attacking the enemy tile triggers a duel.
        clock.Advance(TerritoriesStrategy.DefaultShieldDuration + TimeSpan.FromSeconds(1));
        room.StatePayload = blockedResult.UpdatedStatePayload;

        var unblockedResult = await strategy.ProcessAnswerAsync(room, playerA, question, isCorrect: true, "4");
        Assert.Equal(RoomStatus.Duel, unblockedResult.NextStatus);
        Assert.True(unblockedResult.TriggerDuel);
        Assert.Equal(playerB.Id, unblockedResult.Duel!.OpponentId);
    }

    [Fact]
    public async Task ProcessAnswerAsync_LastNeutralTileCaptured_TransitionsToFinished()
    {
        var (room, teamA, teamB, playerA, _, question) = CreateTestRoom();
        var strategy = new TerritoriesStrategy();
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var state = JsonSerializer.Deserialize<TerritoriesStrategy.TerritoriesBoardState>(room.StatePayload, JsonOptions)!;
        for (var i = 0; i < state.Tiles.Count; i++)
        {
            if (i == 14)
            {
                state.Tiles[i].OwnerTeamId = null;
            }
            else
            {
                state.Tiles[i].OwnerTeamId = i < 10 ? teamA.Id : teamB.Id;
            }
        }
        teamA.Score = 100;
        teamB.Score = 50;
        room.StatePayload = JsonSerializer.Serialize(state, JsonOptions);

        var result = await strategy.ProcessAnswerAsync(room, playerA, question, isCorrect: true, "4");

        Assert.Equal(RoomStatus.Finished, result.NextStatus);
        Assert.Equal(teamA.Id, result.WinnerTeamId);
    }

    [Fact]
    public async Task GameOrchestrator_WithTerritoriesStrategy_RunsFullDuelFlowWithMocks()
    {
        var rooms = new FakeRoomRepository();
        var questions = new FakeQuestionRepository();
        var sync = new FakeRealtimeSync();
        var strategy = new TerritoriesStrategy();

        var roomManager = new RoomManager(rooms);
        var orchestrator = new GameOrchestrator(
            rooms,
            questions,
            new IGameModeStrategy[] { strategy },
            new QuestionDispatcher(questions, sync),
            new AnswerEvaluator(),
            new AbilityEvaluator(),
            new StateBroadcaster(sync));

        var created = await roomManager.CreateRoomAsync(new CreateRoomRequest(
            GameModeType.Territories, "נועה", "lion", AgeGroupType.Kids, Guid.NewGuid()));
        var joined = await roomManager.JoinRoomAsync(new JoinRoomRequest(
            created.RoomId, "איתי", "fox", AgeGroupType.Teens, Guid.NewGuid()));

        var teamA = await roomManager.CreateTeamAsync(created.RoomId, new CreateTeamRequest("כחולים", "#38bdf8"));
        var teamB = await roomManager.CreateTeamAsync(created.RoomId, new CreateTeamRequest("אדומים", "#f43f5e"));
        await roomManager.AssignTeamAsync(created.RoomId, new AssignTeamRequest(created.HostPlayerId, teamA.Id));
        await roomManager.AssignTeamAsync(created.RoomId, new AssignTeamRequest(joined.PlayerId, teamB.Id));

        var question = new Question
        {
            Id = Guid.NewGuid(),
            AgeGroup = AgeGroupType.Kids,
            Type = QuestionType.Text,
            Prompt = "מה הצבע של השמיים?",
            Options = new[] { "כחול", "ירוק", "אדום", "צהוב" },
            CorrectAnswer = "כחול"
        };
        questions.Questions.Add(question);

        var startedRoom = await orchestrator.StartGameAsync(created.RoomId);
        Assert.Equal(RoomStatus.Active, startedRoom.Status);

        var submit = await orchestrator.SubmitAnswerAsync(
            created.RoomId,
            new SubmitAnswerRequest(created.HostPlayerId, question.Id, "כחול"));

        Assert.True(submit.IsCorrect);
        Assert.Equal(RoomStatus.Active, submit.Transition.NextStatus);
        Assert.Single(rooms.RoundTurns);
    }

    [Fact]
    public async Task SelectTargetTile_AndWrongAnswer_Applies5SecondCooldownAndAllowsCaptureAfterExpiry()
    {
        var clock = new TestTimeProvider(new DateTimeOffset(2026, 12, 13, 12, 0, 0, TimeSpan.Zero));
        var (room, teamA, _, playerA, _, question) = CreateTestRoom();
        var strategy = new TerritoriesStrategy(clock);
        room.StatePayload = await strategy.InitializeStateAsync(room);

        strategy.SelectTargetTile(room, playerA.Id, 6);
        var wrongResult = await strategy.ProcessAnswerAsync(room, playerA, question, isCorrect: false, "3");
        room.StatePayload = wrongResult.UpdatedStatePayload;

        var stateAfterWrong = JsonSerializer.Deserialize<TerritoriesStrategy.TerritoriesBoardState>(room.StatePayload, JsonOptions)!;
        Assert.Null(stateAfterWrong.Tiles[6].OwnerTeamId);
        Assert.True(stateAfterWrong.TileCooldowns.ContainsKey($"{teamA.Id}:6"));

        // Immediate retry during 5s cooldown throws
        strategy.SelectTargetTile(room, playerA.Id, 6);
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            strategy.ProcessAnswerAsync(room, playerA, question, isCorrect: true, "4"));

        // Advance past 5s cooldown -> capture succeeds on tile 6
        clock.Advance(TerritoriesStrategy.TileCooldownDuration + TimeSpan.FromSeconds(1));
        strategy.SelectTargetTile(room, playerA.Id, 6);
        var successResult = await strategy.ProcessAnswerAsync(room, playerA, question, isCorrect: true, "4");
        var stateAfterSuccess = JsonSerializer.Deserialize<TerritoriesStrategy.TerritoriesBoardState>(successResult.UpdatedStatePayload, JsonOptions)!;

        Assert.Equal(teamA.Id, stateAfterSuccess.Tiles[6].OwnerTeamId);
    }

    [Fact]
    public async Task SelectTargetTile_CompletingRowOf4_FinishesGameImmediatelyWithWinningLine()
    {
        var (room, teamA, _, playerA, _, question) = CreateTestRoom();
        var strategy = new TerritoriesStrategy();
        room.StatePayload = await strategy.InitializeStateAsync(room);

        // TeamA starts with tile 0; capture tiles 1, 2, 3 to complete top row [0, 1, 2, 3]
        foreach (var tileIdx in new[] { 1, 2 })
        {
            strategy.SelectTargetTile(room, playerA.Id, tileIdx);
            var step = await strategy.ProcessAnswerAsync(room, playerA, question, isCorrect: true, "4");
            room.StatePayload = step.UpdatedStatePayload;
            Assert.Equal(RoomStatus.Active, step.NextStatus);
        }

        strategy.SelectTargetTile(room, playerA.Id, 3);
        var winResult = await strategy.ProcessAnswerAsync(room, playerA, question, isCorrect: true, "4");
        var winState = JsonSerializer.Deserialize<TerritoriesStrategy.TerritoriesBoardState>(winResult.UpdatedStatePayload, JsonOptions)!;

        Assert.Equal(RoomStatus.Finished, winResult.NextStatus);
        Assert.Equal(teamA.Id, winResult.WinnerTeamId);
        Assert.Equal(new[] { 0, 1, 2, 3 }, winState.WinningLineIndices);
    }
}
