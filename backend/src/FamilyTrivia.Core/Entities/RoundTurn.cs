namespace FamilyTrivia.Core.Entities;

/// <summary>
/// Records a single turn or duel outcome (<c>public.round_turns</c>).
/// </summary>
public sealed class RoundTurn
{
    public Guid Id { get; set; }
    public Guid RoomId { get; set; }
    public Guid? QuestionId { get; set; }
    public bool IsDuel { get; set; }
    public Guid ChallengerId { get; set; }
    public Guid? OpponentId { get; set; }
    public Guid? WinnerTeamId { get; set; }
    public Guid? WinnerPlayerId { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
