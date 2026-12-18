using FamilyTrivia.Core.Entities;

namespace FamilyTrivia.Core.Interfaces;

/// <summary>
/// Capability interface (ISP) for board strategies where players explicitly target a tile before answering.
/// </summary>
public interface ITileTargetable
{
    void SelectTargetTile(Room room, Guid playerId, int tileIndex);
}
