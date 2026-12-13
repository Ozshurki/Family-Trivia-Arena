using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Interfaces;

/// <summary>
/// ISP capability for game modes driven by server-authoritative timers (<c>PeriodicTimer</c>).
/// </summary>
public interface ITimeSensitive
{
    Task<ActionTransitionResult> OnTimerTickAsync(
        Room room,
        DateTimeOffset utcNow,
        CancellationToken cancellationToken = default);
}
