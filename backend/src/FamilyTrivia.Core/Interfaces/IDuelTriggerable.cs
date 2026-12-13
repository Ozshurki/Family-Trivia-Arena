using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Interfaces;

/// <summary>
/// ISP capability for game modes that trigger and resolve 1v1 duels.
/// </summary>
public interface IDuelTriggerable
{
    Task<TurnTransitionResult> ResolveDuelAsync(
        Room room,
        Player challenger,
        Player opponent,
        Player winner,
        CancellationToken cancellationToken = default);
}
