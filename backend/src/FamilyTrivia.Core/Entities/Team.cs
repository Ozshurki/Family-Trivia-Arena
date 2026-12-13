namespace FamilyTrivia.Core.Entities;

/// <summary>
/// Represents a team within a room (<c>public.teams</c>).
/// </summary>
public sealed class Team
{
    public Guid Id { get; set; }
    public Guid RoomId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Color { get; set; } = string.Empty;
    public int Score { get; set; }
}
