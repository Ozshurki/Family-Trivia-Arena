using System.Text.Json;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Strategies;

/// <summary>
/// Implements the Monster Battle game mode: strategic potion selection (attack/shield/heal),
/// monster HP &amp; shields, chargeable monster abilities, and memory/agility duels (<see cref="IDuelTriggerable"/>)
/// that grant a 2x damage multiplier.
/// </summary>
public sealed class MonsterBattleStrategy : IGameModeStrategy, IDuelTriggerable
{
    public const int InitialMonsterHp = 100;
    public const int MaxMonsterHp = 100;
    public const int MaxShield = 40;
    public const int BaseAttackDamage = 20;
    public const int ShieldPotionAmount = 15;
    public const int HealPotionAmount = 20;
    public const int CorrectAnswerPoints = 10;
    public const int DuelWinPoints = 15;
    public const int MonsterAbilityThreshold = 3;
    public const int AbilityBonusDamage = 10;
    public const int AbilityBonusShield = 10;
    public const int AbilityBonusHeal = 10;
    public const int DefaultDuelTurnInterval = 4;
    public const int LowHpDuelThreshold = 40;
    public const int DuelDamageMultiplier = 2;

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly string[] DefaultMonsterNames = ["דרקון האש", "צב הברזל", "שועל היער", "נשר הסערה"];
    private static readonly MonsterAbilityType[] DefaultAbilities =
    [
        MonsterAbilityType.FireBreath,
        MonsterAbilityType.IronShell,
        MonsterAbilityType.Regenerate
    ];

    public GameModeType Mode => GameModeType.Monsters;

    public Task<string> InitializeStateAsync(Room room, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(room);

        var teams = room.Teams.ToList();
        if (teams.Count < 2)
        {
            throw new InvalidOperationException("Monster Battle mode requires at least 2 teams.");
        }

        var monsters = teams
            .Select((team, index) => new MonsterTeamState
            {
                TeamId = team.Id,
                MonsterName = DefaultMonsterNames[index % DefaultMonsterNames.Length],
                Ability = DefaultAbilities[index % DefaultAbilities.Length],
                Hp = InitialMonsterHp,
                MaxHp = MaxMonsterHp,
                Shield = 0,
                AbilityCharge = 0,
                AbilityThreshold = MonsterAbilityThreshold,
                DamageMultiplier = 1,
                CorrectStreak = 0
            })
            .ToList();

        var state = new MonsterBattleState
        {
            TurnNumber = 1,
            SuccessfulTurns = 0,
            DuelTurnInterval = DefaultDuelTurnInterval,
            LowHpDuelTriggered = false,
            LastEvent = "monster_battle_started",
            Monsters = monsters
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
            throw new InvalidOperationException("Player must belong to a team to participate in Monster Battle.");
        }

        var state = DeserializeState(room.StatePayload);
        state.TurnNumber++;

        var attackerMonster = state.Monsters.FirstOrDefault(m => m.TeamId == player.TeamId.Value)
            ?? throw new KeyNotFoundException($"Monster state for team '{player.TeamId}' was not found.");

        if (attackerMonster.IsDefeated)
        {
            throw new InvalidOperationException("Defeated team's monster cannot act.");
        }

        if (!isCorrect)
        {
            attackerMonster.CorrectStreak = 0;
            state.LastEvent = "wrong_answer_missed_potion";
            return Task.FromResult(new TurnTransitionResult(
                RoomStatus.Active,
                SerializeState(state)));
        }

        var playerTeam = room.Teams.FirstOrDefault(t => t.Id == player.TeamId.Value)
            ?? throw new KeyNotFoundException($"Team '{player.TeamId}' was not found in room '{room.Id}'.");

        playerTeam.Score += CorrectAnswerPoints;
        state.SuccessfulTurns++;
        attackerMonster.CorrectStreak++;
        attackerMonster.AbilityCharge++;

        var potion = ParsePotionChoice(selectedOption);
        var targetMonster = SelectTargetEnemyMonster(state, attackerMonster.TeamId);

        ApplyPotionEffect(attackerMonster, targetMonster, potion);
        var abilityTriggered = TryTriggerMonsterAbility(attackerMonster, targetMonster);

        state.LastEvent = abilityTriggered
            ? $"potion_{potion.ToString().ToLowerInvariant()}_and_ability_{attackerMonster.Ability.ToString().ToLowerInvariant()}"
            : $"potion_{potion.ToString().ToLowerInvariant()}_applied";

        var aliveMonsters = state.Monsters.Where(m => !m.IsDefeated).ToList();
        if (aliveMonsters.Count <= 1)
        {
            var winningTeamId = aliveMonsters.Count == 1 ? aliveMonsters[0].TeamId : playerTeam.Id;
            state.LastEvent = "monster_battle_won";
            return Task.FromResult(new TurnTransitionResult(
                RoomStatus.Finished,
                SerializeState(state),
                WinnerTeamId: winningTeamId));
        }

        if (ShouldTriggerDuel(state, aliveMonsters, attackerMonster.TeamId))
        {
            var opponent = FindDuelOpponent(room, state, player.Id, attackerMonster.TeamId);
            if (opponent is not null)
            {
                state.PendingChallengerId = player.Id;
                state.PendingOpponentId = opponent.Id;
                state.LastEvent = "memory_agility_duel_triggered";

                return Task.FromResult(new TurnTransitionResult(
                    RoomStatus.Duel,
                    SerializeState(state),
                    TriggerDuel: true,
                    Duel: new DuelRequest(
                        player.Id,
                        opponent.Id,
                        IsChampionDuel: false,
                        Reason: "memory_agility_duel"),
                    WinnerTeamId: playerTeam.Id));
            }
        }

        return Task.FromResult(new TurnTransitionResult(
            RoomStatus.Active,
            SerializeState(state),
            WinnerTeamId: playerTeam.Id));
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

        if (winner.TeamId is null)
        {
            throw new InvalidOperationException("Duel winner must belong to a team.");
        }

        var state = DeserializeState(room.StatePayload);
        var winnerMonster = state.Monsters.FirstOrDefault(m => m.TeamId == winner.TeamId.Value)
            ?? throw new KeyNotFoundException($"Monster state for team '{winner.TeamId}' was not found.");

        var winnerTeam = room.Teams.FirstOrDefault(t => t.Id == winner.TeamId.Value)
            ?? throw new KeyNotFoundException($"Team '{winner.TeamId}' was not found in room '{room.Id}'.");

        winnerMonster.DamageMultiplier = DuelDamageMultiplier;
        winnerTeam.Score += DuelWinPoints;
        state.PendingChallengerId = null;
        state.PendingOpponentId = null;
        state.LastEvent = "duel_damage_multiplier_granted";

        return Task.FromResult(new TurnTransitionResult(
            RoomStatus.Active,
            SerializeState(state),
            WinnerTeamId: winnerTeam.Id,
            WinnerPlayerId: winner.Id));
    }

    public static MonsterPotionType ParsePotionChoice(string? selectedOption)
    {
        if (string.IsNullOrWhiteSpace(selectedOption))
        {
            return MonsterPotionType.Attack;
        }

        var normalized = selectedOption.Trim().ToLowerInvariant();
        if (normalized is "shield" or "potion:shield")
        {
            return MonsterPotionType.Shield;
        }

        if (normalized is "heal" or "potion:heal")
        {
            return MonsterPotionType.Heal;
        }

        return MonsterPotionType.Attack;
    }

    private static void ApplyPotionEffect(
        MonsterTeamState attacker,
        MonsterTeamState? target,
        MonsterPotionType potion)
    {
        switch (potion)
        {
            case MonsterPotionType.Attack:
                if (target is not null)
                {
                    var damage = BaseAttackDamage * Math.Max(1, attacker.DamageMultiplier);
                    attacker.DamageMultiplier = 1;
                    ApplyDamage(target, damage);
                }
                break;

            case MonsterPotionType.Shield:
                attacker.Shield = Math.Min(MaxShield, attacker.Shield + ShieldPotionAmount);
                break;

            case MonsterPotionType.Heal:
                attacker.Hp = Math.Min(attacker.MaxHp, attacker.Hp + HealPotionAmount);
                break;
        }
    }

    private static bool TryTriggerMonsterAbility(MonsterTeamState attacker, MonsterTeamState? target)
    {
        if (attacker.AbilityCharge < attacker.AbilityThreshold)
        {
            return false;
        }

        attacker.AbilityCharge = 0;

        switch (attacker.Ability)
        {
            case MonsterAbilityType.FireBreath:
                if (target is not null && !target.IsDefeated)
                {
                    ApplyDamage(target, AbilityBonusDamage);
                }
                break;

            case MonsterAbilityType.IronShell:
                attacker.Shield = Math.Min(MaxShield, attacker.Shield + AbilityBonusShield);
                break;

            case MonsterAbilityType.Regenerate:
                attacker.Hp = Math.Min(attacker.MaxHp, attacker.Hp + AbilityBonusHeal);
                break;
        }

        return true;
    }

    private static void ApplyDamage(MonsterTeamState target, int rawDamage)
    {
        var absorbed = Math.Min(target.Shield, rawDamage);
        target.Shield -= absorbed;

        var remainingDamage = rawDamage - absorbed;
        target.Hp = Math.Max(0, target.Hp - remainingDamage);
    }

    private static MonsterTeamState? SelectTargetEnemyMonster(MonsterBattleState state, Guid attackerTeamId) =>
        state.Monsters
            .Where(m => m.TeamId != attackerTeamId && !m.IsDefeated)
            .OrderByDescending(m => m.Hp)
            .FirstOrDefault();

    private static bool ShouldTriggerDuel(
        MonsterBattleState state,
        IReadOnlyCollection<MonsterTeamState> aliveMonsters,
        Guid attackerTeamId)
    {
        if (state.SuccessfulTurns > 0 && state.SuccessfulTurns % state.DuelTurnInterval == 0)
        {
            return true;
        }

        if (!state.LowHpDuelTriggered &&
            aliveMonsters.Any(m => m.TeamId != attackerTeamId && m.Hp <= LowHpDuelThreshold))
        {
            state.LowHpDuelTriggered = true;
            return true;
        }

        return false;
    }

    private static Player? FindDuelOpponent(
        Room room,
        MonsterBattleState state,
        Guid challengerId,
        Guid attackerTeamId)
    {
        var aliveEnemyTeamIds = state.Monsters
            .Where(m => m.TeamId != attackerTeamId && !m.IsDefeated)
            .Select(m => m.TeamId)
            .ToHashSet();

        return room.Players.FirstOrDefault(p =>
            p.Id != challengerId &&
            p.TeamId.HasValue &&
            aliveEnemyTeamIds.Contains(p.TeamId.Value));
    }

    private static MonsterBattleState DeserializeState(string statePayload)
    {
        if (string.IsNullOrWhiteSpace(statePayload) || statePayload == "{}")
        {
            throw new InvalidOperationException("Monster Battle state has not been initialized.");
        }

        return JsonSerializer.Deserialize<MonsterBattleState>(statePayload, JsonOptions)
            ?? throw new InvalidOperationException("Unable to deserialize Monster Battle state.");
    }

    private static string SerializeState(MonsterBattleState state) =>
        JsonSerializer.Serialize(state, JsonOptions);

    public sealed class MonsterBattleState
    {
        public int TurnNumber { get; set; }
        public int SuccessfulTurns { get; set; }
        public int DuelTurnInterval { get; set; } = DefaultDuelTurnInterval;
        public bool LowHpDuelTriggered { get; set; }
        public Guid? PendingChallengerId { get; set; }
        public Guid? PendingOpponentId { get; set; }
        public string? LastEvent { get; set; }
        public List<MonsterTeamState> Monsters { get; set; } = new();
    }

    public sealed class MonsterTeamState
    {
        public Guid TeamId { get; set; }
        public string MonsterName { get; set; } = string.Empty;
        public MonsterAbilityType Ability { get; set; }
        public int Hp { get; set; }
        public int MaxHp { get; set; }
        public int Shield { get; set; }
        public int AbilityCharge { get; set; }
        public int AbilityThreshold { get; set; }
        public int DamageMultiplier { get; set; } = 1;
        public int CorrectStreak { get; set; }
        public bool IsDefeated => Hp <= 0;
    }
}

public enum MonsterPotionType
{
    Attack,
    Shield,
    Heal
}

public enum MonsterAbilityType
{
    FireBreath,
    IronShell,
    Regenerate
}
