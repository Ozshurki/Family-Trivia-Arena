using FamilyTrivia.Core.Entities;

namespace FamilyTrivia.Core.Interfaces;

/// <summary>
/// Persistence abstraction for rooms, teams, players, and round turns (DIP).
/// </summary>
public interface IRoomRepository
{
    Task<Room?> GetByIdAsync(Guid roomId, CancellationToken cancellationToken = default);
    Task<Room?> GetByCodeAsync(string code, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Room>> GetLobbyRoomsAsync(CancellationToken cancellationToken = default);
    Task<IReadOnlyList<Room>> GetActiveRoomsAsync(CancellationToken cancellationToken = default);
    Task<Room> CreateAsync(Room room, CancellationToken cancellationToken = default);
    Task UpdateAsync(Room room, CancellationToken cancellationToken = default);
    Task<Team> AddTeamAsync(Team team, CancellationToken cancellationToken = default);
    Task UpdateTeamScoreAsync(Guid teamId, int score, CancellationToken cancellationToken = default);
    Task<Player> AddPlayerAsync(Player player, CancellationToken cancellationToken = default);
    Task UpdatePlayerTeamAsync(Guid playerId, Guid? teamId, CancellationToken cancellationToken = default);
    Task AddRoundTurnAsync(RoundTurn turn, CancellationToken cancellationToken = default);
    Task DeleteRoomAsync(Guid roomId, CancellationToken cancellationToken = default);
    Task<int> DeleteRoomsCreatedBeforeAsync(DateTimeOffset cutoffUtc, CancellationToken cancellationToken = default);
}
