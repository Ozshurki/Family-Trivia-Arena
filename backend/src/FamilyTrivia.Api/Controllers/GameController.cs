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
}
