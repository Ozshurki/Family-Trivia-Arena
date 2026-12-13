using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Services;

/// <summary>
/// Validates and delegates real-time map positions and targeted abilities (SRP).
/// </summary>
public sealed class AbilityEvaluator
{
    public Task<ActionTransitionResult> EvaluatePositionAsync(
        IRealtimePositionSyncable strategy,
        Room room,
        PlayerPosition position,
        CancellationToken cancellationToken = default)
    {
        if (room.Players.All(p => p.Id != position.PlayerId))
        {
            throw new KeyNotFoundException($"Player '{position.PlayerId}' is not in room '{room.Id}'.");
        }

        return strategy.ProcessPositionUpdateAsync(room, position, cancellationToken);
    }

    public Task<ActionTransitionResult> EvaluateAbilityAsync(
        IRealtimePositionSyncable strategy,
        Room room,
        AbilityAction action,
        CancellationToken cancellationToken = default)
    {
        if (room.Players.All(p => p.Id != action.SourcePlayerId))
        {
            throw new KeyNotFoundException($"Source player '{action.SourcePlayerId}' is not in room '{room.Id}'.");
        }

        if (action.TargetPlayerId.HasValue && room.Players.All(p => p.Id != action.TargetPlayerId.Value))
        {
            throw new KeyNotFoundException($"Target player '{action.TargetPlayerId}' is not in room '{room.Id}'.");
        }

        return strategy.ProcessAbilityAsync(room, action, cancellationToken);
    }
}
