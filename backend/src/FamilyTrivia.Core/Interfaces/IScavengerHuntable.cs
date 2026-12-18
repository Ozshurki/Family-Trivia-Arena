using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Interfaces;

/// <summary>
/// Capability interface (ISP) for real-time Scavenger Hunt item claiming.
/// </summary>
public interface IScavengerHuntable
{
    Task<TurnTransitionResult> ClaimFoundAsync(
        Room room,
        Player player,
        CancellationToken cancellationToken = default);
}
