using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Interfaces;

/// <summary>
/// ISP capability for real-time 2D arena modes that validate player movement and targeted abilities.
/// </summary>
public interface IRealtimePositionSyncable
{
    Task<ActionTransitionResult> ProcessPositionUpdateAsync(
        Room room,
        PlayerPosition position,
        CancellationToken cancellationToken = default);

    Task<ActionTransitionResult> ProcessAbilityAsync(
        Room room,
        AbilityAction action,
        CancellationToken cancellationToken = default);
}
