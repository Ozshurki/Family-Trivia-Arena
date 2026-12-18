using FamilyTrivia.Core.DTOs;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Services;

/// <summary>
/// Coordinates game flow across all strategies via <see cref="IGameModeStrategy"/> and narrow ISP interfaces.
/// Never branches on <c>game_mode</c> (OCP &amp; LSP).
/// </summary>
public sealed class GameOrchestrator
{
    private readonly IRoomRepository _roomRepository;
    private readonly IQuestionRepository _questionRepository;
    private readonly IReadOnlyDictionary<GameModeType, IGameModeStrategy> _strategies;
    private readonly QuestionDispatcher _questionDispatcher;
    private readonly AnswerEvaluator _answerEvaluator;
    private readonly AbilityEvaluator _abilityEvaluator;
    private readonly StateBroadcaster _stateBroadcaster;

    public GameOrchestrator(
        IRoomRepository roomRepository,
        IQuestionRepository questionRepository,
        IEnumerable<IGameModeStrategy> strategies,
        QuestionDispatcher questionDispatcher,
        AnswerEvaluator answerEvaluator,
        AbilityEvaluator abilityEvaluator,
        StateBroadcaster stateBroadcaster)
    {
        _roomRepository = roomRepository;
        _questionRepository = questionRepository;
        _strategies = strategies.ToDictionary(s => s.Mode);
        _questionDispatcher = questionDispatcher;
        _answerEvaluator = answerEvaluator;
        _abilityEvaluator = abilityEvaluator;
        _stateBroadcaster = stateBroadcaster;
    }

    public async Task<Room> StartGameAsync(Guid roomId, CancellationToken cancellationToken = default)
    {
        var room = await GetRoomOrThrowAsync(roomId, cancellationToken);
        if (room.Status != RoomStatus.Lobby)
        {
            throw new InvalidOperationException("Game can only be started from lobby.");
        }

        var strategy = GetStrategy(room.GameMode);
        room.StatePayload = await strategy.InitializeStateAsync(room, cancellationToken);
        room.Status = RoomStatus.Active;

        await _roomRepository.UpdateAsync(room, cancellationToken);
        await _stateBroadcaster.BroadcastGameStartedAsync(room.Id, room.StatePayload, cancellationToken);
        return room;
    }

    public async Task<Room> RestartRoomAsync(
        Guid roomId,
        RestartGameRequest request,
        CancellationToken cancellationToken = default)
    {
        var room = await GetRoomOrThrowAsync(roomId, cancellationToken);

        foreach (var team in room.Teams)
        {
            team.Score = 0;
            await _roomRepository.UpdateTeamScoreAsync(team.Id, 0, cancellationToken);
        }

        if (request.NextGameMode.HasValue)
        {
            room.GameMode = request.NextGameMode.Value;
        }

        if (request.ResetTeams)
        {
            foreach (var player in room.Players)
            {
                player.TeamId = null;
                await _roomRepository.UpdatePlayerTeamAsync(player.Id, null, cancellationToken);
            }

            room.Status = RoomStatus.Lobby;
            room.StatePayload = "{}";
            await _roomRepository.UpdateAsync(room, cancellationToken);
            await _stateBroadcaster.BroadcastTransitionAsync(
                room.Id,
                new TurnTransitionResult(RoomStatus.Lobby, room.StatePayload),
                cancellationToken);
            return room;
        }

        var strategy = GetStrategy(room.GameMode);
        room.StatePayload = await strategy.InitializeStateAsync(room, cancellationToken);
        room.Status = RoomStatus.Active;

        await _roomRepository.UpdateAsync(room, cancellationToken);
        await _stateBroadcaster.BroadcastTransitionAsync(
            room.Id,
            new TurnTransitionResult(RoomStatus.Active, room.StatePayload),
            cancellationToken);

        return room;
    }

    public async Task<MemoryFlipPairResponse> FlipMemoryPairAsync(
        Guid roomId,
        MemoryFlipPairRequest request,
        CancellationToken cancellationToken = default)
    {
        var room = await GetRoomOrThrowAsync(roomId, cancellationToken);
        var player = room.Players.FirstOrDefault(p => p.Id == request.PlayerId)
            ?? throw new KeyNotFoundException($"Player '{request.PlayerId}' was not found in room '{roomId}'.");

        var memoryStrategy = GetStrategy(room.GameMode) as IMemoryMatchable
            ?? throw new InvalidOperationException($"Game mode '{room.GameMode}' does not support Memory card flipping.");

        var result = await memoryStrategy.FlipPairAsync(
            room,
            player,
            request.FirstIndex,
            request.SecondIndex,
            cancellationToken);

        room.Status = result.Transition.NextStatus;
        room.StatePayload = result.Transition.UpdatedStatePayload;

        if (result.Matched && player.TeamId.HasValue)
        {
            var team = room.Teams.FirstOrDefault(t => t.Id == player.TeamId.Value);
            if (team is not null)
            {
                await _roomRepository.UpdateTeamScoreAsync(team.Id, team.Score, cancellationToken);
            }
        }

        await _roomRepository.UpdateAsync(room, cancellationToken);
        await _stateBroadcaster.BroadcastTransitionAsync(room.Id, result.Transition, cancellationToken);

        return result;
    }

    public async Task<TurnTransitionResult> ClaimScavengerItemAsync(
        Guid roomId,
        ScavengerClaimRequest request,
        CancellationToken cancellationToken = default)
    {
        var room = await GetRoomOrThrowAsync(roomId, cancellationToken);
        var player = room.Players.FirstOrDefault(p => p.Id == request.PlayerId)
            ?? throw new KeyNotFoundException($"Player '{request.PlayerId}' was not found in room '{roomId}'.");

        var scavengerStrategy = GetStrategy(room.GameMode) as IScavengerHuntable
            ?? throw new InvalidOperationException($"Game mode '{room.GameMode}' does not support Scavenger Hunt.");

        var transition = await scavengerStrategy.ClaimFoundAsync(room, player, cancellationToken);

        room.Status = transition.NextStatus;
        room.StatePayload = transition.UpdatedStatePayload;

        if (player.TeamId.HasValue)
        {
            var team = room.Teams.FirstOrDefault(t => t.Id == player.TeamId.Value);
            if (team is not null)
            {
                await _roomRepository.UpdateTeamScoreAsync(team.Id, team.Score, cancellationToken);
            }
        }

        await _roomRepository.UpdateAsync(room, cancellationToken);
        await _stateBroadcaster.BroadcastTransitionAsync(room.Id, transition, cancellationToken);

        return transition;
    }

    public async Task<QuestionDto> DispatchQuestionAsync(
        Guid roomId,
        DispatchQuestionRequest request,
        CancellationToken cancellationToken = default)
    {
        var room = await GetRoomOrThrowAsync(roomId, cancellationToken);
        var player = room.Players.FirstOrDefault(p => p.Id == request.PlayerId)
            ?? throw new KeyNotFoundException($"Player '{request.PlayerId}' was not found in room '{roomId}'.");

        return await _questionDispatcher.DispatchQuestionAsync(
            room.Id,
            player.AgeGroup,
            request.PreferredType,
            cancellationToken,
            request.ExcludeQuestionIds);
    }

    public async Task<SubmitAnswerResponse> SubmitAnswerAsync(
        Guid roomId,
        SubmitAnswerRequest request,
        CancellationToken cancellationToken = default)
    {
        var room = await GetRoomOrThrowAsync(roomId, cancellationToken);
        var player = room.Players.FirstOrDefault(p => p.Id == request.PlayerId)
            ?? throw new KeyNotFoundException($"Player '{request.PlayerId}' was not found in room '{roomId}'.");

        var question = await _questionRepository.GetByIdAsync(request.QuestionId, cancellationToken)
            ?? throw new KeyNotFoundException($"Question '{request.QuestionId}' was not found.");

        var isCorrect = _answerEvaluator.Evaluate(question, request.SelectedOption);
        var strategy = GetStrategy(room.GameMode);

        if (strategy is ITileTargetable tileTargetable && request.TargetTileIndex.HasValue)
        {
            tileTargetable.SelectTargetTile(room, player.Id, request.TargetTileIndex.Value);
        }

        var transition = await strategy.ProcessAnswerAsync(
            room,
            player,
            question,
            isCorrect,
            request.SelectedOption,
            cancellationToken);

        room.Status = transition.NextStatus;
        room.StatePayload = transition.UpdatedStatePayload;

        await _roomRepository.UpdateAsync(room, cancellationToken);
        await _roomRepository.AddRoundTurnAsync(
            new RoundTurn
            {
                Id = Guid.NewGuid(),
                RoomId = room.Id,
                QuestionId = question.Id,
                IsDuel = transition.TriggerDuel,
                ChallengerId = player.Id,
                OpponentId = transition.Duel?.OpponentId,
                WinnerTeamId = transition.WinnerTeamId,
                WinnerPlayerId = transition.WinnerPlayerId,
                CreatedAt = DateTimeOffset.UtcNow
            },
            cancellationToken);

        await _stateBroadcaster.BroadcastTransitionAsync(room.Id, transition, cancellationToken);
        return new SubmitAnswerResponse(isCorrect, transition);
    }

    public async Task<TurnTransitionResult> ResolveDuelAsync(
        Guid roomId,
        ResolveDuelRequest request,
        CancellationToken cancellationToken = default)
    {
        var room = await GetRoomOrThrowAsync(roomId, cancellationToken);
        var duelStrategy = GetStrategy(room.GameMode) as IDuelTriggerable
            ?? throw new InvalidOperationException($"Game mode '{room.GameMode}' does not support duels.");

        var challenger = room.Players.FirstOrDefault(p => p.Id == request.ChallengerId)
            ?? throw new KeyNotFoundException($"Challenger '{request.ChallengerId}' not found.");
        var opponent = room.Players.FirstOrDefault(p => p.Id == request.OpponentId)
            ?? throw new KeyNotFoundException($"Opponent '{request.OpponentId}' not found.");
        var winner = room.Players.FirstOrDefault(p => p.Id == request.WinnerPlayerId)
            ?? throw new KeyNotFoundException($"Winner '{request.WinnerPlayerId}' not found.");

        var transition = await duelStrategy.ResolveDuelAsync(room, challenger, opponent, winner, cancellationToken);

        room.Status = transition.NextStatus;
        room.StatePayload = transition.UpdatedStatePayload;

        await _roomRepository.UpdateAsync(room, cancellationToken);
        await _roomRepository.AddRoundTurnAsync(
            new RoundTurn
            {
                Id = Guid.NewGuid(),
                RoomId = room.Id,
                IsDuel = true,
                ChallengerId = challenger.Id,
                OpponentId = opponent.Id,
                WinnerTeamId = transition.WinnerTeamId,
                WinnerPlayerId = winner.Id,
                CreatedAt = DateTimeOffset.UtcNow
            },
            cancellationToken);

        await _stateBroadcaster.BroadcastTransitionAsync(room.Id, transition, cancellationToken);
        return transition;
    }

    public async Task<TurnTransitionResult> StartChampionDuelAsync(
        Guid roomId,
        Guid winningTeamId,
        CancellationToken cancellationToken = default)
    {
        var room = await GetRoomOrThrowAsync(roomId, cancellationToken);
        var championStrategy = GetStrategy(room.GameMode) as IChampionDuelable
            ?? throw new InvalidOperationException($"Game mode '{room.GameMode}' does not support Champion Duel.");

        var winningTeam = room.Teams.FirstOrDefault(t => t.Id == winningTeamId)
            ?? throw new KeyNotFoundException($"Team '{winningTeamId}' not found in room '{roomId}'.");

        var transition = await championStrategy.StartChampionDuelAsync(room, winningTeam, cancellationToken);
        room.Status = transition.NextStatus;
        room.StatePayload = transition.UpdatedStatePayload;

        await _roomRepository.UpdateAsync(room, cancellationToken);
        await _stateBroadcaster.BroadcastTransitionAsync(room.Id, transition, cancellationToken);
        return transition;
    }

    public async Task<TurnTransitionResult> ResolveChampionDuelAsync(
        Guid roomId,
        ResolveChampionDuelRequest request,
        CancellationToken cancellationToken = default)
    {
        var room = await GetRoomOrThrowAsync(roomId, cancellationToken);
        var championStrategy = GetStrategy(room.GameMode) as IChampionDuelable
            ?? throw new InvalidOperationException($"Game mode '{room.GameMode}' does not support Champion Duel.");

        var winner = room.Players.FirstOrDefault(p => p.Id == request.WinnerPlayerId)
            ?? throw new KeyNotFoundException($"Player '{request.WinnerPlayerId}' not found in room '{roomId}'.");

        var transition = await championStrategy.ResolveChampionDuelAsync(room, winner, cancellationToken);
        room.Status = transition.NextStatus;
        room.StatePayload = transition.UpdatedStatePayload;

        await _roomRepository.UpdateAsync(room, cancellationToken);
        await _roomRepository.AddRoundTurnAsync(
            new RoundTurn
            {
                Id = Guid.NewGuid(),
                RoomId = room.Id,
                IsDuel = true,
                ChallengerId = winner.Id,
                WinnerTeamId = winner.TeamId,
                WinnerPlayerId = winner.Id,
                CreatedAt = DateTimeOffset.UtcNow
            },
            cancellationToken);

        await _stateBroadcaster.BroadcastTransitionAsync(room.Id, transition, cancellationToken);
        return transition;
    }

    public async Task<ActionTransitionResult> ProcessPositionUpdateAsync(
        Guid roomId,
        PlayerPosition position,
        CancellationToken cancellationToken = default)
    {
        var room = await GetRoomOrThrowAsync(roomId, cancellationToken);
        var syncable = GetStrategy(room.GameMode) as IRealtimePositionSyncable
            ?? throw new InvalidOperationException($"Game mode '{room.GameMode}' does not support position sync.");

        var result = await _abilityEvaluator.EvaluatePositionAsync(syncable, room, position, cancellationToken);
        if (result.Accepted)
        {
            room.Status = result.NextStatus;
            room.StatePayload = result.UpdatedStatePayload;
            await _roomRepository.UpdateAsync(room, cancellationToken);
            await _stateBroadcaster.BroadcastActionAsync(room.Id, result, cancellationToken);
        }

        return result;
    }

    public async Task<ActionTransitionResult> ProcessAbilityAsync(
        Guid roomId,
        AbilityAction action,
        CancellationToken cancellationToken = default)
    {
        var room = await GetRoomOrThrowAsync(roomId, cancellationToken);
        var syncable = GetStrategy(room.GameMode) as IRealtimePositionSyncable
            ?? throw new InvalidOperationException($"Game mode '{room.GameMode}' does not support abilities.");

        var result = await _abilityEvaluator.EvaluateAbilityAsync(syncable, room, action, cancellationToken);
        if (result.Accepted)
        {
            room.Status = result.NextStatus;
            room.StatePayload = result.UpdatedStatePayload;
            await _roomRepository.UpdateAsync(room, cancellationToken);
            await _stateBroadcaster.BroadcastActionAsync(room.Id, result, cancellationToken);
        }

        return result;
    }

    public async Task<ActionTransitionResult?> ProcessTimerTickAsync(
        Room room,
        DateTimeOffset utcNow,
        CancellationToken cancellationToken = default)
    {
        if (!_strategies.TryGetValue(room.GameMode, out var strategy) || strategy is not ITimeSensitive timeSensitive)
        {
            return null;
        }

        var result = await timeSensitive.OnTimerTickAsync(room, utcNow, cancellationToken);
        if (result.Accepted)
        {
            room.Status = result.NextStatus;
            room.StatePayload = result.UpdatedStatePayload;
            await _roomRepository.UpdateAsync(room, cancellationToken);
            await _stateBroadcaster.BroadcastActionAsync(room.Id, result, cancellationToken);
        }

        return result;
    }

    private async Task<Room> GetRoomOrThrowAsync(Guid roomId, CancellationToken cancellationToken) =>
        await _roomRepository.GetByIdAsync(roomId, cancellationToken)
        ?? throw new KeyNotFoundException($"Room '{roomId}' was not found.");

    private IGameModeStrategy GetStrategy(GameModeType mode) =>
        _strategies.TryGetValue(mode, out var strategy)
            ? strategy
            : throw new InvalidOperationException($"No strategy registered for game mode '{mode}'.");
}
