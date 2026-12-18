using FamilyTrivia.Core.DTOs;
using FamilyTrivia.Core.Entities;

namespace FamilyTrivia.Core.Interfaces;

/// <summary>
/// Capability interface (ISP) for memory card-matching game strategies.
/// </summary>
public interface IMemoryMatchable
{
    Task<MemoryFlipPairResponse> FlipPairAsync(
        Room room,
        Player player,
        int firstIndex,
        int secondIndex,
        CancellationToken cancellationToken = default);
}
