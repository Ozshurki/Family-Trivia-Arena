using FamilyTrivia.Core.DTOs;
using FamilyTrivia.Core.Models;
using FamilyTrivia.Core.Services;
using Microsoft.AspNetCore.Mvc;

namespace FamilyTrivia.Api.Controllers;

[ApiController]
[Route("api/rooms/{roomId:guid}/game")]
public sealed class GameController : ControllerBase
{
    private readonly GameOrchestrator _orchestrator;

    public GameController(GameOrchestrator orchestrator)
    {
        _orchestrator = orchestrator;
    }

    [HttpPost("questions/dispatch")]
    public async Task<ActionResult<QuestionDto>> DispatchQuestion(
        Guid roomId,
        [FromBody] DispatchQuestionRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            var question = await _orchestrator.DispatchQuestionAsync(roomId, request, cancellationToken);
            return Ok(question);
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

    [HttpPost("answers")]
    public async Task<ActionResult<SubmitAnswerResponse>> SubmitAnswer(
        Guid roomId,
        [FromBody] SubmitAnswerRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            var result = await _orchestrator.SubmitAnswerAsync(roomId, request, cancellationToken);
            return Ok(result);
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

    [HttpPost("duel/resolve")]
    public async Task<ActionResult<TurnTransitionResult>> ResolveDuel(
        Guid roomId,
        [FromBody] ResolveDuelRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            var result = await _orchestrator.ResolveDuelAsync(roomId, request, cancellationToken);
            return Ok(result);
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

    [HttpPost("champion-duel/start/{winningTeamId:guid}")]
    public async Task<ActionResult<TurnTransitionResult>> StartChampionDuel(
        Guid roomId,
        Guid winningTeamId,
        CancellationToken cancellationToken)
    {
        try
        {
            var result = await _orchestrator.StartChampionDuelAsync(roomId, winningTeamId, cancellationToken);
            return Ok(result);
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

    [HttpPost("champion-duel/resolve")]
    public async Task<ActionResult<TurnTransitionResult>> ResolveChampionDuel(
        Guid roomId,
        [FromBody] ResolveChampionDuelRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            var result = await _orchestrator.ResolveChampionDuelAsync(roomId, request, cancellationToken);
            return Ok(result);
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

    [HttpPost("position")]
    public async Task<ActionResult<ActionTransitionResult>> UpdatePosition(
        Guid roomId,
        [FromBody] PlayerPosition position,
        CancellationToken cancellationToken)
    {
        try
        {
            var result = await _orchestrator.ProcessPositionUpdateAsync(roomId, position, cancellationToken);
            return Ok(result);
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

    [HttpPost("ability")]
    public async Task<ActionResult<ActionTransitionResult>> UseAbility(
        Guid roomId,
        [FromBody] AbilityAction action,
        CancellationToken cancellationToken)
    {
        try
        {
            var result = await _orchestrator.ProcessAbilityAsync(roomId, action, cancellationToken);
            return Ok(result);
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

    [HttpPost("memory/pair")]
    public async Task<ActionResult<MemoryFlipPairResponse>> FlipMemoryPair(
        Guid roomId,
        [FromBody] MemoryFlipPairRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            var result = await _orchestrator.FlipMemoryPairAsync(roomId, request, cancellationToken);
            return Ok(result);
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

    [HttpPost("scavenger/claim")]
    public async Task<ActionResult<TurnTransitionResult>> ClaimScavengerItem(
        Guid roomId,
        [FromBody] ScavengerClaimRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            var result = await _orchestrator.ClaimScavengerItemAsync(roomId, request, cancellationToken);
            return Ok(result);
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

    [HttpPost("restart")]
    public async Task<ActionResult<RoomStateDto>> RestartGame(
        Guid roomId,
        [FromBody] RestartGameRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            var room = await _orchestrator.RestartRoomAsync(roomId, request, cancellationToken);
            return Ok(new RoomStateDto(
                room.Id,
                room.Code,
                room.GameMode,
                room.Status,
                room.SettingsPayload,
                room.StatePayload,
                room.Teams.Select(t => new TeamDto(t.Id, t.Name, t.Color, t.Score)).ToList(),
                room.Players.Select(p => new PlayerDto(p.Id, p.TeamId, p.Nickname, p.Avatar, p.AgeGroup, p.IsHost)).ToList()));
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
