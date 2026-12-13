using FamilyTrivia.Core.DTOs;

namespace FamilyTrivia.Core.Interfaces;

/// <summary>
/// Abstraction for pushing real-time broadcasts and safe question payloads to clients (DIP).
/// </summary>
public interface IRealtimeSync
{
    Task BroadcastRoomEventAsync(
        Guid roomId,
        string eventName,
        object payload,
        CancellationToken cancellationToken = default);

    Task BroadcastQuestionAsync(
        Guid roomId,
        QuestionDto question,
        CancellationToken cancellationToken = default);
}
