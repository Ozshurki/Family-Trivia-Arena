using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Interfaces;

/// <summary>
/// ISP capability for modes that culminate in a Champion Intra-Team Duel between winning teammates.
/// </summary>
public interface IChampionDuelable
{
    Task<TurnTransitionResult> StartChampionDuelAsync(
        Room room,
        Team winningTeam,
        CancellationToken cancellationToken = default);

    Task<TurnTransitionResult> ResolveChampionDuelAsync(
        Room room,
        Player winner,
        CancellationToken cancellationToken = default);
}
