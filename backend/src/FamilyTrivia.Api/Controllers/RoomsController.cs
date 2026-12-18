using FamilyTrivia.Core.DTOs;
using FamilyTrivia.Core.Services;
using Microsoft.AspNetCore.Mvc;

namespace FamilyTrivia.Api.Controllers;

[ApiController]
[Route("api/rooms")]
public sealed class RoomsController : ControllerBase
{
    private readonly RoomManager _roomManager;
    private readonly GameOrchestrator _orchestrator;

    public RoomsController(RoomManager roomManager, GameOrchestrator orchestrator)
    {
        _roomManager = roomManager;
        _orchestrator = orchestrator;
    }

    [HttpPost]
    public async Task<ActionResult<CreateRoomResponse>> CreateRoom(
        [FromBody] CreateRoomRequest request,
        CancellationToken cancellationToken)
    {
        var response = await _roomManager.CreateRoomAsync(request, cancellationToken);
        return CreatedAtAction(nameof(GetRoomState), new { roomId = response.RoomId }, response);
    }

    [HttpPost("join")]
    public async Task<ActionResult<JoinRoomResponse>> JoinRoom(
        [FromBody] JoinRoomRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            var response = await _roomManager.JoinRoomAsync(request, cancellationToken);
            return Ok(response);
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpGet("available")]
    public async Task<ActionResult<IReadOnlyList<AvailableRoomDto>>> GetAvailableRooms(
        CancellationToken cancellationToken)
    {
        var rooms = await _roomManager.GetAvailableRoomsAsync(cancellationToken);
        return Ok(rooms);
    }

    [HttpGet("{roomId:guid}")]
    public async Task<ActionResult<RoomStateDto>> GetRoomState(
        Guid roomId,
        CancellationToken cancellationToken)
    {
        var state = await _roomManager.GetRoomStateAsync(roomId, cancellationToken);
        return state is null ? NotFound() : Ok(state);
    }

    [HttpDelete("{roomId:guid}")]
    public async Task<IActionResult> DeleteRoom(
        Guid roomId,
        [FromQuery] Guid authUserId,
        CancellationToken cancellationToken)
    {
        try
        {
            await _roomManager.DeleteRoomAsync(roomId, authUserId, cancellationToken);
            return NoContent();
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { message = ex.Message });
        }
        catch (UnauthorizedAccessException ex)
        {
            return StatusCode(StatusCodes.Status403Forbidden, new { message = ex.Message });
        }
    }

    [HttpPost("{roomId:guid}/teams")]
    public async Task<ActionResult<TeamDto>> CreateTeam(
        Guid roomId,
        [FromBody] CreateTeamRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            var team = await _roomManager.CreateTeamAsync(roomId, request, cancellationToken);
            return Ok(team);
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpPost("{roomId:guid}/teams/assign")]
    public async Task<IActionResult> AssignTeam(
        Guid roomId,
        [FromBody] AssignTeamRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            await _roomManager.AssignTeamAsync(roomId, request, cancellationToken);
            return NoContent();
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { message = ex.Message });
        }
    }

    [HttpPut("{roomId:guid}/settings")]
    public async Task<IActionResult> UpdateSettings(
        Guid roomId,
        [FromBody] UpdateRoomSettingsRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            await _roomManager.UpdateSettingsAsync(roomId, request, cancellationToken);
            return NoContent();
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpPost("{roomId:guid}/start")]
    public async Task<IActionResult> StartGame(Guid roomId, CancellationToken cancellationToken)
    {
        try
        {
            var room = await _orchestrator.StartGameAsync(roomId, cancellationToken);
            return Ok(new { room.Id, room.Status, room.StatePayload });
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }
}
