using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Services;

/// <summary>
/// Broadcasts game state transitions and real-time events to connected clients (SRP).
/// </summary>
public sealed class StateBroadcaster
{
    private readonly IRealtimeSync _realtimeSync;

    public StateBroadcaster(IRealtimeSync realtimeSync)
    {
        _realtimeSync = realtimeSync;
    }

    public Task BroadcastGameStartedAsync(
        Guid roomId,
        string statePayload,
        CancellationToken cancellationToken = default) =>
        _realtimeSync.BroadcastRoomEventAsync(
            roomId,
            "game_started",
            new { roomId, statePayload },
            cancellationToken);

    public Task BroadcastTransitionAsync(
        Guid roomId,
        TurnTransitionResult transition,
        CancellationToken cancellationToken = default) =>
        _realtimeSync.BroadcastRoomEventAsync(
            roomId,
            "turn_transition",
            transition,
            cancellationToken);

    public Task BroadcastActionAsync(
        Guid roomId,
        ActionTransitionResult actionResult,
        CancellationToken cancellationToken = default)
    {
        var eventName = string.IsNullOrWhiteSpace(actionResult.BroadcastEvent)
            ? "action_transition"
            : actionResult.BroadcastEvent;

        return _realtimeSync.BroadcastRoomEventAsync(
            roomId,
            eventName,
            actionResult,
            cancellationToken);
    }
}
