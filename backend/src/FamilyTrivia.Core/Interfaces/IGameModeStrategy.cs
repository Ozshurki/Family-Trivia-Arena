using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Interfaces;

/// <summary>
/// Strategy contract for game mode behavior (OCP &amp; LSP).
/// Implementations must not be switched on by <c>GameOrchestrator</c>.
/// </summary>
public interface IGameModeStrategy
{
    GameModeType Mode { get; }

    /// <summary>
    /// Creates the initial JSON <c>state_payload</c> when a room transitions from lobby to active play.
    /// </summary>
    Task<string> InitializeStateAsync(Room room, CancellationToken cancellationToken = default);

    /// <summary>
    /// Evaluates a player's answer outcome and returns the next uniform room state transition.
    /// </summary>
    Task<TurnTransitionResult> ProcessAnswerAsync(
        Room room,
        Player player,
        Question question,
        bool isCorrect,
        string? selectedOption,
        CancellationToken cancellationToken = default);
}
