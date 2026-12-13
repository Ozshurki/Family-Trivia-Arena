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

public sealed class MonsterBattleStrategyTests
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private static (Room Room, Team TeamA, Team TeamB, Player PlayerA, Player PlayerB, Question Question) CreateTestRoom()
    {
        var roomId = Guid.NewGuid();
        var teamA = new Team { Id = Guid.NewGuid(), RoomId = roomId, Name = "הדרקונים", Color = "#f97316" };
        var teamB = new Team { Id = Guid.NewGuid(), RoomId = roomId, Name = "המגינים", Color = "#38bdf8" };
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
            Code = "9911",
            GameMode = GameModeType.Monsters,
            Status = RoomStatus.Active,
            Teams = new List<Team> { teamA, teamB },
            Players = new List<Player> { playerA, playerB }
        };

        var question = new Question
        {
            Id = Guid.NewGuid(),
            AgeGroup = AgeGroupType.Kids,
            Type = QuestionType.Text,
            Prompt = "איזה כוכב לכת קרוב לשמש?",
            Options = new[] { "חמה", "צדק", "שבתאי", "נפטון" },
            CorrectAnswer = "חמה"
        };

        return (room, teamA, teamB, playerA, playerB, question);
    }

    [Fact]
    public async Task InitializeStateAsync_CreatesMonstersWithFullHpAndDistinctAbilities()
    {
        var (room, teamA, teamB, _, _, _) = CreateTestRoom();
        var strategy = new MonsterBattleStrategy();

        var json = await strategy.InitializeStateAsync(room);
        var state = JsonSerializer.Deserialize<MonsterBattleStrategy.MonsterBattleState>(json, JsonOptions)!;

        Assert.Equal(2, state.Monsters.Count);
        var monsterA = state.Monsters.Single(m => m.TeamId == teamA.Id);
        var monsterB = state.Monsters.Single(m => m.TeamId == teamB.Id);

        Assert.Equal(MonsterBattleStrategy.InitialMonsterHp, monsterA.Hp);
        Assert.Equal(MonsterBattleStrategy.InitialMonsterHp, monsterB.Hp);
        Assert.Equal(MonsterAbilityType.FireBreath, monsterA.Ability);
        Assert.Equal(MonsterAbilityType.IronShell, monsterB.Ability);
        Assert.Equal(1, monsterA.DamageMultiplier);
    }

    [Fact]
    public async Task InitializeStateAsync_WithLessThanTwoTeams_ThrowsInvalidOperationException()
    {
        var (room, _, teamB, _, _, _) = CreateTestRoom();
        room.Teams.Remove(teamB);
        var strategy = new MonsterBattleStrategy();

        await Assert.ThrowsAsync<InvalidOperationException>(() => strategy.InitializeStateAsync(room));
    }

    [Fact]
    public async Task ProcessAnswerAsync_WrongAnswer_ResetsStreakWithoutDamagingEnemy()
    {
        var (room, teamA, teamB, playerA, _, question) = CreateTestRoom();
        var strategy = new MonsterBattleStrategy();
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var firstCorrect = await strategy.ProcessAnswerAsync(room, playerA, question, true, "attack");
        room.StatePayload = firstCorrect.UpdatedStatePayload;

        var wrongResult = await strategy.ProcessAnswerAsync(room, playerA, question, false, "צדק");
        var state = JsonSerializer.Deserialize<MonsterBattleStrategy.MonsterBattleState>(wrongResult.UpdatedStatePayload, JsonOptions)!;

        Assert.Equal(RoomStatus.Active, wrongResult.NextStatus);
        Assert.Equal(0, state.Monsters.Single(m => m.TeamId == teamA.Id).CorrectStreak);
        Assert.Equal(MonsterBattleStrategy.InitialMonsterHp - MonsterBattleStrategy.BaseAttackDamage,
            state.Monsters.Single(m => m.TeamId == teamB.Id).Hp);
        Assert.Equal("wrong_answer_missed_potion", state.LastEvent);
    }

    [Fact]
    public async Task ProcessAnswerAsync_AttackPotion_AbsorbsShieldBeforeReducingHp()
    {
        var (room, _, teamB, playerA, playerB, question) = CreateTestRoom();
        var strategy = new MonsterBattleStrategy();
        room.StatePayload = await strategy.InitializeStateAsync(room);

        var shieldTurn = await strategy.ProcessAnswerAsync(room, playerB, question, true, "shield");
        room.StatePayload = shieldTurn.UpdatedStatePayload;

        var attackTurn = await strategy.ProcessAnswerAsync(room, playerA, question, true, "attack");
        var state = JsonSerializer.Deserialize<MonsterBattleStrategy.MonsterBattleState>(attackTurn.UpdatedStatePayload, JsonOptions)!;
        var enemyMonster = state.Monsters.Single(m => m.TeamId == teamB.Id);

        Assert.Equal(0, enemyMonster.Shield);
        Assert.Equal(
            MonsterBattleStrategy.InitialMonsterHp - (MonsterBattleStrategy.BaseAttackDamage - MonsterBattleStrategy.ShieldPotionAmount),
            enemyMonster.Hp);
    }

    [Fact]
    public async Task ProcessAnswerAsync_ShieldAndHealPotions_RespectMaximumCaps()
    {
        var (room, teamA, teamB, playerA, playerB, question) = CreateTestRoom();
        var strategy = new MonsterBattleStrategy();
        room.StatePayload = await strategy.InitializeStateAsync(room);

        // Damage teamA first so heal has room to restore.
        var attackResult = await strategy.ProcessAnswerAsync(room, playerB, question, true, "attack");
        room.StatePayload = attackResult.UpdatedStatePayload;

        var healResult = await strategy.ProcessAnswerAsync(room, playerA, question, true, "potion:heal");
        room.StatePayload = healResult.UpdatedStatePayload;

        var stateAfterHeal = JsonSerializer.Deserialize<MonsterBattleStrategy.MonsterBattleState>(room.StatePayload, JsonOptions)!;
        Assert.Equal(MonsterBattleStrategy.MaxMonsterHp, stateAfterHeal.Monsters.Single(m => m.TeamId == teamA.Id).Hp);

        // Apply shield 3 times (3 * 15 = 45, capped at MaxShield = 40).
        for (var i = 0; i < 3; i++)
        {
            var shieldResult = await strategy.ProcessAnswerAsync(room, playerB, question, true, "shield");
            room.StatePayload = shieldResult.UpdatedStatePayload;
            room.Status = shieldResult.NextStatus == RoomStatus.Duel ? RoomStatus.Active : shieldResult.NextStatus;
        }

        var stateAfterShield = JsonSerializer.Deserialize<MonsterBattleStrategy.MonsterBattleState>(room.StatePayload, JsonOptions)!;
        var teamBMonster = stateAfterShield.Monsters.Single(m => m.TeamId == teamB.Id);
        // 1st attack + 2nd shield triggered IronShell at charge 3 (reset to 0), 3rd shield charged to 1.
        Assert.Equal(MonsterBattleStrategy.MaxShield, teamBMonster.Shield);
        Assert.Equal(1, teamBMonster.AbilityCharge);
    }

    [Fact]
    public async Task ProcessAnswerAsync_ThirdCorrectAnswer_TriggersFireBreathAbilityBonusDamage()
    {
        var (room, teamA, teamB, playerA, _, question) = CreateTestRoom();
        var strategy = new MonsterBattleStrategy();
        room.StatePayload = await strategy.InitializeStateAsync(room);

        for (var i = 0; i < 3; i++)
        {
            var transition = await strategy.ProcessAnswerAsync(room, playerA, question, true, "attack");
            room.StatePayload = transition.UpdatedStatePayload;
        }

        var state = JsonSerializer.Deserialize<MonsterBattleStrategy.MonsterBattleState>(room.StatePayload, JsonOptions)!;
        var attacker = state.Monsters.Single(m => m.TeamId == teamA.Id);
        var enemy = state.Monsters.Single(m => m.TeamId == teamB.Id);

        // 3 attacks * 20 + FireBreath bonus 10 = 70 damage => 30 HP left.
        Assert.Equal(0, attacker.AbilityCharge);
        Assert.Equal(30, enemy.Hp);
    }

    [Fact]
    public async Task ProcessAnswerAsync_FourthSuccessfulTurn_TriggersDuelAndResolveGrants2xMultiplier()
    {
        var (room, teamA, teamB, playerA, playerB, question) = CreateTestRoom();
        var strategy = new MonsterBattleStrategy();
        room.StatePayload = await strategy.InitializeStateAsync(room);

        // Alternate shields/heals so HP stays high and duel triggers on the 4th successful turn.
        for (var i = 0; i < 3; i++)
        {
            var step = await strategy.ProcessAnswerAsync(room, playerA, question, true, "shield");
            room.StatePayload = step.UpdatedStatePayload;
            Assert.False(step.TriggerDuel);
        }

        var fourthTurn = await strategy.ProcessAnswerAsync(room, playerB, question, true, "shield");
        Assert.True(fourthTurn.TriggerDuel);
        Assert.Equal(RoomStatus.Duel, fourthTurn.NextStatus);
        Assert.NotNull(fourthTurn.Duel);
        Assert.Equal(playerB.Id, fourthTurn.Duel!.ChallengerId);
        Assert.Equal(playerA.Id, fourthTurn.Duel.OpponentId);

        room.Status = fourthTurn.NextStatus;
        room.StatePayload = fourthTurn.UpdatedStatePayload;

        var duelResolved = await strategy.ResolveDuelAsync(room, playerB, playerA, playerA);
        Assert.Equal(RoomStatus.Active, duelResolved.NextStatus);
        Assert.Equal(teamA.Id, duelResolved.WinnerTeamId);
        Assert.Equal(playerA.Id, duelResolved.WinnerPlayerId);

        room.Status = duelResolved.NextStatus;
        room.StatePayload = duelResolved.UpdatedStatePayload;

        var boostedAttack = await strategy.ProcessAnswerAsync(room, playerA, question, true, "attack");
        var finalState = JsonSerializer.Deserialize<MonsterBattleStrategy.MonsterBattleState>(boostedAttack.UpdatedStatePayload, JsonOptions)!;

        // TeamB took 10 FireBreath ability damage on turn 3 (90 HP) and gained 15 shield on turn 4;
        // 2x attack = 40 damage => 15 absorbed + 25 HP damage => 65 HP.
        var teamBMonster = finalState.Monsters.Single(m => m.TeamId == teamB.Id);
        Assert.Equal(0, teamBMonster.Shield);
        Assert.Equal(65, teamBMonster.Hp);
        Assert.Equal(1, finalState.Monsters.Single(m => m.TeamId == teamA.Id).DamageMultiplier);
    }

    [Fact]
    public async Task ProcessAnswerAsync_WhenEnemyHpReachesZero_FinishesGameWithWinner()
    {
        var (room, teamA, teamB, playerA, _, question) = CreateTestRoom();
        var strategy = new MonsterBattleStrategy();
        room.StatePayload = await strategy.InitializeStateAsync(room);

        TurnTransitionResult? lastResult = null;
        for (var i = 0; i < 5; i++)
        {
            lastResult = await strategy.ProcessAnswerAsync(room, playerA, question, true, "attack");
            room.StatePayload = lastResult.UpdatedStatePayload;
            if (lastResult.NextStatus == RoomStatus.Duel)
            {
                // Keep test focused on HP reaching 0 by returning room to active.
                room.Status = RoomStatus.Active;
            }
        }

        Assert.NotNull(lastResult);
        Assert.Equal(RoomStatus.Finished, lastResult!.NextStatus);
        Assert.Equal(teamA.Id, lastResult.WinnerTeamId);

        var finalState = JsonSerializer.Deserialize<MonsterBattleStrategy.MonsterBattleState>(lastResult.UpdatedStatePayload, JsonOptions)!;
        Assert.True(finalState.Monsters.Single(m => m.TeamId == teamB.Id).IsDefeated);
    }

    [Fact]
    public async Task GameOrchestrator_SubmitAnswer_IntegratesWithMonsterBattleStrategy()
    {
        var (room, teamA, teamB, playerA, _, question) = CreateTestRoom();
        room.Status = RoomStatus.Lobby;

        var roomRepo = new FakeRoomRepository();
        await roomRepo.CreateAsync(room);
        var questionRepo = new FakeQuestionRepository();
        questionRepo.Questions.Add(question);
        var realtime = new FakeRealtimeSync();

        var orchestrator = new GameOrchestrator(
            roomRepo,
            questionRepo,
            new IGameModeStrategy[] { new MonsterBattleStrategy() },
            new QuestionDispatcher(questionRepo, realtime),
            new AnswerEvaluator(),
            new AbilityEvaluator(),
            new StateBroadcaster(realtime));

        await orchestrator.StartGameAsync(room.Id);
        var response = await orchestrator.SubmitAnswerAsync(
            room.Id,
            new SubmitAnswerRequest(playerA.Id, question.Id, question.CorrectAnswer));

        Assert.True(response.IsCorrect);
        Assert.Equal(RoomStatus.Active, response.Transition.NextStatus);
        Assert.Equal(MonsterBattleStrategy.CorrectAnswerPoints, teamA.Score);

        var state = JsonSerializer.Deserialize<MonsterBattleStrategy.MonsterBattleState>(response.Transition.UpdatedStatePayload, JsonOptions)!;
        Assert.Equal(MonsterBattleStrategy.InitialMonsterHp - MonsterBattleStrategy.BaseAttackDamage,
            state.Monsters.Single(m => m.TeamId == teamB.Id).Hp);
        Assert.Single(roomRepo.RoundTurns);
    }
}
