using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.DTOs;

public sealed record CreateRoomRequest(
    GameModeType GameMode,
    string HostNickname,
    string HostAvatar,
    AgeGroupType HostAgeGroup,
    Guid HostAuthUserId,
    bool EnableAgeCaptureChallenges = false,
    int MemoryGridSize = 24);

public sealed record CreateRoomResponse(
    Guid RoomId,
    string Code,
    Guid HostPlayerId,
    GameModeType GameMode,
    RoomStatus Status);

public sealed record JoinRoomRequest(
    Guid RoomId,
    string Nickname,
    string Avatar,
    AgeGroupType AgeGroup,
    Guid AuthUserId);

public sealed record JoinRoomResponse(
    Guid RoomId,
    Guid PlayerId,
    GameModeType GameMode,
    RoomStatus Status);

public sealed record CreateTeamRequest(string Name, string Color);

public sealed record AssignTeamRequest(Guid PlayerId, Guid TeamId);

public sealed record UpdateRoomSettingsRequest(
    bool EnableAgeCaptureChallenges,
    int? MemoryGridSize = null);

public sealed record DispatchQuestionRequest(
    Guid PlayerId,
    QuestionType? PreferredType = null,
    IReadOnlyList<Guid>? ExcludeQuestionIds = null);

public sealed record SubmitAnswerRequest(
    Guid PlayerId,
    Guid QuestionId,
    string SelectedOption,
    int? TargetTileIndex = null);

public sealed record SubmitAnswerResponse(bool IsCorrect, TurnTransitionResult Transition);

public sealed record ResolveDuelRequest(Guid ChallengerId, Guid OpponentId, Guid WinnerPlayerId);

public sealed record ResolveChampionDuelRequest(Guid WinnerPlayerId);

public sealed record RestartGameRequest(
    GameModeType? NextGameMode = null,
    bool ResetTeams = false);

public sealed record MemoryFlipPairRequest(Guid PlayerId, int FirstIndex, int SecondIndex);

public sealed record MemoryFlipPairResponse(bool Matched, TurnTransitionResult Transition);

public sealed record ScavengerClaimRequest(Guid PlayerId);

public sealed record TeamDto(Guid Id, string Name, string Color, int Score);

public sealed record PlayerDto(
    Guid Id,
    Guid? TeamId,
    string Nickname,
    string Avatar,
    AgeGroupType AgeGroup,
    bool IsHost);

public sealed record AvailableRoomPlayerDto(
    Guid Id,
    string Nickname,
    string Avatar,
    AgeGroupType AgeGroup,
    bool IsHost);

public sealed record AvailableRoomDto(
    Guid RoomId,
    string Code,
    GameModeType GameMode,
    DateTimeOffset CreatedAt,
    Guid HostAuthUserId,
    IReadOnlyList<AvailableRoomPlayerDto> Players);

public sealed record RoomStateDto(
    Guid Id,
    string Code,
    GameModeType GameMode,
    RoomStatus Status,
    string SettingsPayload,
    string StatePayload,
    IReadOnlyList<TeamDto> Teams,
    IReadOnlyList<PlayerDto> Players);
