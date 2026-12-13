using FamilyTrivia.Core.Enums;

namespace FamilyTrivia.Core.Entities;

/// <summary>
/// Represents a participant in a room (<c>public.players</c>).
/// </summary>
public sealed class Player
{
    public Guid Id { get; set; }
    public Guid RoomId { get; set; }
    public Guid? TeamId { get; set; }
    public Guid AuthUserId { get; set; }
    public string Nickname { get; set; } = string.Empty;
    public string Avatar { get; set; } = string.Empty;
    public AgeGroupType AgeGroup { get; set; }
    public bool IsHost { get; set; }
}
