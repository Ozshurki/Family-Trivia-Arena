using System.Text.Json;
using FamilyTrivia.Core.DTOs;
using FamilyTrivia.Core.Entities;
using FamilyTrivia.Core.Enums;
using FamilyTrivia.Core.Interfaces;
using FamilyTrivia.Core.Models;

namespace FamilyTrivia.Core.Services;

/// <summary>
/// Manages room creation, player joining, team assignment, and lobby settings (SRP).
/// </summary>
public sealed class RoomManager
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly IRoomRepository _roomRepository;

    public RoomManager(IRoomRepository roomRepository)
    {
        _roomRepository = roomRepository;
    }

    public async Task<CreateRoomResponse> CreateRoomAsync(
        CreateRoomRequest request,
        CancellationToken cancellationToken = default)
    {
        var code = await GenerateUniqueCodeAsync(cancellationToken);
        var settingsJson = JsonSerializer.Serialize(
            new RoomSettings(request.EnableAgeCaptureChallenges, request.MemoryGridSize),
            JsonOptions);

        var room = new Room
        {
            Id = Guid.NewGuid(),
            Code = code,
            GameMode = request.GameMode,
            Status = RoomStatus.Lobby,
            SettingsPayload = settingsJson,
            StatePayload = "{}",
            CreatedAt = DateTimeOffset.UtcNow
        };

        await _roomRepository.CreateAsync(room, cancellationToken);

        var teamBlue = new Team
        {
            Id = Guid.NewGuid(),
            RoomId = room.Id,
            Name = "קבוצה כחולה",
            Color = "#38bdf8",
            Score = 0
        };
        var teamGreen = new Team
        {
            Id = Guid.NewGuid(),
            RoomId = room.Id,
            Name = "קבוצה ירוקה",
            Color = "#4edea3",
            Score = 0
        };
        await _roomRepository.AddTeamAsync(teamBlue, cancellationToken);
        await _roomRepository.AddTeamAsync(teamGreen, cancellationToken);

        var host = new Player
        {
            Id = Guid.NewGuid(),
            RoomId = room.Id,
            AuthUserId = request.HostAuthUserId,
            Nickname = request.HostNickname.Trim(),
            Avatar = request.HostAvatar,
            AgeGroup = request.HostAgeGroup,
            IsHost = true
        };

        await _roomRepository.AddPlayerAsync(host, cancellationToken);

        return new CreateRoomResponse(room.Id, room.Code, host.Id, room.GameMode, room.Status);
    }

    public async Task<JoinRoomResponse> JoinRoomAsync(
        JoinRoomRequest request,
        CancellationToken cancellationToken = default)
    {
        var room = await _roomRepository.GetByIdAsync(request.RoomId, cancellationToken)
            ?? throw new KeyNotFoundException($"Room '{request.RoomId}' was not found.");

        if (room.Status != RoomStatus.Lobby)
        {
            throw new InvalidOperationException("Cannot join a room that has already started.");
        }

        var player = new Player
        {
            Id = Guid.NewGuid(),
            RoomId = room.Id,
            AuthUserId = request.AuthUserId,
            Nickname = request.Nickname.Trim(),
            Avatar = request.Avatar,
            AgeGroup = request.AgeGroup,
            IsHost = false
        };

        await _roomRepository.AddPlayerAsync(player, cancellationToken);

        return new JoinRoomResponse(room.Id, player.Id, room.GameMode, room.Status);
    }

    public async Task<TeamDto> CreateTeamAsync(
        Guid roomId,
        CreateTeamRequest request,
        CancellationToken cancellationToken = default)
    {
        var room = await _roomRepository.GetByIdAsync(roomId, cancellationToken)
            ?? throw new KeyNotFoundException($"Room '{roomId}' was not found.");

        if (room.Status != RoomStatus.Lobby)
        {
            throw new InvalidOperationException("Teams can only be created while the room is in lobby.");
        }

        var team = new Team
        {
            Id = Guid.NewGuid(),
            RoomId = roomId,
            Name = request.Name.Trim(),
            Color = request.Color,
            Score = 0
        };

        await _roomRepository.AddTeamAsync(team, cancellationToken);
        return new TeamDto(team.Id, team.Name, team.Color, team.Score);
    }

    public async Task AssignTeamAsync(
        Guid roomId,
        AssignTeamRequest request,
        CancellationToken cancellationToken = default)
    {
        var room = await _roomRepository.GetByIdAsync(roomId, cancellationToken)
            ?? throw new KeyNotFoundException($"Room '{roomId}' was not found.");

        if (room.Teams.All(t => t.Id != request.TeamId))
        {
            throw new KeyNotFoundException($"Team '{request.TeamId}' does not belong to room '{roomId}'.");
        }

        if (room.Players.All(p => p.Id != request.PlayerId))
        {
            throw new KeyNotFoundException($"Player '{request.PlayerId}' does not belong to room '{roomId}'.");
        }

        await _roomRepository.UpdatePlayerTeamAsync(request.PlayerId, request.TeamId, cancellationToken);
    }

    public async Task UpdateSettingsAsync(
        Guid roomId,
        UpdateRoomSettingsRequest request,
        CancellationToken cancellationToken = default)
    {
        var room = await _roomRepository.GetByIdAsync(roomId, cancellationToken)
            ?? throw new KeyNotFoundException($"Room '{roomId}' was not found.");

        if (room.Status != RoomStatus.Lobby)
        {
            throw new InvalidOperationException("Room settings can only be changed in lobby.");
        }

        var existing = string.IsNullOrWhiteSpace(room.SettingsPayload) || room.SettingsPayload == "{}"
            ? new RoomSettings()
            : JsonSerializer.Deserialize<RoomSettings>(room.SettingsPayload, JsonOptions) ?? new RoomSettings();

        room.SettingsPayload = JsonSerializer.Serialize(
            new RoomSettings(
                request.EnableAgeCaptureChallenges,
                request.MemoryGridSize ?? existing.MemoryGridSize),
            JsonOptions);
        await _roomRepository.UpdateAsync(room, cancellationToken);
    }

    public async Task<IReadOnlyList<AvailableRoomDto>> GetAvailableRoomsAsync(
        CancellationToken cancellationToken = default)
    {
        var rooms = await _roomRepository.GetLobbyRoomsAsync(cancellationToken);

        return rooms
            .Select(r => new AvailableRoomDto(
                r.Id,
                r.Code,
                r.GameMode,
                r.CreatedAt,
                r.Players.FirstOrDefault(p => p.IsHost)?.AuthUserId ?? Guid.Empty,
                r.Players
                    .Select(p => new AvailableRoomPlayerDto(p.Id, p.Nickname, p.Avatar, p.AgeGroup, p.IsHost))
                    .ToList()))
            .ToList();
    }

    public async Task DeleteRoomAsync(
        Guid roomId,
        Guid requesterAuthUserId,
        CancellationToken cancellationToken = default)
    {
        var room = await _roomRepository.GetByIdAsync(roomId, cancellationToken)
            ?? throw new KeyNotFoundException($"Room '{roomId}' was not found.");

        var isCreator = room.Players.Any(p => p.IsHost && p.AuthUserId == requesterAuthUserId);
        if (!isCreator)
        {
            throw new UnauthorizedAccessException("Only the room creator can delete this room.");
        }

        await _roomRepository.DeleteRoomAsync(roomId, cancellationToken);
    }

    public Task<int> CleanupExpiredRoomsAsync(
        DateTimeOffset cutoffUtc,
        CancellationToken cancellationToken = default) =>
        _roomRepository.DeleteRoomsCreatedBeforeAsync(cutoffUtc, cancellationToken);

    public async Task<RoomStateDto?> GetRoomStateAsync(
        Guid roomId,
        CancellationToken cancellationToken = default)
    {
        var room = await _roomRepository.GetByIdAsync(roomId, cancellationToken);
        if (room is null)
        {
            return null;
        }

        return new RoomStateDto(
            room.Id,
            room.Code,
            room.GameMode,
            room.Status,
            room.SettingsPayload,
            room.StatePayload,
            room.Teams.Select(t => new TeamDto(t.Id, t.Name, t.Color, t.Score)).ToList(),
            room.Players.Select(p => new PlayerDto(p.Id, p.TeamId, p.Nickname, p.Avatar, p.AgeGroup, p.IsHost)).ToList());
    }

    private async Task<string> GenerateUniqueCodeAsync(CancellationToken cancellationToken)
    {
        for (var attempt = 0; attempt < 10; attempt++)
        {
            var candidate = Random.Shared.Next(1000, 10000).ToString();
            var existing = await _roomRepository.GetByCodeAsync(candidate, cancellationToken);
            if (existing is null)
            {
                return candidate;
            }
        }

        throw new InvalidOperationException("Unable to generate a unique 4-digit room code.");
    }
}
