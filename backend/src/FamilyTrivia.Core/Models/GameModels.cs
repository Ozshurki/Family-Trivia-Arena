using FamilyTrivia.Core.Enums;

namespace FamilyTrivia.Core.Models;

/// <summary>
/// Typed room configuration extracted from <c>rooms.settings_payload</c>.
/// </summary>
public sealed record RoomSettings(
    bool EnableAgeCaptureChallenges = false,
    int MemoryGridSize = 24);

/// <summary>
/// Details for initiating a 1v1 or Champion Intra-Team Duel.
/// </summary>
public sealed record DuelRequest(
    Guid ChallengerId,
    Guid? OpponentId = null,
    bool IsChampionDuel = false,
    string Reason = "");

/// <summary>
/// Uniform turn-based transition result returned by all <c>IGameModeStrategy</c> implementations (LSP).
/// </summary>
public sealed record TurnTransitionResult(
    RoomStatus NextStatus,
    string UpdatedStatePayload,
    bool TriggerDuel = false,
    DuelRequest? Duel = null,
    Guid? WinnerTeamId = null,
    Guid? WinnerPlayerId = null);

/// <summary>
/// Uniform real-time action transition result returned for map movement, abilities, and timer ticks (LSP).
/// </summary>
public sealed record ActionTransitionResult(
    bool Accepted,
    RoomStatus NextStatus,
    string UpdatedStatePayload,
    string? BroadcastEvent = null,
    Guid? WinnerTeamId = null,
    Guid? WinnerPlayerId = null);

/// <summary>
/// Represents a player's 2D coordinates in real-time map modes.
/// </summary>
public sealed record PlayerPosition(
    Guid PlayerId,
    double X,
    double Y,
    DateTimeOffset TimestampUtc);

/// <summary>
/// Represents an ability or targeted debuff activation request in <c>map_race</c>.
/// </summary>
public sealed record AbilityAction(
    Guid SourcePlayerId,
    Guid? TargetPlayerId,
    string AbilityType,
    double? TargetX = null,
    double? TargetY = null);
