using FamilyTrivia.Core.Enums;

namespace FamilyTrivia.Core.Entities;

/// <summary>
/// Represents a game room (<c>public.rooms</c>).
/// </summary>
public sealed class Room
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public GameModeType GameMode { get; set; }
    public RoomStatus Status { get; set; } = RoomStatus.Lobby;
    public string SettingsPayload { get; set; } = "{}";
    public string StatePayload { get; set; } = "{}";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<Team> Teams { get; set; } = new List<Team>();
    public ICollection<Player> Players { get; set; } = new List<Player>();
}
