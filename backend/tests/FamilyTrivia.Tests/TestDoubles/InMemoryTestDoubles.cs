using FamilyTrivia.Core.DTOs;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Tests.TestDoubles;

internal sealed class FakeRoomRepository : IRoomRepository
{
    public Dictionary<Guid, Room> Rooms { get; } = new();
    public List<RoundTurn> RoundTurns { get; } = new();

    public Task<Room?> GetByIdAsync(Guid roomId, CancellationToken cancellationToken = default) =>
        Task.FromResult(Rooms.GetValueOrDefault(roomId));

    public Task<Room?> GetByCodeAsync(string code, CancellationToken cancellationToken = default) =>
        Task.FromResult(Rooms.Values.FirstOrDefault(r => r.Code == code));

    public Task<IReadOnlyList<Room>> GetLobbyRoomsAsync(CancellationToken cancellationToken = default)
    {
        IReadOnlyList<Room> lobby = Rooms.Values
            .Where(r => r.Status == RoomStatus.Lobby)
            .OrderByDescending(r => r.CreatedAt)
            .ToList();
        return Task.FromResult(lobby);
    }

    public Task<IReadOnlyList<Room>> GetActiveRoomsAsync(CancellationToken cancellationToken = default)
    {
        IReadOnlyList<Room> active = Rooms.Values
            .Where(r => r.Status is RoomStatus.Active or RoomStatus.Duel or RoomStatus.ChampionDuel)
            .ToList();
        return Task.FromResult(active);
    }

    public Task<Room> CreateAsync(Room room, CancellationToken cancellationToken = default)
    {
        Rooms[room.Id] = room;
        return Task.FromResult(room);
    }

    public Task UpdateAsync(Room room, CancellationToken cancellationToken = default)
    {
        Rooms[room.Id] = room;
        return Task.CompletedTask;
    }

    public Task<Team> AddTeamAsync(Team team, CancellationToken cancellationToken = default)
    {
        Rooms[team.RoomId].Teams.Add(team);
        return Task.FromResult(team);
    }

    public Task UpdateTeamScoreAsync(Guid teamId, int score, CancellationToken cancellationToken = default)
    {
        var team = Rooms.Values.SelectMany(r => r.Teams).First(t => t.Id == teamId);
        team.Score = score;
        return Task.CompletedTask;
    }

    public Task<Player> AddPlayerAsync(Player player, CancellationToken cancellationToken = default)
    {
        Rooms[player.RoomId].Players.Add(player);
        return Task.FromResult(player);
    }

    public Task UpdatePlayerTeamAsync(Guid playerId, Guid? teamId, CancellationToken cancellationToken = default)
    {
        var player = Rooms.Values.SelectMany(r => r.Players).First(p => p.Id == playerId);
        player.TeamId = teamId;
        return Task.CompletedTask;
    }

    public Task AddRoundTurnAsync(RoundTurn turn, CancellationToken cancellationToken = default)
    {
        RoundTurns.Add(turn);
        return Task.CompletedTask;
    }

    public Task DeleteRoomAsync(Guid roomId, CancellationToken cancellationToken = default)
    {
        Rooms.Remove(roomId);
        return Task.CompletedTask;
    }

    public Task<int> DeleteRoomsCreatedBeforeAsync(DateTimeOffset cutoffUtc, CancellationToken cancellationToken = default)
    {
        var expiredIds = Rooms.Values
            .Where(r => r.CreatedAt < cutoffUtc)
            .Select(r => r.Id)
            .ToList();

        foreach (var id in expiredIds)
        {
            Rooms.Remove(id);
        }

        return Task.FromResult(expiredIds.Count);
    }
}

internal sealed class FakeQuestionRepository : IQuestionRepository
{
    public List<Question> Questions { get; } = new();

    public Task<Question?> GetByIdAsync(Guid questionId, CancellationToken cancellationToken = default) =>
        Task.FromResult(Questions.FirstOrDefault(q => q.Id == questionId));

    public Task<Question?> GetRandomAsync(
        AgeGroupType ageGroup,
        QuestionType? type = null,
        CancellationToken cancellationToken = default)
    {
        var match = Questions.FirstOrDefault(q => q.AgeGroup == ageGroup && (!type.HasValue || q.Type == type.Value));
        return Task.FromResult(match);
    }
}

internal sealed class FakeRealtimeSync : IRealtimeSync
{
    public List<(Guid RoomId, string EventName, object Payload)> Events { get; } = new();
    public List<(Guid RoomId, QuestionDto Question)> BroadcastedQuestions { get; } = new();

    public Task BroadcastRoomEventAsync(
        Guid roomId,
        string eventName,
        object payload,
        CancellationToken cancellationToken = default)
    {
        Events.Add((roomId, eventName, payload));
        return Task.CompletedTask;
    }

    public Task BroadcastQuestionAsync(
        Guid roomId,
        QuestionDto question,
        CancellationToken cancellationToken = default)
    {
        BroadcastedQuestions.Add((roomId, question));
        return Task.CompletedTask;
    }
}

internal sealed class FakeFullStrategy :
    IGameModeStrategy,
    IDuelTriggerable,
    ITimeSensitive,
    IRealtimePositionSyncable,
    IChampionDuelable
{
    public FakeFullStrategy(GameModeType mode) => Mode = mode;

    public GameModeType Mode { get; }
    public bool? LastEvaluatedCorrectness { get; private set; }

    public Task<string> InitializeStateAsync(Room room, CancellationToken cancellationToken = default) =>
        Task.FromResult("""{"initialized":true}""");

    public Task<TurnTransitionResult> ProcessAnswerAsync(
        Room room,
        Player player,
        Question question,
        bool isCorrect,
        string? selectedOption,
        CancellationToken cancellationToken = default)
    {
        LastEvaluatedCorrectness = isCorrect;
        return Task.FromResult(new TurnTransitionResult(
            RoomStatus.Active,
            $$"""{"lastPlayer":"{{player.Id}}","isCorrect":{{isCorrect.ToString().ToLowerInvariant()}}}""",
            TriggerDuel: false,
            WinnerTeamId: isCorrect ? player.TeamId : null));
    }

    public Task<TurnTransitionResult> ResolveDuelAsync(
        Room room,
        Player challenger,
        Player opponent,
        Player winner,
        CancellationToken cancellationToken = default) =>
        Task.FromResult(new TurnTransitionResult(
            RoomStatus.Active,
            """{"duelResolved":true}""",
            TriggerDuel: true,
            WinnerTeamId: winner.TeamId,
            WinnerPlayerId: winner.Id));

    public Task<ActionTransitionResult> OnTimerTickAsync(
        Room room,
        DateTimeOffset utcNow,
        CancellationToken cancellationToken = default) =>
        Task.FromResult(new ActionTransitionResult(
            true,
            RoomStatus.Active,
            """{"ticked":true}""",
            BroadcastEvent: "timer_tick"));

    public Task<ActionTransitionResult> ProcessPositionUpdateAsync(
        Room room,
        PlayerPosition position,
        CancellationToken cancellationToken = default) =>
        Task.FromResult(new ActionTransitionResult(
            true,
            RoomStatus.Active,
            $$"""{"x":{{position.X}},"y":{{position.Y}}}""",
            BroadcastEvent: "position_updated"));

    public Task<ActionTransitionResult> ProcessAbilityAsync(
        Room room,
        AbilityAction action,
        CancellationToken cancellationToken = default) =>
        Task.FromResult(new ActionTransitionResult(
            true,
            RoomStatus.Active,
            $$"""{"ability":"{{action.AbilityType}}"}""",
            BroadcastEvent: "ability_activated"));

    public Task<TurnTransitionResult> StartChampionDuelAsync(
        Room room,
        Team winningTeam,
        CancellationToken cancellationToken = default) =>
        Task.FromResult(new TurnTransitionResult(
            RoomStatus.ChampionDuel,
            """{"championDuel":true}""",
            TriggerDuel: true,
            WinnerTeamId: winningTeam.Id));

    public Task<TurnTransitionResult> ResolveChampionDuelAsync(
        Room room,
        Player winner,
        CancellationToken cancellationToken = default) =>
        Task.FromResult(new TurnTransitionResult(
            RoomStatus.Finished,
            """{"championResolved":true}""",
            TriggerDuel: true,
            WinnerTeamId: winner.TeamId,
            WinnerPlayerId: winner.Id));
}

internal sealed class FakeBasicStrategy : IGameModeStrategy
{
    public FakeBasicStrategy(GameModeType mode) => Mode = mode;

    public GameModeType Mode { get; }

    public Task<string> InitializeStateAsync(Room room, CancellationToken cancellationToken = default) =>
        Task.FromResult("""{"basic":true}""");

    public Task<TurnTransitionResult> ProcessAnswerAsync(
        Room room,
        Player player,
        Question question,
        bool isCorrect,
        string? selectedOption,
        CancellationToken cancellationToken = default) =>
        Task.FromResult(new TurnTransitionResult(RoomStatus.Active, """{"basicTurn":true}"""));
}
